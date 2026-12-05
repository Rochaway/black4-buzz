#!/usr/bin/env node
// Black 4 MCP for an agent that runs on a Black 4 machine.
//
// buzz-acp starts this for the agent as its MCP server (stdio, one JSON-RPC
// message per line). Every message is forwarded to the Black 4 MCP over
// stateless Streamable HTTP, each POST signed by the agent's own Buzz key:
//
//   Authorization: Nostr <base64(JSON event)>
//   event = { kind: 27235, pubkey: <agent x-only key>, created_at: <now>,
//             tags: [["u", <MCP URL without query>], ["method", "POST"],
//                    ["payload", <hex SHA-256 of the exact body bytes>],
//                    <the agent's NIP-OA auth tag from BUZZ_AUTH_TAG>],
//             content: "", id, sig }        (NIP-01 id, BIP-340 signature)
//
// Black 4 maps the attestation's owner to a linked Black 4 account and acts as
// that person. Until the owner is linked (or while Black 4 cannot be reached)
// the agent still starts: it sees one `black4_status` tool and every Black 4
// call answers with a plain sentence. Nothing is retried on its own.
//
// Environment: BUZZ_PRIVATE_KEY (hex or nsec) and BUZZ_AUTH_TAG (JSON) from
// buzz-acp, and BUZZ_ACP_DISPLAY_NAME (the agent's name, sent as
// X-Black4-Agent); BLACK4_MCP_URL (default https://api.black4.ai/mcp),
// BLACK4_MCP_TOOLS (default: every tool, as for any agent), BLACK4_MCP_TIMEOUT_MS
// (default 15 minutes). Host-enforced asker proof (outside LLM control):
// BUZZ_ASKER_EVENT_FILE (path to a JSON file containing the current turn's
// signed Nostr triggering event, re-read on every tools/call and resources/read;
// missing/empty means no active asker; invalid/unreadable JSON logs a warning
// and acts as no active asker), BUZZ_ASKER_EVENT (JSON string fallback when
// BUZZ_ASKER_EVENT_FILE is unset), and BUZZ_ASKER_STRIP_MODEL_META=1. Whenever
// any host asker setting is configured, the bridge unconditionally overwrites
// or strips any LLM-supplied params._meta["ai.black4/asker"] before signing.
// The key, attestation, signed header and asker event contents are never logged.
//
// `black4-agent-mcp --call <tool>` makes one call as the agent instead and
// prints one JSON line (agentctl asks get_buzz_audience this way).
import { createHash, randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { schnorr } from "@noble/curves/secp256k1.js";

export { schnorr };

export const DEFAULT_URL = "https://api.black4.ai/mcp";
export const STATUS_TOOL = "black4_status";
export const ASKER_META_KEY = "ai.black4/asker";
const ASKER_METHODS = new Set(["tools/call", "resources/read"]);
const TURN_SCOPED_AUTH_CODES = new Set(["asker_required", "asker_invalid"]);
const VERSION = "1.0.0";
const HEX64 = /^[0-9a-f]{64}$/;

// ---------------------------------------------------------------- keys

const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";

function polymod(values) {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i];
  }
  return chk >>> 0;
}

/** The 32-byte secret of an `nsec1…` string (NIP-19, bech32 with checksum). */
export function decodeNsec(text) {
  const s = text.toLowerCase();
  const sep = s.lastIndexOf("1");
  if (s.slice(0, sep) !== "nsec" || s.length - sep < 7) throw new Error("not an nsec");
  const data = [...s.slice(sep + 1)].map((c) => {
    const v = BECH32.indexOf(c);
    if (v < 0) throw new Error("not an nsec");
    return v;
  });
  const hrp = [..."nsec"].map((c) => c.charCodeAt(0));
  const expanded = [...hrp.map((c) => c >> 5), 0, ...hrp.map((c) => c & 31), ...data];
  if (polymod(expanded) !== 1) throw new Error("nsec checksum is wrong");
  let acc = 0, bits = 0;
  const out = [];
  for (const v of data.slice(0, -6)) {
    acc = (acc << 5) | v; bits += 5;
    while (bits >= 8) { bits -= 8; out.push((acc >> bits) & 0xff); }
  }
  if (out.length !== 32) throw new Error("not an nsec");
  return Uint8Array.from(out);
}

