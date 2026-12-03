#!/usr/bin/env node
// The sign-in gate: lets a machine agent reach a Buzz community that requires
// federated sign-in (NIP-FI), with Block's stock buzz-acp and buzz CLI.
//
// Such a community refuses a connection unless it carries a
// `Nostr-Federated-Identity: Bearer <assertion>` header, an assertion the
// owner's sign-in server (Builderlab) mints for the agent key under an agent
// grant (block/buzz docs/nips/NIP-FA.md "Agent keys"). buzz-acp never sends
// one, so agentctl points the agent at this gate on 127.0.0.1 instead, and the
// gate talks to the community as the agent:
//
//   WebSocket  The gate opens the community's WebSocket with the header and
//              answers its NIP-42 AUTH with the agent's key and NIP-OA auth
//              tag, then lets buzz-acp log in to the gate (the gate's own
//              challenge, the same key) and joins the two byte for byte.
//   HTTP       Each request goes to https://<community> with the header; a
//              NIP-98 Authorization the agent signed for the gate's address is
//              signed again for the community's, unchanged otherwise.
//
// The grant is in <agent>/fi-grant.json ({grant, issuer, expiresAt}), written
// when the owner enrolls the agent; the gate mints a fresh assertion from it
// shortly before each one expires. Nothing secret is logged. It binds only
// 127.0.0.1. Loopback alone does not identify the calling process.
//
//   node fi-gate.mjs <agent folder>
//
// It writes {"port", "pid"} to <agent>/fi-gate.json and exits when the
// agent's buzz-acp (<agent>/pid) is gone, or when asked to stop (SIGTERM).
//
//   node fi-gate.mjs enroll <agent folder>   (the owner's session on stdin)
//
// Enrolls the agent: exchanges the owner's sign-in session (which the Black 4
// plugin got in the owner's browser) for an agent grant signed for by the
// agent's key, and saves it as fi-grant.json. The session is used once and
// kept nowhere. Prints {"ok": true, "expiresAt"} or {"ok": false, "code", "error"}.
import http from "node:http";
import tls from "node:tls";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { schnorr } from "@noble/curves/secp256k1.js";

export const BUILDERLAB = "https://app.builderlab.xyz/api/goose";
const ASSERTION_PATH = "/v1/nip-fi/agent-assertion";
const GRANT_PATH = "/v1/nip-fi/agent-grant";
const TOKEN_EXCHANGE = "urn:ietf:params:oauth:grant-type:token-exchange";
const SESSION_TOKEN = "urn:nostr:params:oauth:token-type:nip-fa-session";
const GRANT_TOKEN = "urn:nostr:params:oauth:token-type:nip-fi-agent-grant";
const AGENT_JWT = "nip-fi-agent+jwt";
const REMINT_BEFORE = 120; // seconds before an assertion expires
const MAX_BODY = 64 * 1024 * 1024;
const UPSTREAM_TIMEOUT = 15_000;

const sha256 = (data) => crypto.createHash("sha256").update(data).digest("hex");

export function signer(secretHex) {
  const secret = Uint8Array.from(Buffer.from(secretHex.trim(), "hex"));
  const pubkey = Buffer.from(schnorr.getPublicKey(secret)).toString("hex");
  return {
    pubkey,
    sign(kind, tags, content = "", createdAt = Math.floor(Date.now() / 1000)) {
      const id = sha256(JSON.stringify([0, pubkey, createdAt, kind, tags, content]));
      const sig = Buffer.from(schnorr.sign(Buffer.from(id, "hex"), secret)).toString("hex");
      return { id, pubkey, created_at: createdAt, kind, tags, content, sig };
    },
  };
}

export function verifyEvent(event) {
  try {
    const id = sha256(JSON.stringify([0, event.pubkey, event.created_at, event.kind, event.tags, event.content]));
    return id === event.id && schnorr.verify(Buffer.from(event.sig, "hex"), Buffer.from(id, "hex"), Buffer.from(event.pubkey, "hex"));
  } catch { return false; }
}

