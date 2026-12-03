// The sign-in gate for machine agents on NIP-FI communities
// (bridge/black4-agent-mcp/fi-gate.mjs).
// Needs its pinned dependency: npm ci --prefix bridge/black4-agent-mcp
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const DIR = new URL("../bridge/black4-agent-mcp/", import.meta.url);
if (!fs.existsSync(new URL("node_modules/@noble/curves/package.json", DIR))) {
  throw new Error("The connector's dependency is missing: run  npm ci --prefix bridge/black4-agent-mcp");
}
const { signer, verifyEvent, resign, assertions, gate, openUpstream, readFrame, textFrame, enroll, saveGrant } = await import(new URL("fi-gate.mjs", DIR).href);

const agent = signer(crypto.randomBytes(32).toString("hex"));
const other = signer(crypto.randomBytes(32).toString("hex"));
const owner = signer(crypto.randomBytes(32).toString("hex"));
const AUTH_TAG = ["auth", owner.pubkey, "", "ab".repeat(64)];
const COMMUNITY = "https://acme.communities.example";
const RELAY = "wss://acme.communities.example";
const ISSUER = "https://issuer.example/api";
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const nostrAuth = (event) => "Nostr " + Buffer.from(JSON.stringify(event)).toString("base64");
const decodeAuth = (header) => JSON.parse(Buffer.from(header.replace(/^Nostr /, ""), "base64").toString());
/** Tracks a server's sockets, upgraded ones included, so a test can end them all. */
function tracked(server) {
  const sockets = new Set();
  server.on("connection", (socket) => { sockets.add(socket); socket.on("close", () => sockets.delete(socket)); });
  server.shut = () => { for (const socket of sockets) socket.destroy(); server.close(); };
  return server;
}
const jwt = (payload, typ = "nip-fi-agent+jwt") =>
  [Buffer.from(JSON.stringify({ alg: "ES256", typ })).toString("base64url"), Buffer.from(JSON.stringify(payload)).toString("base64url"), "sig"].join(".");

function grantFile(content = { grant: "grant-123", issuer: ISSUER, expiresAt: 0 }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fi-gate-"));
  const file = path.join(dir, "fi-grant.json");
  fs.writeFileSync(file, JSON.stringify(content));
  return file;
}

/** A sign-in server that mints agent assertions; records each request. */
function issuer({ status = 200, error, pubkey = agent.pubkey, typ, lifetime = 3600 } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    if (status !== 200) return new Response(JSON.stringify({ error }), { status });
    const exp = Math.floor(Date.now() / 1000) + lifetime;
    const assertion = jwt({ nostr_pubkey: pubkey, aud: COMMUNITY, exp, n: calls.length }, typ);
    return new Response(JSON.stringify({ assertion, nostr_pubkey: pubkey, expires_at: exp }), { status: 200 });
  };
  return { calls, fetchImpl };
}

test("an agent's NIP-98 proof for the gate is signed again for the community, method and payload unchanged", () => {
  const localUrl = "http://127.0.0.1:4000/query?x=1";
  const event = agent.sign(27235, [["u", localUrl], ["method", "POST"], ["payload", sha("{}")]], "", 1700000000);
  const header = nostrAuth(event);
  const out = decodeAuth(resign(agent, header, COMMUNITY + "/query?x=1", localUrl));
  assert.ok(verifyEvent(out));
  assert.equal(out.pubkey, agent.pubkey);
  assert.equal(out.created_at, event.created_at);
  assert.equal(resign(agent, header, COMMUNITY + "/status", "http://127.0.0.1:4000/status"), header);
  assert.deepEqual(out.tags, [["u", "https://acme.communities.example/query?x=1"], ["method", "POST"], ["payload", sha("{}")]]);
});