/** The agent's secret key from BUZZ_PRIVATE_KEY. buzz-acp hands MCP servers
 * the nsec form; the agent process itself has the hex form. */
export function secretKey(value) {
  const text = String(value ?? "").trim();
  const bytes = HEX64.test(text.toLowerCase())
    ? Uint8Array.from(Buffer.from(text.toLowerCase(), "hex"))
    : text.toLowerCase().startsWith("nsec1") ? decodeNsec(text) : null;
  if (!bytes) throw new Error("BUZZ_PRIVATE_KEY is not a hex or nsec key");
  schnorr.getPublicKey(bytes); // throws for 0 or >= n
  return bytes;
}

/** The NIP-OA tag from BUZZ_AUTH_TAG: ["auth", owner, conditions, signature]. */
export function parseAuthTag(text) {
  let tag;
  try { tag = JSON.parse(String(text ?? "")); } catch { tag = null; }
  if (!Array.isArray(tag) || tag.length !== 4 || tag[0] !== "auth" || !tag.every((v) => typeof v === "string")
      || !HEX64.test(tag[1]) || !/^[0-9a-f]{128}$/.test(tag[3])) {
    throw new Error("BUZZ_AUTH_TAG is not a NIP-OA auth tag");
  }
  return tag;
}

// ---------------------------------------------------------------- signing

export const sha256hex = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** NIP-01 event id: SHA-256 of [0, pubkey, created_at, kind, tags, content]. */
export function eventId(ev) {
  return sha256hex(Buffer.from(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content])));
}

/** The URL the `u` tag names: the MCP URL without its query (the `?tools=`
 * choice never changes authority, so it is not part of what is signed). */
export function signedUrl(url) {
  const u = new URL(url);
  return `${u.origin}${u.pathname}`;
}

/** A fresh signed event and its Authorization header for one POST. */
export function signRequest({ secret, authTag, url, body, method = "POST", now = Date.now() }) {
  const pubkey = Buffer.from(schnorr.getPublicKey(secret)).toString("hex");
  const event = {
    pubkey,
    created_at: Math.floor(now / 1000),
    kind: 27235,
    tags: [["u", signedUrl(url)], ["method", method], ["payload", sha256hex(body)], [...authTag]],
    content: "",
  };
  event.id = eventId(event);
  event.sig = Buffer.from(schnorr.sign(Buffer.from(event.id, "hex"), secret)).toString("hex");
  return { event, header: `Nostr ${Buffer.from(JSON.stringify(event)).toString("base64")}` };
}

// ---------------------------------------------------------------- connector

function plain(text, max = 300) {
  return String(text ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
}

/** The server's own words from an error reply, if it gave any. */
async function serverMessage(res) {
  return (await serverReply(res)).message;
}

/** The server's own words and its machine-readable code (e.g.
 * "agent_unseated", "asker_required"), if it gave them. */
async function serverReply(res) {
  let text = "";
  try { text = (await res.text()).slice(0, 4000); } catch { /* none */ }
  try {
    const body = JSON.parse(text);
    const pick = body?.error_description ?? body?.message ?? body?.error?.message ?? body?.error;
    const rawCode = body?.code ?? body?.error?.code ?? (typeof body?.error === "string" ? body.error : undefined);
    const code = typeof rawCode === "string" && /^[a-z0-9_]{1,64}$/.test(rawCode) ? rawCode : undefined;
    if (typeof pick === "string" && pick.trim()) return { message: plain(pick), code };
    return { message: plain(text), code };
  } catch { /* not JSON */ }
  return { message: plain(text) };
}

/** Parse a host-provided asker event JSON string. Logs a concise warning (never
 * the raw contents) and returns null if invalid or not a JSON object. */
function parseAskerEvent(raw, source, log) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    log(`ignoring invalid JSON in ${source}`);
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    log(`ignoring non-object JSON in ${source}`);
    return null;
  }
  return parsed;
}