/** A NIP-98 proof for POSTing `body` to `url`. */
export function proof(key, url, body) {
  const event = key.sign(27235, [["u", url], ["method", "POST"], ["payload", sha256(body)]]);
  return "Nostr " + Buffer.from(JSON.stringify(event)).toString("base64");
}

/**
 * The agent's Authorization for `upstreamUrl`: a NIP-98 event (kind 27235) the
 * agent signed for the gate is signed again for the community, with the same
 * method and payload; a Blossom upload authorization (kind 24242) naming the
 * gate in its `server` tag is signed again naming the community's host, with
 * the same verb, blob hashes and expiry. Anything else passes through unchanged.
 */
export function resign(key, header, upstreamUrl, localUrl) {
  const match = /^Nostr\s+(\S+)$/.exec(header || "");
  if (!match) return header;
  let event;
  try { event = JSON.parse(Buffer.from(match[1], "base64").toString("utf8")); } catch { return header; }
  if (event?.pubkey !== key.pubkey || !verifyEvent(event) || !localUrl) return header;
  let tags;
  if (event.kind === 27235) {
    const urls = event.tags.filter((tag) => tag[0] === "u");
    if (urls.length !== 1 || urls[0][1] !== localUrl) return header;
    tags = event.tags.map((tag) => tag[0] === "u" ? ["u", upstreamUrl, ...tag.slice(2)] : tag);
  } else if (event.kind === 24242) {
    const localHost = new URL(localUrl).host;
    const namesGate = (tag) => tag[0] === "server" && tag[1] === localHost;
    if (!event.tags.some(namesGate)) return header;
    const host = new URL(upstreamUrl).host;
    tags = event.tags.map((tag) => namesGate(tag) ? ["server", host, ...tag.slice(2)] : tag);
  } else return header;
  return "Nostr " + Buffer.from(JSON.stringify(key.sign(event.kind, tags, event.content, event.created_at))).toString("base64");
}

/** The claims of a compact JWS, unverified (the community verifies it). */
function claims(jws) {
  const [header, payload] = String(jws).split(".");
  return { header: JSON.parse(Buffer.from(header, "base64url")), payload: JSON.parse(Buffer.from(payload, "base64url")) };
}