test("an agent's Blossom upload authorization for the gate is signed again for the community's host, verb, hashes and expiry unchanged", () => {
  const localUrl = "http://127.0.0.1:40013/media/upload";
  const upstreamUrl = COMMUNITY + "/media/upload";
  const expiry = String(Math.floor(Date.now() / 1000) + 300);
  const event = agent.sign(24242, [["t", "upload"], ["x", sha("blob")], ["expiration", expiry], ["server", "127.0.0.1:40013"], ["server", "media.example"]], "Upload photo.jpg", 1700000000);
  const out = decodeAuth(resign(agent, nostrAuth(event), upstreamUrl, localUrl));
  assert.ok(verifyEvent(out));
  assert.equal(out.created_at, event.created_at);
  assert.equal(out.kind, 24242);
  assert.equal(out.pubkey, agent.pubkey);
  assert.equal(out.content, "Upload photo.jpg");
  assert.deepEqual(out.tags, [["t", "upload"], ["x", sha("blob")], ["expiration", expiry], ["server", "acme.communities.example"], ["server", "media.example"]]);
  const foreign = nostrAuth(other.sign(24242, [["t", "upload"], ["server", "127.0.0.1:40013"]]));
  assert.equal(resign(agent, foreign, upstreamUrl, localUrl), foreign);
  const otherServer = nostrAuth(agent.sign(24242, [["t", "upload"], ["server", "media.example"]]));
  assert.equal(resign(agent, otherServer, upstreamUrl, localUrl), otherServer);
});

test("the gate signs nothing for another key, a forged proof or another kind", () => {
  const localUrl = "http://127.0.0.1:4000/x";
  const foreign = nostrAuth(other.sign(27235, [["u", localUrl], ["method", "GET"]]));
  assert.equal(resign(agent, foreign, COMMUNITY + "/x", localUrl), foreign);
  const forged = agent.sign(27235, [["u", localUrl], ["method", "GET"]]);
  forged.tags = [["u", "http://127.0.0.1:4000/admin"], ["method", "DELETE"]];
  assert.equal(resign(agent, nostrAuth(forged), COMMUNITY + "/admin", "http://127.0.0.1:4000/admin"), nostrAuth(forged));
  const blossom = nostrAuth(agent.sign(24242, [["t", "upload"]]));
  assert.equal(resign(agent, blossom, COMMUNITY + "/x", localUrl), blossom);
  const note = nostrAuth(agent.sign(1, [["server", "127.0.0.1:4000"]]));
  assert.equal(resign(agent, note, COMMUNITY + "/x", localUrl), note);
  assert.equal(resign(agent, "Bearer abc", COMMUNITY + "/x", localUrl), "Bearer abc");
});

test("assertions come from the grant with a fresh proof by the agent key, and are reused until shortly before they expire", async () => {
  const server = issuer();
  const current = assertions({ key: agent, relay: RELAY, grantFile: grantFile(), fetchImpl: server.fetchImpl });
  const first = await current();
  assert.equal(await current(), first);
  assert.equal(server.calls.length, 1);
  const { url, init } = server.calls[0];
  assert.equal(url, ISSUER + "/v1/nip-fi/agent-assertion");
  assert.equal(init.headers.authorization, "Bearer grant-123");
  assert.equal(init.redirect, "manual");
  assert.deepEqual(JSON.parse(init.body), { relay_url: RELAY, nostr_pubkey: agent.pubkey });
  const proof = decodeAuth(init.headers["nostr-authorization"]);
  assert.ok(verifyEvent(proof));
  assert.equal(proof.kind, 27235);
  assert.equal(proof.pubkey, agent.pubkey);
  assert.deepEqual(proof.tags, [["u", url], ["method", "POST"], ["payload", sha(init.body)]]);

  const short = issuer({ lifetime: 60 });
  const again = assertions({ key: agent, relay: RELAY, grantFile: grantFile(), fetchImpl: short.fetchImpl });
  assert.notEqual(await again(), await again());
});

test("a refused grant, or an assertion for another key or of another type, is an error", async () => {
  const expired = assertions({ key: agent, relay: RELAY, grantFile: grantFile(), fetchImpl: issuer({ status: 401, error: "invalid_grant" }).fetchImpl });
  await assert.rejects(expired(), (e) => e.code === "invalid_grant" && e.status === 401);
  const wrongKey = assertions({ key: agent, relay: RELAY, grantFile: grantFile(), fetchImpl: issuer({ pubkey: other.pubkey }).fetchImpl });
  await assert.rejects(wrongKey(), (e) => e.code === "mismatch");
  const humanJwt = assertions({ key: agent, relay: RELAY, grantFile: grantFile(), fetchImpl: issuer({ typ: "nip-fi+jwt" }).fetchImpl });
  await assert.rejects(humanJwt(), (e) => e.code === "mismatch");
  const none = assertions({ key: agent, relay: RELAY, grantFile: grantFile({}), fetchImpl: issuer().fetchImpl });
  await assert.rejects(none(), (e) => e.code === "no_grant");
});