/** A header-safe agent name: printable ASCII, spaces collapsed, at most 80
 * characters (Black 4 keeps 80); null when nothing is left. */
export function agentLabel(name) {
  const label = String(name ?? "").replace(/[^\x20-\x7e]/g, "").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  return label || null;
}

export function createConnector({ env = process.env, write, fetchFn = fetch, log = () => {}, now = Date.now } = {}) {
  const base = env.BLACK4_MCP_URL || DEFAULT_URL;
  // Every tool, as every other agent sees the Black 4 MCP (Joey, 2026-11-16: no
  // different behavior for Buzz agents). BLACK4_MCP_TOOLS still narrows the list.
  const tools = env.BLACK4_MCP_TOOLS ?? "";
  const endpoint = new URL(base);
  if (tools && !endpoint.searchParams.has("tools")) endpoint.searchParams.set("tools", tools);
  const timeoutMs = Number(env.BLACK4_MCP_TIMEOUT_MS) > 0 ? Number(env.BLACK4_MCP_TIMEOUT_MS) : 15 * 60_000;
  // The agent's own name (buzz-acp forwards BUZZ_ACP_DISPLAY_NAME to its MCP
  // server), sent as X-Black4-Agent: Black 4 records it ahead of whatever name a
  // model types, so the agent and every worker it fans out log as the agent.
  const agentName = agentLabel(env.BUZZ_ACP_DISPLAY_NAME);
  // The status tool asks Black 4 again at most this often (tests shorten it).
  const recheckMs = Number(env.BLACK4_MCP_RECHECK_MS) >= 0 && env.BLACK4_MCP_RECHECK_MS ? Number(env.BLACK4_MCP_RECHECK_MS) : 30_000;
  // Host-enforced asker proof (outside LLM control): BUZZ_ASKER_EVENT_FILE is
  // re-read per tools/call and resources/read; BUZZ_ASKER_EVENT is the fallback
  // when BUZZ_ASKER_EVENT_FILE is unset. Whenever either or
  // BUZZ_ASKER_STRIP_MODEL_META=1 is configured, any LLM-supplied
  // params._meta["ai.black4/asker"] is unconditionally overwritten or stripped.
  const askerEventFile = String(env.BUZZ_ASKER_EVENT_FILE ?? "").trim() || null;
  const askerEventEnvRaw = String(env.BUZZ_ASKER_EVENT ?? "").trim() || null;
  const askerEventEnv = !askerEventFile && askerEventEnvRaw
    ? parseAskerEvent(askerEventEnvRaw, "BUZZ_ASKER_EVENT", log)
    : null;
  const hostOwnsAsker = Boolean(askerEventFile || askerEventEnvRaw || env.BUZZ_ASKER_STRIP_MODEL_META === "1");

  /** Read the current turn's host-provided asker event, or null when none is active. */
  function readHostAsker() {
    if (askerEventFile) {
      let text;
      try {
        text = readFileSync(askerEventFile, "utf8");
      } catch (error) {
        if (error?.code !== "ENOENT") {
          log(`could not read BUZZ_ASKER_EVENT_FILE: ${plain(error?.code || error?.message || "read error", 120)}`);
        }
        return null;
      }
      if (!text.trim()) return null;
      return parseAskerEvent(text, "BUZZ_ASKER_EVENT_FILE", log);
    }
    return askerEventEnv;
  }

  /** Return a cloned message with host-enforced params._meta["ai.black4/asker"]
   * injected (or stripped when the host owns asker and none is active) for
   * tools/call and resources/read. Never mutates caller's message object. */
  function applyHostAsker(message) {
    if (!hostOwnsAsker || !message || typeof message !== "object" || !ASKER_METHODS.has(message.method)) {
      return message;
    }
    const askerEvent = readHostAsker();
    const hasObjectParams = Boolean(message.params && typeof message.params === "object" && !Array.isArray(message.params));
    const baseParams = hasObjectParams ? message.params : {};
    const hasObjectMeta = Boolean(baseParams._meta && typeof baseParams._meta === "object" && !Array.isArray(baseParams._meta));
    if (askerEvent) {
      const baseMeta = hasObjectMeta ? baseParams._meta : {};
      return {
        ...message,
        params: {
          ...baseParams,
          _meta: {
            ...baseMeta,
            [ASKER_META_KEY]: askerEvent,
          },
        },
      };
    }
    if (hasObjectMeta && Object.hasOwn(baseParams._meta, ASKER_META_KEY)) {
      const { [ASKER_META_KEY]: _dropped, ...restMeta } = baseParams._meta;
      const nextParams = { ...baseParams };
      if (Object.keys(restMeta).length > 0) nextParams._meta = restMeta;
      else delete nextParams._meta;
      return { ...message, params: nextParams };
    }
    return message;
  }

  let secret, authTag, setupProblem;
  try {
    secret = secretKey(env.BUZZ_PRIVATE_KEY);
    authTag = parseAuthTag(env.BUZZ_AUTH_TAG);
  } catch (error) {
    setupProblem = env.BUZZ_PRIVATE_KEY
      ? "This agent has no Buzz owner attestation, so it cannot use Black 4."
      : "This agent has no Buzz key, so it cannot use Black 4.";
    log(`not configured: ${error.message}`);
  }
  const owner = authTag?.[1];
  const ownerHint = owner ? ` (Buzz key ${owner})` : "";

  let protocolVersion;
  let sessionId;
  let initParams;
  let reopening = null;
  let unavailable = setupProblem; // the sentence a Black 4 call answers with, while it cannot work
  let lastCheck = 0;
  const inflight = new Map(); // request id -> AbortController
  const cancelled = new Set();

  function sentenceFor(result) {
    if (result.kind === "auth" && result.status === 401) {
      return `Black 4 does not recognise this agent's owner yet: the owner${ownerHint} must link their Buzz key to their Black 4 account before this agent can use Black 4 tools.${result.detail ? ` Black 4 said: ${result.detail}.` : ""}`;
    }
    if (result.kind === "auth") {
      return `Black 4 refused this agent's request${result.detail ? `: ${result.detail}` : ""}.`;
    }
    if (result.kind === "timeout") return `Black 4 did not answer within ${Math.round(timeoutMs / 60000) || 1} minutes.`;
    if (result.kind === "unreachable") return `Black 4 could not be reached (${result.detail}); try again later.`;
    return `Black 4 answered with an error (HTTP ${result.status}${result.detail ? `: ${result.detail}` : ""}).`;
  }

  const RETRYABLE_METHODS = new Set(["initialize", "notifications/initialized", "tools/list", "resources/list", "prompts/list", "ping"]);
  const TRANSIENT_STATUSES = new Set([502, 503, 504]);
  const RETRY_DELAYS_MS = [350, 750];

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) return reject(signal.reason || new Error("aborted"));
      const onAbort = () => { clearTimeout(t); reject(signal.reason || new Error("aborted")); };
      const t = setTimeout(() => { signal.removeEventListener("abort", onAbort); resolve(); }, ms);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  /** Re-open a forgotten MCP session (e.g. after a Platform Control restart or
   * deploy): clear sessionId, silently run initialize + notifications/initialized,
   * and coalesce concurrent reopens. */
  async function reopen() {
    if (reopening) return reopening;
    reopening = (async () => {
      try {
        sessionId = undefined;
        const nonce = randomBytes(6).toString("hex");
        const initId = `reopen-init-${nonce}`;
        const params = initParams ?? {
          protocolVersion: protocolVersion || "2025-06-18",
          capabilities: {},
          clientInfo: { name: "black4-agent-mcp", version: VERSION },
        };
        const init = await post(
          { jsonrpc: "2.0", id: initId, method: "initialize", params },
          { passThrough: false, reopened: true },
        );
        if (init.kind !== "ok") return init;
        const reply = init.messages.find((m) => m?.id === initId);
        if (reply?.result?.protocolVersion) protocolVersion = reply.result.protocolVersion;
        await post(
          { jsonrpc: "2.0", method: "notifications/initialized" },
          { passThrough: false, reopened: true },
        );
        return init;
      } finally {
        reopening = null;
      }
    })();
    return reopening;
  }

  /** POST one message. Messages in the reply are written straight through as
   * they arrive (SSE progress included); failures come back as a result.
   * Idempotent protocol reads retry up to twice on transient 502/503/504 or
   * socket reset so API revision cutovers do not derail active agent turns.
   * A 404 on a stateful session silently re-opens the session and retries once. */
  async function post(message, { passThrough = true, reopened = false } = {}) {
    if (setupProblem) return { kind: "setup" };
    if (message?.method === "initialize" && !reopened && message.params && typeof message.params === "object") {
      initParams = message.params;
    }
    // Inject/strip host-enforced _meta["ai.black4/asker"] before serializing so
    // the NIP-98 payload SHA-256 signs the exact outbound bytes.
    const outbound = applyHostAsker(message);
    // A trailing newline on reopen/retry keeps valid JSON while giving a
    // distinct SHA-256 payload so same-second retries never trip replay checks.
    const body = Buffer.from(JSON.stringify(outbound) + (reopened ? "\n" : ""));
    const canRetry = RETRYABLE_METHODS.has(message?.method);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("timeout")), timeoutMs);
    const id = message.method && message.id !== undefined ? message.id : undefined;
    if (id !== undefined) inflight.set(id, controller);
    const collected = [];
    const emit = (m) => { if (passThrough) write(m); collected.push(m); };
    try {
      let res;
      let sentSessionId;
      for (let attempt = 0; ; attempt++) {
        sentSessionId = message?.method !== "initialize" ? sessionId : undefined;
        const headers = {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: signRequest({ secret, authTag, url: endpoint.href, body, now: now() }).header,
        };
        if (agentName) headers["x-black4-agent"] = agentName;
        if (protocolVersion) headers["mcp-protocol-version"] = protocolVersion;
        if (sentSessionId) headers["mcp-session-id"] = sentSessionId;
        try {
          res = await fetchFn(endpoint.href, { method: "POST", headers, body, signal: controller.signal });
        } catch (error) {
          if (controller.signal.aborted) return { kind: controller.signal.reason?.message === "timeout" ? "timeout" : "cancelled" };
          const code = error?.cause?.code;
          if (canRetry && code !== "ECONNREFUSED" && attempt < RETRY_DELAYS_MS.length) {
            await sleep(RETRY_DELAYS_MS[attempt], controller.signal);
            continue;
          }
          return { kind: "unreachable", detail: plain(code || error?.message || "network error", 120) };
        }
        if (canRetry && TRANSIENT_STATUSES.has(res.status) && attempt < RETRY_DELAYS_MS.length) {
          await res.arrayBuffer().catch(() => {});
          await sleep(RETRY_DELAYS_MS[attempt], controller.signal);
          continue;
        }
        break;
      }
      const sid = res.headers.get("mcp-session-id");
      if (sid) sessionId = sid;
      if (res.status === 404 && sentSessionId && message.id !== undefined && message.method !== "initialize" && !reopened) {
        await res.arrayBuffer().catch(() => {});
        log("MCP session expired (HTTP 404); reopening");
        const opened = await reopen();
        if (controller.signal.aborted) return { kind: controller.signal.reason?.message === "timeout" ? "timeout" : "cancelled" };
        if (opened.kind !== "ok") return opened;
        clearTimeout(timer);
        return await post(message, { passThrough, reopened: true });
      }
      if (res.status === 401 || res.status === 403) {
        const { message: detail, code } = await serverReply(res);
        log(`Black 4 answered HTTP ${res.status}`);
        return { kind: "auth", status: res.status, detail, ...(code ? { code } : {}) };
      }
      if (res.status === 202 || res.status === 204) return { kind: "ok", messages: collected };
      if (!res.ok) return { kind: "http", status: res.status, detail: await serverMessage(res) };
      const type = res.headers.get("content-type") || "";
      if (type.includes("text/event-stream")) await readEvents(res.body, emit);
      else {
        const text = await res.text();
        if (text.trim()) {
          const parsed = JSON.parse(text);
          for (const m of Array.isArray(parsed) ? parsed : [parsed]) emit(m);
        }
      }
      return { kind: "ok", messages: collected };
    } catch (error) {
      if (controller.signal.aborted) return { kind: controller.signal.reason?.message === "timeout" ? "timeout" : "cancelled" };
      return { kind: "unreachable", detail: plain(error?.message || "bad reply", 120) };
    } finally {
      clearTimeout(timer);
      if (id !== undefined) inflight.delete(id);
    }
  }

  const statusTool = () => ({
    name: STATUS_TOOL,
    description: "Black 4 is not available to this agent yet. Call this to see why, or to check again after the owner has linked their Buzz key to Black 4.",
    inputSchema: { type: "object", properties: {} },
  });
  const textResult = (text, isError) => ({ content: [{ type: "text", text }], ...(isError ? { isError: true } : {}) });

  /** The status tool: says why Black 4 is unavailable, or finds it works now. */
  async function checkStatus() {
    if (setupProblem) return textResult(setupProblem, true);
    if (unavailable && now() - lastCheck < recheckMs) return textResult(unavailable, true);
    lastCheck = now();
    const result = await post({ jsonrpc: "2.0", id: `${STATUS_TOOL}-${lastCheck}`, method: "tools/list", params: {} }, { passThrough: false });
    if (result.kind !== "ok" || result.messages.some((m) => m.error)) {
      if (result.kind !== "ok") unavailable = sentenceFor(result);
      return textResult(unavailable || "Black 4 did not list its tools.", true);
    }
    unavailable = undefined;
    write({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
    return textResult("Black 4 recognises this agent now. Its tools have been added to your tool list.");
  }

  /** Answer a request locally when Black 4 cannot take it. */
  function answerLocally(message, sentence) {
    const reply = (result) => write({ jsonrpc: "2.0", id: message.id, result });
    switch (message.method) {
      case "initialize":
        protocolVersion = message.params?.protocolVersion || "2025-06-18";
        return reply({
          protocolVersion,
          capabilities: { tools: { listChanged: true } },
          serverInfo: { name: "black4", version: VERSION },
          instructions: sentence,
        });
      case "ping": return reply({});
      case "tools/list": return reply({ tools: [statusTool()] });
      case "tools/call": return reply(textResult(sentence, true));
      default:
        return write({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: sentence } });
    }
  }

  async function handle(message) {
    if (!message || typeof message !== "object") return;
    const isRequest = typeof message.method === "string" && message.id !== undefined;
    if (message.method === "notifications/cancelled") {
      const target = message.params?.requestId;
      if (inflight.has(target)) { cancelled.add(target); inflight.get(target).abort(new Error("cancelled")); }
    }
    if (isRequest && message.method === "tools/call" && message.params?.name === STATUS_TOOL) {
      return write({ jsonrpc: "2.0", id: message.id, result: await checkStatus() });
    }
    if (setupProblem) return isRequest ? answerLocally(message, setupProblem) : undefined;
    const result = await post(message);
    if (cancelled.delete(message.id)) return; // the client gave up on it: no reply
    if (result.kind === "ok") {
      if (message.method === "initialize") {
        const init = result.messages.find?.((m) => m.id === message.id);
        protocolVersion = init?.result?.protocolVersion || protocolVersion || message.params?.protocolVersion;
      }
      if (message.method === "tools/list" || message.method === "initialize") unavailable = undefined;
      return;
    }
    if (!isRequest) return;
    const sentence = sentenceFor(result);
    const turnScopedAuth = result.kind === "auth" && result.status === 403 && TURN_SCOPED_AUTH_CODES.has(result.code);
    if ((result.kind === "auth" && !turnScopedAuth) || result.kind === "unreachable") { unavailable = sentence; lastCheck = now(); }
    if (message.method === "tools/call") return write({ jsonrpc: "2.0", id: message.id, result: textResult(sentence, true) });
    if (["initialize", "tools/list", "ping"].includes(message.method) && (result.kind === "auth" || result.kind === "unreachable")) {
      return answerLocally(message, sentence);
    }
    return write({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: sentence } });
  }

  /** One tool call outside any session, for agentctl (`--call <tool>`):
   * initialize, tools/list, then tools/call when the server lists the tool.
   * Answers { ok: true, result } or { ok: false, kind, detail }, where kind
   * "missing" means the server works and has no such tool (not live yet). */
  async function callOnce(name, args = {}) {
    if (setupProblem) return { ok: false, kind: "setup", detail: setupProblem };
    // Ids of their own, so two calls in the same second never sign the same
    // body (the server takes each signed event once).
    const nonce = randomBytes(6).toString("hex");
    const step = async (name, method, params) => {
      const id = `${name}-${nonce}`;
      const result = await post({ jsonrpc: "2.0", id, method, params }, { passThrough: false });
      if (result.kind !== "ok") return { fail: { ok: false, kind: result.kind, detail: sentenceFor(result), ...(result.code ? { code: result.code } : {}) } };
      const reply = result.messages.find((m) => m?.id === id);
      if (!reply) return { fail: { ok: false, kind: "error", detail: `Black 4 gave no answer to ${method}.` } };
      if (reply.error) return { fail: { ok: false, kind: "error", detail: plain(reply.error.message || `JSON-RPC error ${reply.error.code}`), code: reply.error.code } };
      return { value: reply.result };
    };
    const init = await step("init", "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "agentctl", version: VERSION } });
    if (init.fail) return init.fail;
    protocolVersion = init.value?.protocolVersion || "2025-06-18";
    await post({ jsonrpc: "2.0", method: "notifications/initialized" }, { passThrough: false });
    const listed = await step("list", "tools/list", {});
    if (listed.fail) return listed.fail;
    const names = new Set((listed.value?.tools ?? []).map((tool) => tool?.name));
    // A server that lists only some tools reaches the rest through call_tool.
    const viaCallTool = !names.has(name) && names.has("call_tool");
    if (!names.has(name) && !viaCallTool) return { ok: false, kind: "missing", detail: `Black 4 has no ${name} tool for this agent.` };
    const called = await step("call", "tools/call", viaCallTool ? { name: "call_tool", arguments: { name, arguments: args } } : { name, arguments: args });
    // What a server answers for a tool it does not have, or does not offer this
    // agent ("Tool get_buzz_audience not found", -32602): missing, not failed.
    const unknown = /unknown tool|not found|no such tool|not_found/i;
    if (called.fail) {
      return called.fail.kind === "error" && unknown.test(called.fail.detail)
        ? { ok: false, kind: "missing", detail: `Black 4 has no ${name} tool for this agent.` } : called.fail;
    }
    if (called.value?.isError) {
      const text = (called.value.content ?? []).filter((part) => part?.type === "text").map((part) => part.text).join(" ");
      if (viaCallTool && unknown.test(text)) {
        return { ok: false, kind: "missing", detail: `Black 4 has no ${name} tool for this agent.` };
      }
      return { ok: false, kind: "refused", detail: plain(text) || `${name} answered with an error.` };
    }
    return { ok: true, result: called.value };
  }

  function close() { for (const c of inflight.values()) c.abort(new Error("cancelled")); }
  return { handle, close, callOnce, endpoint: endpoint.href, owner };
}