/** Assertions for one agent on one community, minted from its grant. */
export function assertions({ key, relay, grantFile, fetchImpl = fetch, now = () => Date.now() / 1000 }) {
  let cached = null;
  let pending = null;
  async function mint() {
    const grant = JSON.parse(fs.readFileSync(grantFile, "utf8"));
    if (!grant?.grant || !grant?.issuer) throw Object.assign(new Error("no agent grant"), { code: "no_grant" });
    const url = grant.issuer.replace(/\/+$/, "") + ASSERTION_PATH;
    const body = JSON.stringify({ relay_url: relay, nostr_pubkey: key.pubkey });
    const response = await fetchImpl(url, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(UPSTREAM_TIMEOUT),
      headers: { authorization: `Bearer ${grant.grant}`, "nostr-authorization": proof(key, url, body), "content-type": "application/json" },
      body,
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    if (response.status !== 200) {
      throw Object.assign(new Error(`sign-in server refused: ${response.status} ${json?.error || ""}`.trim()), { code: json?.error || `http_${response.status}`, status: response.status });
    }
    const { header, payload } = claims(json.assertion);
    if (json.nostr_pubkey !== key.pubkey || payload.nostr_pubkey !== key.pubkey || header.typ !== AGENT_JWT) {
      throw Object.assign(new Error("sign-in server answered for another key"), { code: "mismatch" });
    }
    return { assertion: json.assertion, expiresAt: Number(json.expires_at) || payload.exp };
  }
  return async function current() {
    if (cached && cached.expiresAt - REMINT_BEFORE > now()) return cached.assertion;
    pending ??= mint().finally(() => { pending = null; });
    cached = await pending;
    return cached.assertion;
  };
}

/**
 * The agent grant for `key` under the owner's sign-in `session` and NIP-OA
 * `authTag` (block/buzz docs/nips/NIP-FA.md "Agent grant"): the session goes
 * only in the form, never in an Authorization header, and every attempt
 * carries a fresh NIP-98 proof. Errors never carry the session.
 */
export async function enroll({ key, authTag, session, issuer = BUILDERLAB, fetchImpl = fetch, now = () => Date.now() / 1000 }) {
  const refuse = (code, message) => Object.assign(new Error(message), { code });
  if (typeof session !== "string" || !session || /\s/.test(session) || session.length > 4096) throw refuse("invalid_session", "the sign-in session is not valid");
  if (!Array.isArray(authTag) || authTag.length !== 4 || authTag[0] !== "auth") throw refuse("no_attestation", "the agent has no owner attestation");
  const base = issuer.replace(/\/+$/, "");
  const url = base + GRANT_PATH;
  const body = new URLSearchParams([
    ["grant_type", TOKEN_EXCHANGE], ["subject_token", session], ["subject_token_type", SESSION_TOKEN],
    ["requested_token_type", GRANT_TOKEN], ["agent_pubkey", key.pubkey], ["owner_attestation", JSON.stringify(authTag)],
  ]).toString();
  const response = await fetchImpl(url, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(UPSTREAM_TIMEOUT),
    headers: { "content-type": "application/x-www-form-urlencoded", "nostr-authorization": proof(key, url, body) },
    body,
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  if (response.status !== 200) {
    const code = typeof json?.error === "string" && /^[a-z_]{1,40}$/.test(json.error) ? json.error : `http_${response.status}`;
    throw refuse(code, `Builderlab refused the agent grant (${response.status} ${code})`);
  }
  if (json?.issued_token_type !== GRANT_TOKEN || json?.token_type !== "N_A") throw refuse("bad_grant", "Builderlab answered with another kind of token");
  if (json.nostr_owner_pubkey !== authTag[1]) throw refuse("bad_grant", "Builderlab answered for another owner");
  if (typeof json.access_token !== "string" || !json.access_token || typeof json.nip_fi_issuer !== "string" || !json.nip_fi_issuer) {
    throw refuse("bad_grant", "Builderlab's answer has no grant");
  }
  const lifetime = Number(json.expires_in);
  return { grant: json.access_token, issuer: base, expiresAt: Math.floor(now() + (Number.isFinite(lifetime) && lifetime > 0 ? lifetime : 0)) };
}

/** Saves a grant as <dir>/fi-grant.json, readable by the agent's user only. */
export function saveGrant(dir, { grant, issuer, expiresAt }) {
  const file = path.join(dir, "fi-grant.json");
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ grant, issuer, expiresAt }), { mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
}

// ------------------------------------------------------------- WebSocket frames
// Only what the login needs: text frames are read and written; everything else
// is forwarded as raw bytes once both sides are logged in.

/** One frame from `buf`, or null when incomplete. Unmasks client frames. */
export function readFrame(buf) {
  if (buf.length < 2) return null;
  const fin = (buf[0] & 0x80) !== 0;
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let length = buf[1] & 0x7f;
  let offset = 2;
  if (length === 126) { if (buf.length < 4) return null; length = buf.readUInt16BE(2); offset = 4; }
  else if (length === 127) { if (buf.length < 10) return null; length = Number(buf.readBigUInt64BE(2)); offset = 10; }
  const maskAt = offset;
  if (masked) offset += 4;
  if (buf.length < offset + length) return null;
  let payload = buf.subarray(offset, offset + length);
  if (masked) {
    const mask = buf.subarray(maskAt, maskAt + 4);
    payload = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]));
  }
  return { fin, opcode, payload, size: offset + length };
}