test("frames round-trip, masked and not, at every length size", () => {
  for (const size of [5, 300, 70000]) {
    for (const masked of [true, false]) {
      const text = "x".repeat(size);
      const frame = readFrame(textFrame(text, masked));
      assert.equal(frame.opcode, 1);
      assert.equal(frame.payload.toString(), text);
    }
  }
  assert.equal(readFrame(textFrame("hello", true).subarray(0, 4)), null);
});

/**
 * A community that requires the assertion header and NIP-42 AUTH by the
 * agent with its auth tag, then answers each REQ with an EOSE.
 */
function fakeCommunity({ assertion = () => true } = {}) {
  const seen = { headers: [], auths: [] };
  const server = tracked(http.createServer((req, res) => res.writeHead(404).end()));
  server.on("upgrade", (req, socket) => {
    seen.headers.push(req.headers["nostr-federated-identity"]);
    if (!assertion(req.headers["nostr-federated-identity"])) {
      socket.end("HTTP/1.1 401 Unauthorized\r\nwww-authenticate: Nostr\r\n\r\n");
      return;
    }
    const accept = crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const challenge = crypto.randomBytes(16).toString("hex");
    socket.write(textFrame(JSON.stringify(["AUTH", challenge]), false));
    let buf = Buffer.alloc(0);
    let authed = false;
    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      for (let frame = readFrame(buf); frame; frame = readFrame(buf)) {
        buf = buf.subarray(frame.size);
        if (frame.opcode !== 1) continue;
        const message = JSON.parse(frame.payload.toString());
        if (message[0] === "AUTH") {
          const event = message[1];
          seen.auths.push(event);
          const ok = verifyEvent(event) && event.pubkey === agent.pubkey
            && event.tags.some((t) => t[0] === "challenge" && t[1] === challenge)
            && event.tags.some((t) => t[0] === "relay" && t[1] === RELAY)
            && event.tags.some((t) => JSON.stringify(t) === JSON.stringify(AUTH_TAG));
          authed = ok;
          socket.write(textFrame(JSON.stringify(["OK", event.id, ok, ok ? "" : "auth-required: bad"]), false));
        } else if (message[0] === "REQ") {
          socket.write(textFrame(JSON.stringify(authed ? ["EOSE", message[1]] : ["CLOSED", message[1], "auth-required:"]), false));
        }
      }
    });
    socket.on("error", () => {});
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, seen, port: server.address().port })));
}

async function startGate(community, { current } = {}) {
  const minted = [];
  const assertion = current ?? (async () => { const a = `assertion-${minted.length + 1}`; minted.push(a); return a; });
  const server = tracked(gate({
    community: COMMUNITY, key: agent, authTag: AUTH_TAG, assertion,
    connectUpstream: (options) => openUpstream({ ...options, connect: () => net.connect(community.port, "127.0.0.1") }),
  }));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, port: server.address().port, minted };
}

/** A WebSocket client like buzz-acp: answers the gate's AUTH with `key`. */
function client(port, key) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const messages = [];
    ws.onerror = () => reject(new Error("connection failed"));
    ws.onmessage = (m) => {
      const message = JSON.parse(m.data);
      messages.push(message);
      if (message[0] === "AUTH") {
        ws.send(JSON.stringify(["AUTH", key.sign(22242, [["relay", `ws://127.0.0.1:${port}`], ["challenge", message[1]]])]));
      } else if (message[0] === "OK") {
        resolve({ ws, messages, ok: message[2] });
      }
    };
  });
}

const next = (ws) => new Promise((resolve) => ws.addEventListener("message", (m) => resolve(JSON.parse(m.data)), { once: true }));

