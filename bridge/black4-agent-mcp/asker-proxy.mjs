#!/usr/bin/env node
// Per-worker ACP stdio proxy that supplies a verified BUZZ_ASKER_EVENT_FILE on
// stock buzz-acp (without forking Buzz).
//
// How it works:
//   1. agentctl points BUZZ_ACP_AGENT_COMMAND at mcp/asker-proxy and prepends
//      the real ACP adapter command to BUZZ_ACP_AGENT_ARGS.
//   2. Each ACP worker process allocates its own private asker file (mode 0600),
//      so concurrent turns (BUZZ_ACP_AGENTS >= 2) never share or race on state.
//   3. On JSON-RPC `session/new`, the proxy injects BUZZ_ASKER_EVENT_FILE into
//      every declared `params.mcpServers[*].env` entry (as well as the child
//      adapter's environment) so the Black 4 MCP connector always receives it.
//   4. On JSON-RPC `session/prompt`, the proxy inspects the prompt text BEFORE
//      forwarding to the adapter:
//        - Strips <thread-context> and <conversation-context> blocks.
//        - Extracts the triggering event id/pubkey from the first top-level
//          <buzz-event> (or verifies a single author across <buzz-events>),
//          reading only header lines before Content: (immune to prompt injection).
//        - Fetches the raw signed Nostr event by id from BUZZ_RELAY_URL (with
//          NIP-42 AUTH when challenged), verifies both its NIP-01 SHA-256 id
//          serialization and its BIP-340 Schnorr signature, and atomically writes
//          it to BUZZ_ASKER_EVENT_FILE.
//        - On heartbeat/scheduled prompts (no triggering <buzz-event>), multi-
//          author batches, or any fetch/verification failure, atomically empties
//          BUZZ_ASKER_EVENT_FILE so black4-agent-mcp sends no asker and strips
//          any model-supplied _meta["ai.black4/asker"].
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

import { schnorr, secretKey } from "./black4-agent-mcp.mjs";

const HEX64 = /^[0-9a-f]{64}$/;
const HEX128 = /^[0-9a-f]{128}$/;
const DEFAULT_FETCH_TIMEOUT_MS = 3000;

const sha256Hex = (text) => crypto.createHash("sha256").update(text, "utf8").digest("hex");

/** Verify a Nostr event's shape, NIP-01 canonical SHA-256 id, and BIP-340 Schnorr signature. */
export function verifyNostrEvent(event, expected = {}) {
  if (!event || typeof event !== "object" || Array.isArray(event)) return false;
  const { id, pubkey, created_at, kind, tags, content, sig } = event;
  if (typeof id !== "string" || !HEX64.test(id)) return false;
  if (typeof pubkey !== "string" || !HEX64.test(pubkey)) return false;
  if (typeof sig !== "string" || !HEX128.test(sig)) return false;
  if (!Number.isInteger(created_at) || created_at < 0) return false;
  if (!Number.isInteger(kind) || kind < 0 || kind > 65535) return false;
  if (!Array.isArray(tags) || !tags.every((t) => Array.isArray(t) && t.every((v) => typeof v === "string"))) return false;
  if (typeof content !== "string") return false;
  if (expected.id && id !== expected.id.toLowerCase()) return false;
  if (expected.pubkey && pubkey !== expected.pubkey.toLowerCase()) return false;
  try {
    const computed = sha256Hex(JSON.stringify([0, pubkey, created_at, kind, tags, content]));
    if (computed !== id) return false;
    return schnorr.verify(
      Uint8Array.from(Buffer.from(sig, "hex")),
      Uint8Array.from(Buffer.from(id, "hex")),
      Uint8Array.from(Buffer.from(pubkey, "hex")),
    );
  } catch {
    return false;
  }
}

/** Parse one <buzz-event> body (either buzz-acp's text header format or JSON).
 * Only reads metadata lines BEFORE `Content:` so message text cannot inject fake headers. */
function parseBuzzEventBody(body) {
  const trimmed = String(body ?? "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed);
      const id = typeof obj?.id === "string" ? obj.id.trim().toLowerCase() : "";
      const pubkey = typeof obj?.pubkey === "string" ? obj.pubkey.trim().toLowerCase() : "";
      if (HEX64.test(id)) return { id, pubkey: HEX64.test(pubkey) ? pubkey : null };
    } catch {
      return null;
    }
    return null;
  }
  const lines = trimmed.split(/\r?\n/);
  let id = null;
  let pubkey = null;
  for (const line of lines) {
    if (/^Content:/i.test(line)) break;
    const idMatch = /^Event ID:\s*([0-9a-fA-F]{64})\s*$/.exec(line);
    if (idMatch && !id) id = idMatch[1].toLowerCase();
    const fromMatch = /^From:.*\bhex:\s*([0-9a-fA-F]{64})\b/i.exec(line);
    if (fromMatch && !pubkey) pubkey = fromMatch[1].toLowerCase();
  }
  return id ? { id, pubkey } : null;
}