/** A text frame; masked when the gate is the client. */
export function textFrame(text, masked) {
  const payload = Buffer.from(text);
  const length = payload.length;
  const head = length < 126 ? Buffer.from([0x81, length]) : length < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
  if (length >= 126 && length < 65536) { head[0] = 0x81; head[1] = 126; head.writeUInt16BE(length, 2); }
  else if (length >= 65536) { head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(length), 2); }
  if (!masked) return Buffer.concat([head, payload]);
  head[1] |= 0x80;
  const mask = crypto.randomBytes(4);
  return Buffer.concat([head, mask, Buffer.from(payload.map((b, i) => b ^ mask[i % 4]))]);
}

function closeFrame(code, reason, masked) {
  const payload = Buffer.concat([Buffer.from([code >> 8, code & 0xff]), Buffer.from(reason).subarray(0, 120)]);
  const head = Buffer.from([0x88, payload.length | (masked ? 0x80 : 0)]);
  if (!masked) return Buffer.concat([head, payload]);
  const mask = crypto.randomBytes(4);
  return Buffer.concat([head, mask, Buffer.from(payload.map((b, i) => b ^ mask[i % 4]))]);
}

/**
 * Opens the community's WebSocket as the agent: the assertion header on the
 * upgrade, then NIP-42 AUTH with the agent's key and auth tag. Resolves with
 * the socket and any bytes the community sent after accepting the login.
 */
export function openUpstream({ host, port = 443, relay, key, authTag, assertion, connect = (o) => tls.connect(o) }) {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port, servername: host, ALPNProtocols: ["http/1.1"] });
    const wsKey = crypto.randomBytes(16).toString("base64");
    let buf = Buffer.alloc(0);
    let upgraded = false;
    let authId = null;
    const timer = setTimeout(() => fail(new Error("community did not finish the login in time")), UPSTREAM_TIMEOUT);
    function fail(error) { clearTimeout(timer); socket.destroy(); reject(error); }
    socket.on("error", fail);
    socket.on("close", () => fail(Object.assign(new Error("community closed the connection during login"), { code: "closed" })));
    socket.once(socket.encrypted !== undefined ? "secureConnect" : "connect", () => {
      socket.write([
        `GET / HTTP/1.1`, `Host: ${host}`, `Upgrade: websocket`, `Connection: Upgrade`,
        `Sec-WebSocket-Key: ${wsKey}`, `Sec-WebSocket-Version: 13`,
        `User-Agent: black4-fi-gate`, `Nostr-Federated-Identity: Bearer ${assertion}`, ``, ``,
      ].join("\r\n"));
    });
    socket.on("data", function onData(chunk) {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const end = buf.indexOf("\r\n\r\n");
        if (end < 0) return;
        const status = buf.subarray(0, end).toString().split("\r\n")[0];
        if (!/^HTTP\/1\.1 101 /.test(status)) {
          return fail(Object.assign(new Error(`community refused the connection: ${status.replace(/^HTTP\/1\.1 /, "")}`), { code: "refused", status: Number(status.split(" ")[1]) || 0 }));
        }
        upgraded = true;
        buf = buf.subarray(end + 4);
      }
      for (let frame = readFrame(buf); frame; frame = readFrame(buf)) {
        buf = buf.subarray(frame.size);
        if (frame.opcode === 8) return fail(Object.assign(new Error("community closed the connection during login"), { code: "closed" }));
        if (frame.opcode !== 1) continue;
        let message;
        try { message = JSON.parse(frame.payload.toString("utf8")); } catch { continue; }
        if (message[0] === "AUTH" && typeof message[1] === "string" && !authId) {
          const event = key.sign(22242, [["relay", relay], ["challenge", message[1]], ...(authTag ? [authTag] : [])]);
          authId = event.id;
          socket.write(textFrame(JSON.stringify(["AUTH", event]), true));
        } else if (message[0] === "OK" && message[1] === authId) {
          if (message[2] !== true) return fail(Object.assign(new Error(`community refused the agent's login: ${message[3] || ""}`.trim()), { code: "auth_refused" }));
          clearTimeout(timer);
          socket.removeListener("data", onData);
          socket.removeAllListeners("close");
          socket.removeListener("error", fail);
          return resolve({ socket, rest: buf });
        }
      }
    });
  });
}