test("the agent reaches the community through the gate: header, the agent's own AUTH upstream, then a plain pipe", async () => {
  const community = await fakeCommunity({ assertion: (h) => /^Bearer assertion-\d+$/.test(h || "") });
  const g = await startGate(community);
  try {
    const { ws, ok } = await client(g.port, agent);
    assert.equal(ok, true);
    assert.deepEqual(community.seen.headers, ["Bearer assertion-1"]);
    assert.equal(community.seen.auths.length, 1);
    assert.equal(community.seen.auths[0].pubkey, agent.pubkey);
    ws.send(JSON.stringify(["REQ", "s1", { kinds: [9] }]));
    assert.deepEqual(await next(ws), ["EOSE", "s1"]);
    ws.close();
  } finally {
    g.server.shut();
    community.server.shut();
  }
});

test("another key cannot use an agent's gate", async () => {
  const community = await fakeCommunity();
  const g = await startGate(community);
  try {
    const { ws, ok, messages } = await client(g.port, other);
    assert.equal(ok, false);
    assert.match(messages.at(-1)[3], /not this gate's agent/);
    ws.close();
  } finally {
    g.server.shut();
    community.server.shut();
  }
});

test("a refused or expired grant shows the agent a 401, not a hang", async () => {
  const community = await fakeCommunity();
  const g = await startGate(community, { current: async () => { throw Object.assign(new Error("refused"), { code: "invalid_grant", status: 401 }); } });
  try {
    const status = await new Promise((resolve) => {
      const req = http.request({ host: "127.0.0.1", port: g.port, headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Key": "a2V5a2V5a2V5a2V5a2V5aw==", "Sec-WebSocket-Version": "13" } });
      req.on("response", (res) => resolve(res.statusCode));
      req.on("upgrade", () => resolve(101));
      req.end();
    });
    assert.equal(status, 401);
  } finally {
    g.server.shut();
    community.server.shut();
  }
});

test("HTTP goes to the community with the header and the proof signed for the community's address", async () => {
  const calls = [];
  const server = gate({
    community: COMMUNITY, key: agent, authTag: AUTH_TAG, assertion: async () => "assertion-h",
    fetchImpl: async (url, init) => { calls.push({ url: String(url), init }); return new Response('{"ok":true}', { status: 200, headers: { "content-type": "application/json" } }); },
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const port = server.address().port;
    const body = '{"kinds":[9]}';
    const proofForGate = agent.sign(27235, [["u", `http://127.0.0.1:${port}/query`], ["method", "POST"], ["payload", sha(body)]]);
    const res = await fetch(`http://127.0.0.1:${port}/query`, { method: "POST", body, headers: { authorization: nostrAuth(proofForGate), "content-type": "application/json" } });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(calls[0].url, "https://acme.communities.example/query");
    assert.equal(calls[0].init.headers["nostr-federated-identity"], "Bearer assertion-h");
    assert.equal(calls[0].init.body.toString(), body);
    const sent = decodeAuth(calls[0].init.headers.authorization);
    assert.ok(verifyEvent(sent));
    assert.deepEqual(sent.tags, [["u", "https://acme.communities.example/query"], ["method", "POST"], ["payload", sha(body)]]);
  } finally {
    server.close();
  }
});

test("an out-of-community request is rejected before obtaining an assertion or forwarding", async () => {
  const calls = [];
  const server = gate({
    community: COMMUNITY, key: agent, authTag: AUTH_TAG,
    assertion: async () => { calls.push("assertion"); return "fixture"; },
    fetchImpl: async () => { calls.push("fetch"); return new Response(); },
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const status = await new Promise((resolve, reject) => {
      http.get({ host: "127.0.0.1", port: server.address().port, path: "https://other.example/status" }, (res) => {
        res.resume();
        resolve(res.statusCode);
      }).on("error", reject);
    });
    assert.equal(status, 400);
    assert.deepEqual(calls, []);
  } finally {
    server.close();
  }
});

// ------------------------------------------------------------- enrolling
const SESSION = "owner-session-" + "q".repeat(30);
const GRANTED = { access_token: "grant-new", issued_token_type: "urn:nostr:params:oauth:token-type:nip-fi-agent-grant", token_type: "N_A",
  expires_in: 691200, nostr_owner_pubkey: owner.pubkey, nip_fi_issuer: "https://issuer.example" };
/** The sign-in server's agent-grant route: records each request, answers `reply`. */
function grantServer(reply = () => ({ status: 200, body: GRANTED })) {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, init });
    const { status, body } = reply();
    return { status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) };
  };
  return { seen, fetchImpl };
}

test("enroll sends the six NIP-FA fields with an agent-signed proof and no Authorization header", async () => {
  const server = grantServer();
  const grant = await enroll({ key: agent, authTag: AUTH_TAG, session: SESSION, issuer: ISSUER + "/", fetchImpl: server.fetchImpl, now: () => 1000 });
  assert.deepEqual(grant, { grant: "grant-new", issuer: ISSUER, expiresAt: 1000 + 691200 });
  const [{ url, init }] = server.seen;
  assert.equal(url, ISSUER + "/v1/nip-fi/agent-grant");
  assert.equal(init.redirect, "manual");
  assert.deepEqual(Object.keys(init.headers).sort(), ["content-type", "nostr-authorization"], "the session never goes in a header");
  const form = new URLSearchParams(init.body);
  assert.deepEqual([...form.keys()], ["grant_type", "subject_token", "subject_token_type", "requested_token_type", "agent_pubkey", "owner_attestation"]);
  assert.equal(form.get("subject_token"), SESSION);
  assert.equal(form.get("agent_pubkey"), agent.pubkey);
  assert.deepEqual(JSON.parse(form.get("owner_attestation")), AUTH_TAG);
  const event = decodeAuth(init.headers["nostr-authorization"]);
  assert.ok(verifyEvent(event));
  assert.equal(event.pubkey, agent.pubkey);
  assert.deepEqual(event.tags, [["u", url], ["method", "POST"], ["payload", sha(init.body)]]);
});

test("enroll refuses a grant for another owner, of another type, or empty, and its errors never carry the session", async () => {
  const cases = [
    [{ status: 200, body: { ...GRANTED, nostr_owner_pubkey: other.pubkey } }, /another owner/],
    [{ status: 200, body: { ...GRANTED, issued_token_type: "urn:other" } }, /another kind of token/],
    [{ status: 200, body: { ...GRANTED, token_type: "Bearer" } }, /another kind of token/],
    [{ status: 200, body: { ...GRANTED, access_token: "" } }, /has no grant/],
    [{ status: 200, body: { ...GRANTED, nip_fi_issuer: "" } }, /has no grant/],
    [{ status: 400, body: { error: "invalid_grant" } }, /400 invalid_grant/],
    [{ status: 302, body: "" }, /302 http_302/],
  ];
  for (const [answer, message] of cases) {
    const server = grantServer(() => answer);
    const error = await enroll({ key: agent, authTag: AUTH_TAG, session: SESSION, issuer: ISSUER, fetchImpl: server.fetchImpl }).then(() => null, (e) => e);
    assert.ok(error, JSON.stringify(answer));
    assert.match(error.message, message);
    assert.doesNotMatch(error.message + (error.code ?? ""), new RegExp(SESSION));
  }
  const server = grantServer();
  for (const session of ["", "two words", "x".repeat(4097), null]) {
    await assert.rejects(enroll({ key: agent, authTag: AUTH_TAG, session, issuer: ISSUER, fetchImpl: server.fetchImpl }), /not valid/);
  }
  await assert.rejects(enroll({ key: agent, authTag: null, session: SESSION, issuer: ISSUER, fetchImpl: server.fetchImpl }), /no owner attestation/);
  assert.equal(server.seen.length, 0, "nothing is sent for a bad session or a missing attestation");
});

test("saveGrant writes fi-grant.json for the agent's user only, in the shape assertions() reads", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fi-enroll-"));
  try {
    saveGrant(dir, { grant: "g-1", issuer: ISSUER, expiresAt: 42 });
    const file = path.join(dir, "fi-grant.json");
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { grant: "g-1", issuer: ISSUER, expiresAt: 42 });
    assert.deepEqual(fs.readdirSync(dir), ["fi-grant.json"], "no temporary file left");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