/** Remove non-triggering context sections before looking for the active <buzz-event>. */
function stripContextSections(text) {
  return String(text ?? "")
    .replace(/<thread-context(?:\s[^>]*)?>[\s\S]*?<\/thread-context>/gi, "")
    .replace(/<conversation-context(?:\s[^>]*)?>[\s\S]*?<\/conversation-context>/gi, "")
    .replace(/<earlier-request(?:\s[^>]*)?>[\s\S]*?<\/earlier-request>/gi, "");
}

/** Extract the triggering event `{ id, pubkey }` from an ACP `session/prompt` params object.
 * Returns null for heartbeats, non-event prompts, or multi-author batches (fail closed). */
export function extractTriggerEventRef(promptParams) {
  const blocks = Array.isArray(promptParams?.prompt)
    ? promptParams.prompt
    : typeof promptParams === "string"
      ? [{ type: "text", text: promptParams }]
      : [];
  const text = blocks
    .filter((b) => b && (b.type === "text" || typeof b.text === "string"))
    .map((b) => String(b.text ?? ""))
    .join("\n");
  if (!text) return null;

  const cleaned = stripContextSections(text);

  // If buzz-acp delivered a batched <buzz-events> block, verify all events share one author.
  const batchMatch = /<buzz-events(?:\s[^>]*)?>([\s\S]*?)<\/buzz-events>/i.exec(cleaned);
  if (batchMatch) {
    const inner = batchMatch[1];
    const refs = [];
    const re = /<buzz-event(?:\s[^>]*)?>([\s\S]*?)<\/buzz-event>/gi;
    let m;
    while ((m = re.exec(inner)) !== null) {
      const ref = parseBuzzEventBody(m[1]);
      if (ref) refs.push(ref);
    }
    if (!refs.length) return null;
    const authors = new Set(refs.map((r) => r.pubkey).filter(Boolean));
    if (authors.size !== 1) return null; // Fail closed on multi-author or anonymous batches.
    return refs[refs.length - 1];
  }

  // Single triggering <buzz-event>: take ONLY the first match so content cannot inject a later fake tag.
  const singleMatch = /<buzz-event(?:\s[^>]*)?>([\s\S]*?)<\/buzz-event>/i.exec(cleaned);
  if (singleMatch) return parseBuzzEventBody(singleMatch[1]);

  // Fallback for merged steer blocks without nested <buzz-event> tags.
  const steerMatch = /<(?:new-message-arrived-while-you-were-working|new-request-supersedes-previous)(?:\s[^>]*)?>([\s\S]*?)<\/(?:new-message-arrived-while-you-were-working|new-request-supersedes-previous)>/i.exec(cleaned);
  if (steerMatch) return parseBuzzEventBody(steerMatch[1]);

  return null;
}

/** Inject BUZZ_ASKER_EVENT_FILE into every `session/new` or `session/load` mcpServer env array. */
export function injectAskerEnvIntoSessionNew(frame, askerFile) {
  if (!frame || (frame.method !== "session/new" && frame.method !== "session/load") || !Array.isArray(frame.params?.mcpServers)) return frame;
  const mcpServers = frame.params.mcpServers.map((server) => {
    if (!server || typeof server !== "object") return server;
    const existing = Array.isArray(server.env) ? server.env.filter((e) => e?.name !== "BUZZ_ASKER_EVENT_FILE") : [];
    return {
      ...server,
      env: [...existing, { name: "BUZZ_ASKER_EVENT_FILE", value: askerFile }],
    };
  });
  return { ...frame, params: { ...frame.params, mcpServers } };
}

function buildNip42AuthEvent(secret, relayUrl, challenge, authTagRaw) {
  const pubkey = Buffer.from(schnorr.getPublicKey(secret)).toString("hex");
  const createdAt = Math.floor(Date.now() / 1000);
  const tags = [["relay", relayUrl], ["challenge", challenge]];
  if (authTagRaw) {
    try {
      const parsed = JSON.parse(authTagRaw);
      if (Array.isArray(parsed) && parsed.length === 4 && parsed[0] === "auth" && parsed.every((v) => typeof v === "string")) {
        tags.push(parsed);
      }
    } catch {
      // Ignore malformed BUZZ_AUTH_TAG; relay will decide if plain NIP-42 is sufficient.
    }
  }
  const id = sha256Hex(JSON.stringify([0, pubkey, createdAt, 22242, tags, ""]));
  const sig = Buffer.from(schnorr.sign(Uint8Array.from(Buffer.from(id, "hex")), secret)).toString("hex");
  return { id, pubkey, created_at: createdAt, kind: 22242, tags, content: "", sig };
}