/** The gate for one agent. Returns the listening server. */
export function gate({ community, key, authTag, assertion, log = () => {}, connectUpstream = openUpstream, fetchImpl = fetch }) {
  const upstream = new URL(community.replace(/^wss?:/, "https:"));
  const host = upstream.hostname;
  const port = Number(upstream.port) || 443;
  const relay = `wss://${upstream.host}`;
  const communityOrigin = `https://${upstream.host}`;

  const server = http.createServer(async (req, res) => {
    try {
      const target = new URL(req.url, communityOrigin);
      if (!req.url.startsWith("/") || target.origin !== communityOrigin || target.username || target.password || target.hash) {
        res.writeHead(400).end();
        return;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) { res.writeHead(413).end(); return; }
        chunks.push(chunk);
      }
      const headers = {};
      for (const [name, value] of Object.entries(req.headers)) {
        if (["host", "connection", "content-length", "transfer-encoding", "keep-alive", "upgrade", "nostr-federated-identity"].includes(name)) continue;
        headers[name] = value;
      }
      if (headers.authorization) {
        const localUrl = `http://127.0.0.1:${req.socket.localPort}${req.url}`;
        headers.authorization = resign(key, headers.authorization, target.href, localUrl);
      }
      headers["nostr-federated-identity"] = `Bearer ${await assertion()}`;
      const body = chunks.length && !["GET", "HEAD"].includes(req.method) ? Buffer.concat(chunks) : undefined;
      const response = await fetchImpl(target, { method: req.method, headers, body, redirect: "manual", signal: AbortSignal.timeout(120_000) });
      const out = {};
      response.headers.forEach((value, name) => {
        if (["content-encoding", "content-length", "transfer-encoding", "connection"].includes(name)) return;
        out[name] = value;
      });
      const data = Buffer.from(await response.arrayBuffer());
      out["content-length"] = String(data.length);
      res.writeHead(response.status, out).end(data);
    } catch (error) {
      log(`http ${req.method} failed: ${error.message}`);
      if (!res.headersSent) res.writeHead(error.status === 401 || error.code === "invalid_grant" ? 401 : 502, { "content-type": "text/plain" });
      res.end(error.code === "invalid_grant" ? "agent sign-in expired: the owner must sign in again\n" : "community unreachable\n");
    }
  });

  server.on("upgrade", async (req, client, head) => {
    client.on("error", () => {});
    let upstreamSocket = null;
    try {
      const opened = await connectUpstream({ host, port, relay, key, authTag, assertion: await assertion() });
      upstreamSocket = opened.socket;
      const accept = crypto.createHash("sha1").update(String(req.headers["sec-websocket-key"]) + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
      client.write(["HTTP/1.1 101 Switching Protocols", "Upgrade: websocket", "Connection: Upgrade", `Sec-WebSocket-Accept: ${accept}`, "", ""].join("\r\n"));
      const challenge = crypto.randomBytes(32).toString("hex");
      client.write(textFrame(JSON.stringify(["AUTH", challenge]), false));
      // Wait for the agent's own login to the gate; frames it sends first go
      // on to the community as they are (they are valid client frames).
      let buf = head?.length ? Buffer.from(head) : Buffer.alloc(0);
      const held = [];
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("agent did not log in to the gate")), UPSTREAM_TIMEOUT);
        function onData(chunk) {
          buf = Buffer.concat([buf, chunk]);
          for (let frame = readFrame(buf); frame; frame = readFrame(buf)) {
            const raw = buf.subarray(0, frame.size);
            buf = buf.subarray(frame.size);
            let message = null;
            if (frame.opcode === 1) { try { message = JSON.parse(frame.payload.toString("utf8")); } catch {} }
            if (message?.[0] === "AUTH" && message[1] && typeof message[1] === "object") {
              const event = message[1];
              const ok = event.kind === 22242 && event.pubkey === key.pubkey && verifyEvent(event)
                && event.tags.some((t) => t[0] === "challenge" && t[1] === challenge);
              client.write(textFrame(JSON.stringify(["OK", event.id, ok, ok ? "" : "auth-required: not this gate's agent"]), false));
              if (!ok) { clearTimeout(timer); return reject(new Error("a different key tried the gate")); }
              clearTimeout(timer);
              client.removeListener("data", onData);
              held.push(buf); // anything after the login goes on unchanged
              return resolve();
            }
            held.push(Buffer.from(raw));
          }
        }
        client.on("data", onData);
        client.once("close", () => { clearTimeout(timer); reject(new Error("agent left during login")); });
      });
      for (const chunk of held) if (chunk.length) upstreamSocket.write(chunk);
      if (opened.rest.length) client.write(opened.rest);
      client.pipe(upstreamSocket);
      upstreamSocket.pipe(client);
      upstreamSocket.on("error", () => client.destroy());
      upstreamSocket.on("close", () => client.destroy());
      client.on("close", () => upstreamSocket.destroy());
    } catch (error) {
      log(`websocket failed: ${error.message}`);
      upstreamSocket?.destroy();
      if (!client.writable) return;
      if (error.code === "invalid_grant" || error.status === 401) {
        client.end("HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nagent sign-in expired: the owner must sign in again\n");
      } else {
        client.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
      }
    }
  });
  return server;
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