/** Server-sent events: write each `data:` JSON message as it arrives. */
async function readEvents(stream, emit) {
  const decoder = new TextDecoder();
  let buffer = "";
  let data = [];
  const dispatch = () => {
    if (data.length) {
      const text = data.join("\n");
      data = [];
      if (text.trim()) {
        const parsed = JSON.parse(text);
        for (const m of Array.isArray(parsed) ? parsed : [parsed]) emit(m);
      }
    }
  };
  for await (const chunk of stream) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.search(/\r?\n|\r/)) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + (buffer.startsWith("\r\n", nl) ? 2 : 1));
      if (line === "") dispatch();
      else if (line.startsWith("data:")) data.push(line.slice(line[5] === " " ? 6 : 5));
    }
  }
  if (buffer.startsWith("data:")) data.push(buffer.slice(buffer[5] === " " ? 6 : 5));
  dispatch();
}

// ---------------------------------------------------------------- stdio

/** `black4-agent-mcp --call <tool>`: one call as the agent, its JSON
 * arguments on stdin (default {}), one JSON line out (see callOnce). The key
 * and attestation come from the environment, as for the server. */
async function callMain(name) {
  const log = (text) => process.stderr.write(`black4-agent-mcp: ${text}\n`);
  let input = "";
  if (!process.stdin.isTTY) for await (const chunk of process.stdin) input += chunk;
  let args = {};
  try { args = input.trim() ? JSON.parse(input) : {}; } catch { args = null; }
  const answer = args && typeof args === "object" && !Array.isArray(args)
    ? await createConnector({ write: () => {}, log }).callOnce(name, args)
    : { ok: false, kind: "setup", detail: "the arguments on stdin are not a JSON object" };
  process.stdout.write(`${JSON.stringify(answer)}\n`);
}