/** Fetch one signed Nostr event by id from `relayUrl`, answering NIP-42 AUTH if challenged. */
export function fetchSignedEvent(ref, {
  relayUrl,
  privateKey,
  authTag,
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
  WebSocketImpl = globalThis.WebSocket,
} = {}) {
  if (!ref?.id || !HEX64.test(ref.id) || !relayUrl || typeof WebSocketImpl !== "function") {
    return Promise.resolve(null);
  }
  let secret = null;
  if (privateKey) {
    try { secret = secretKey(privateKey); } catch { secret = null; }
  }
  return new Promise((resolve) => {
    let settled = false;
    let ws;
    let subId = `asker-${crypto.randomBytes(6).toString("hex")}`;
    let reqSent = false;
    let authEventId = null;
    let awaitingAuthOk = false;

    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws?.close(); } catch { /* ignore */ }
      resolve(value);
    };

    const sendReq = () => {
      if (reqSent || !ws || ws.readyState !== 1) return;
      reqSent = true;
      try {
        ws.send(JSON.stringify(["REQ", subId, { ids: [ref.id], limit: 1 }]));
      } catch {
        finish(null);
      }
    };

    const timer = setTimeout(() => finish(null), timeoutMs);
    timer.unref?.();

    try {
      ws = new WebSocketImpl(relayUrl);
    } catch {
      finish(null);
      return;
    }

    ws.addEventListener("open", () => {
      sendReq();
    });

    ws.addEventListener("message", (msg) => {
      let frame;
      try { frame = JSON.parse(typeof msg.data === "string" ? msg.data : Buffer.from(msg.data).toString("utf8")); } catch { return; }
      if (!Array.isArray(frame) || frame.length < 2) return;
      const type = frame[0];
      if (type === "AUTH" && typeof frame[1] === "string" && secret && !authEventId) {
        const authEv = buildNip42AuthEvent(secret, relayUrl, frame[1], authTag);
        authEventId = authEv.id;
        awaitingAuthOk = true;
        try { ws.send(JSON.stringify(["AUTH", authEv])); } catch { finish(null); }
        return;
      }
      if (type === "OK" && authEventId && frame[1] === authEventId) {
        awaitingAuthOk = false;
        if (frame[2] === true) {
          subId = `asker-${crypto.randomBytes(6).toString("hex")}`;
          reqSent = false;
          sendReq();
        } else {
          finish(null);
        }
        return;
      }
      if (type === "EVENT" && frame[1] === subId && frame[2]) {
        const ev = frame[2];
        finish(verifyNostrEvent(ev, ref) ? ev : null);
        return;
      }
      if (type === "EOSE" && frame[1] === subId) {
        if (!awaitingAuthOk) finish(null);
        return;
      }
      if (type === "CLOSED" && frame[1] === subId) {
        const reason = String(frame[2] ?? "");
        if (!/^auth-required:/i.test(reason) || !secret) finish(null);
      }
    });

    ws.addEventListener("error", () => finish(null));
    ws.addEventListener("close", () => finish(null));
  });
}

function writeAtomicPrivate(filePath, content) {
  const tmp = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, content, { mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

/** Run the stdio ACP proxy wrapping `command` + `args`. */
export function runProxy(command, args, env = process.env) {
  if (!command) {
    process.stderr.write("asker-proxy: missing target ACP command\n");
    process.exit(2);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "black4-asker-"));
  fs.chmodSync(dir, 0o700);
  const askerFile = path.join(dir, `asker-${process.pid}.json`);
  writeAtomicPrivate(askerFile, "");

  const cleanup = () => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  };

  const childEnv = { ...env, BUZZ_ASKER_EVENT_FILE: askerFile };
  const child = spawn(command, args, {
    env: childEnv,
    stdio: ["pipe", "inherit", "inherit"],
  });

  child.on("error", (err) => {
    process.stderr.write(`asker-proxy: failed to spawn ${command}: ${err.message}\n`);
    cleanup();
    process.exit(127);
  });

  child.on("exit", (code, signal) => {
    cleanup();
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 0);
  });

  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(sig, () => {
      try { child.kill(sig); } catch { /* ignore */ }
    });
  }

  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  // Process stdin frames strictly sequentially so `session/prompt` always finishes
  // writing BUZZ_ASKER_EVENT_FILE before forwarding to the adapter.
  let queue = Promise.resolve();
  rl.on("line", (line) => {
    queue = queue.then(async () => {
      let outLine = line;
      let parsed = null;
      if (line.startsWith("{")) {
        try { parsed = JSON.parse(line); } catch { parsed = null; }
      }
      if (parsed && (parsed.method === "session/new" || parsed.method === "session/load")) {
        outLine = JSON.stringify(injectAskerEnvIntoSessionNew(parsed, askerFile));
      } else if (parsed && parsed.method === "session/prompt") {
        const ref = extractTriggerEventRef(parsed.params);
        if (ref) {
          const verified = await fetchSignedEvent(ref, {
            relayUrl: env.BUZZ_RELAY_URL,
            privateKey: env.BUZZ_PRIVATE_KEY,
            authTag: env.BUZZ_AUTH_TAG,
          });
          writeAtomicPrivate(askerFile, verified ? JSON.stringify(verified) : "");
        } else {
          writeAtomicPrivate(askerFile, "");
        }
      }
      if (!child.stdin.destroyed) {
        child.stdin.write(`${outLine}\n`);
      }
    }).catch((err) => {
      process.stderr.write(`asker-proxy: frame error: ${err?.message ?? err}\n`);
      if (!child.stdin.destroyed) child.stdin.write(`${line}\n`);
    });
  });

  rl.on("close", () => {
    queue.finally(() => {
      try { child.stdin.end(); } catch { /* ignore */ }
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  runProxy(command, args);
}