function main() {
  const dir = path.resolve(process.argv[2] || "");
  const settings = JSON.parse(fs.readFileSync(path.join(dir, "agent.json"), "utf8"));
  const key = signer(fs.readFileSync(path.join(dir, "key"), "utf8"));
  const community = settings.community;
  const relay = `wss://${new URL(community.replace(/^wss?:/, "https:")).host}`;
  const log = (line) => { try { fs.appendFileSync(path.join(dir, "fi-gate.log"), `${new Date().toISOString()} ${line}\n`, { mode: 0o600 }); } catch {} };
  const current = assertions({ key, relay, grantFile: path.join(dir, "fi-grant.json") });
  const server = gate({ community, key, authTag: settings.auth, assertion: current, log });
  server.listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    const file = path.join(dir, "fi-gate.json");
    fs.writeFileSync(file + ".tmp", JSON.stringify({ port, pid: process.pid }), { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
    log(`listening on 127.0.0.1:${port} for ${relay}`);
  });
  // Exit once the agent's buzz-acp has been gone a full minute: a restart
  // (stop, then start) passes through a moment with no pid at all.
  let seen = Date.now();
  setInterval(() => {
    let pid = 0;
    try { pid = Number(fs.readFileSync(path.join(dir, "pid"), "utf8").trim()); } catch {}
    if (pid && alive(pid)) seen = Date.now();
    else if (Date.now() - seen > 60_000) { log("agent stopped; gate exiting"); process.exit(0); }
  }, 10_000);
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => process.exit(0));
}

async function enrollMain(dirArg) {
  const reply = (value, code) => { process.stdout.write(JSON.stringify(value) + "\n"); process.exitCode = code; };
  try {
    const dir = path.resolve(dirArg || "");
    const settings = JSON.parse(fs.readFileSync(path.join(dir, "agent.json"), "utf8"));
    const key = signer(fs.readFileSync(path.join(dir, "key"), "utf8"));
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const session = Buffer.concat(chunks).toString("utf8").trim();
    const grant = await enroll({ key, authTag: settings.auth, session });
    saveGrant(dir, grant);
    reply({ ok: true, expiresAt: grant.expiresAt }, 0);
  } catch (e) {
    reply({ ok: false, code: e.code || "failed", error: e.code ? e.message : `enrollment failed: ${e.name}` }, 1);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  if (process.argv[2] === "enroll") enrollMain(process.argv[3]);
  else main();
}