function main() {
  if (process.argv[2] === "--call") {
    const name = process.argv[3];
    if (!/^[a-z][a-z0-9_]{0,63}$/.test(name ?? "")) {
      process.stdout.write(`${JSON.stringify({ ok: false, kind: "setup", detail: "--call takes a tool name" })}\n`);
      return;
    }
    void callMain(name).catch((error) => {
      process.stdout.write(`${JSON.stringify({ ok: false, kind: "error", detail: plain(error?.message, 200) })}\n`);
    });
    return;
  }
  const log = (text) => process.stderr.write(`black4-agent-mcp: ${text}\n`);
  const write = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
  const connector = createConnector({ write, log });
  log(`forwarding to ${connector.endpoint}${connector.owner ? ` for owner ${connector.owner.slice(0, 8)}` : ""}`);
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  lines.on("line", (line) => {
    if (!line.trim()) return;
    let message;
    try { message = JSON.parse(line); } catch {
      return write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    }
    for (const m of Array.isArray(message) ? message : [message]) {
      connector.handle(m).catch((error) => {
        log(`internal error: ${plain(error?.message, 200)}`);
        if (m?.id !== undefined && m?.method) write({ jsonrpc: "2.0", id: m.id, error: { code: -32603, message: "The Black 4 connector failed on this request." } });
      });
    }
  });
  lines.on("close", () => { connector.close(); setTimeout(() => process.exit(0), 200); });
}

function invokedDirectly() {
  try {
    if (!process.argv[1]) return false;
    const self = realpathSync(fileURLToPath(import.meta.url));
    const entry = realpathSync(process.argv[1]);
    return process.platform === "win32"
      ? self.toLowerCase() === entry.toLowerCase()
      : self === entry;
  } catch { return false; }
}

if (invokedDirectly()) main();
