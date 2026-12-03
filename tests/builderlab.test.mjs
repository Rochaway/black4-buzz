// The Builderlab sign-in an agent needs in a community that requires one
// (plugins/black4: builderlabLogin, builderlabSessions, enrollAgent,
// signinRenewer, signinNeed): a fake loopback process, fake HTTPS and a fake
// machine. No browser, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { BUILDERLAB, builderlabLogin, builderlabSessions, enrollAgent, signinRenewer, signinNeed, MACHINES } from "../plugins/black4/plugin.js";

const ENDS = "2027-01-02T00:00:00Z";
const b64url = (buffer) => Buffer.from(buffer).toString("base64url");

/** A loopback listener per spawn: `busy` ports exit at once; the browser's
 * request comes as `requestFor(nonce)` once the sign-in link is opened. */
function loopback({ busy = 0, requestFor = (nonce) => `GET /callback/${nonce}?code=the-code HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n` } = {}) {
  const spawns = [];
  let live = null;
  const spawn = async (args, { onStdout }) => {
    let exit;
    const proc = { args, onStdout, written: [], killed: false, exited: new Promise((resolve) => { exit = resolve; }) };
    proc.end = async (data) => { proc.written.push(data); exit(0); };
    proc.kill = async () => { proc.killed = true; exit(null); };
    spawns.push(proc);
    if (spawns.length <= busy) exit(1); else live = proc;
    return proc;
  };
  const open = (url) => {
    const link = new URL(url);
    const nonce = link.searchParams.get("return_to").split("/callback/")[1];
    setTimeout(() => live.onStdout(requestFor(nonce)), 1);
  };
  return { spawn, open, spawns, opened: () => spawns };
}

/** Builderlab's login exchange and session check. */
function builderlab({ exchange = 200, sessionEnds = ENDS } = {}) {
  const calls = [];
  const request = async (input) => {
    calls.push(input);
    if (input.url === `${BUILDERLAB}/v1/login/exchange`) {
      return exchange === 200 ? { status: 200, body: JSON.stringify({ session_token: "sess-1", expires_at: ENDS }) } : { status: exchange, body: "{}" };
    }
    if (input.url === `${BUILDERLAB}/v1/session`) return { status: 200, body: JSON.stringify({ expires_at: sessionEnds }) };
    return { status: 404, body: "" };
  };
  return { request, calls };
}

const quick = { settleMs: 5, waitMs: 2000, later: (fn, ms) => setTimeout(fn, Math.min(ms, 50)) };

test("a sign-in takes the browser's one request on 127.0.0.1, then exchanges and checks the session", async () => {
  const lo = loopback({ busy: 1 });
  const bl = builderlab();
  let opened;
  const ports = [50001, 50002];
  const session = await builderlabLogin({ ...quick, spawn: lo.spawn, request: bl.request, pickPort: () => ports.shift(),
    open: (url) => { opened = new URL(url); lo.open(url); } });
  assert.deepEqual(session, { token: "sess-1", expiresAt: Date.parse(ENDS) / 1000 });
  assert.deepEqual(lo.spawns.map((proc) => proc.args), [["50001"], ["50002"]], "a taken port: another one");
  assert.equal(opened.origin + opened.pathname, `${BUILDERLAB}/v1/login/start`);
  assert.match(opened.searchParams.get("return_to"), /^http:\/\/127\.0\.0\.1:50002\/callback\/[A-Za-z0-9_-]{20,}$/);
  assert.equal(opened.searchParams.get("handoff_challenge_method"), "S256");
  const sent = JSON.parse(bl.calls[0].body);
  assert.deepEqual(Object.keys(sent).sort(), ["code", "handoff_secret"]);
  assert.equal(sent.code, "the-code");
  assert.equal(opened.searchParams.get("handoff_challenge"), b64url(createHash("sha256").update(sent.handoff_secret).digest()), "S256 of the secret");
  assert.equal(bl.calls[1].headers.authorization, "Bearer sess-1");
  assert.match(lo.spawns[1].written[0], /^HTTP\/1\.1 200 OK\r\n[\s\S]*Signed in to Builderlab/);
});

test("a request to another path, an error from Builderlab, or a session that does not match is refused", async () => {
  const stray = loopback({ requestFor: () => "GET /callback/someone-else?code=x HTTP/1.1\r\n\r\n" });
  const bl = builderlab();
  await assert.rejects(builderlabLogin({ ...quick, spawn: stray.spawn, request: bl.request, open: stray.open }), /wrong address/);
  assert.match(stray.spawns[0].written[0], /^HTTP\/1\.1 404/);
  assert.equal(bl.calls.length, 0, "nothing is exchanged");

  const denied = loopback({ requestFor: (nonce) => `GET /callback/${nonce}?error=access_denied HTTP/1.1\r\n\r\n` });
  await assert.rejects(builderlabLogin({ ...quick, spawn: denied.spawn, request: bl.request, open: denied.open }), /did not sign you in \(access_denied\)/);

  const other = loopback();
  const mismatch = builderlab({ sessionEnds: "2027-01-03T00:00:00Z" });
  await assert.rejects(builderlabLogin({ ...quick, spawn: other.spawn, request: mismatch.request, open: other.open }), /could not be confirmed/);

  const failing = loopback();
  await assert.rejects(builderlabLogin({ ...quick, spawn: failing.spawn, request: builderlab({ exchange: 400 }).request, open: failing.open }), /HTTP 400/);

  const never = loopback({ busy: 3 });
  await assert.rejects(builderlabLogin({ ...quick, spawn: never.spawn, request: bl.request, open: never.open }), /local address/);
  await assert.rejects(builderlabLogin({ ...quick, spawn: undefined, request: bl.request, open: () => {} }), /cannot open a Builderlab sign-in/);
});

test("signinNeed: nothing where sign-in is not required or the grant is good; connect or renew otherwise", () => {
  const t = 1_000_000;
  assert.equal(signinNeed(null, t), null);
  assert.equal(signinNeed({ required: false }, t), null);
  assert.equal(signinNeed({ required: null }, t), null, "unknown: nothing offered");
  assert.equal(signinNeed({ required: true, expiresAt: null }, t), "connect");
  assert.equal(signinNeed({ required: true, expiresAt: t - 1 }, t), "connect", "ended");
  assert.equal(signinNeed({ required: true, expiresAt: t + 2 * 86400 }, t), "renew");
  assert.equal(signinNeed({ required: true, expiresAt: t + 4 * 86400 }, t), null);
});

test("the stored session belongs to the Buzz identity that signed in, and ends when it ends", () => {
  const disk = new Map();
  const storage = () => ({ getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v), removeItem: (k) => disk.delete(k) });
  let clock = 1000;
  const sessions = builderlabSessions({ storage, now: () => clock });
  sessions.set({ token: "s", expiresAt: 5000, owner: "aa" });
  assert.equal(sessions.get("aa").token, "s");
  assert.equal(sessions.get("bb"), null, "another identity's session is not offered");
  assert.equal(builderlabSessions({ storage, now: () => clock }).get("aa").token, "s", "kept on this computer");
  clock = 4950;
  assert.equal(sessions.get("aa"), null, "a session about to end is not used");
  sessions.clear();
  assert.equal(disk.size, 0);
});

test("renewal: the owner's due agents only, with the stored session, never asking for approval, once an hour", async () => {
  const OWNER = "a".repeat(64);
  const asked = [];
  let answer = () => ({ ok: true, expiresAt: 2_000_000 });
  const ask = async (machine, request, options) => { asked.push({ machine: machine.id, request, approve: options.approve }); return answer(); };
  let held = { token: "sess-1", expiresAt: 9e12, owner: OWNER };
  const sessions = { get: (owner) => (held && owner === held.owner ? held : null), clear: () => { held = null; } };
  let clock = 1_000_000 * 1000;
  const renew = signinRenewer({ ask, sessions, viewerKey: () => OWNER, now: () => clock });
  const t = clock / 1000;
  const machine = MACHINES[0].id;
  const rows = [
    ["due", { machine, owner: OWNER, signin: { required: true, expiresAt: t + 86400 } }],
    ["none", { machine, owner: OWNER, signin: { required: true, expiresAt: null } }],
    ["later", { machine, owner: OWNER, signin: { required: true, expiresAt: t + 5 * 86400 } }],
    ["open", { machine, owner: OWNER, signin: { required: false, expiresAt: null } }],
    ["theirs", { machine, owner: "b".repeat(64), signin: { required: true, expiresAt: null } }],
  ];
  assert.deepEqual(await renew(rows), ["due", "none"]);
  assert.deepEqual(asked.map((entry) => [entry.request.pubkey, entry.request.op, entry.request.session, entry.approve]),
    [["due", "signin.grant", "sess-1", false], ["none", "signin.grant", "sess-1", false]]);
  asked.length = 0;
  clock += 30 * 60 * 1000;
  assert.deepEqual(await renew(rows), [], "not again within the hour");
  clock += 31 * 60 * 1000;
  answer = () => ({ ok: false, error: "Builderlab refused the agent grant (400 invalid_request) [invalid_request]" });
  assert.deepEqual(await renew(rows), []);
  assert.equal(held, null, "a session Builderlab refuses is forgotten");
  asked.length = 0;
  clock += 61 * 60 * 1000;
  assert.deepEqual(await renew(rows), [], "nothing without a session");
  assert.equal(asked.length, 0);
});

test("enrollAgent keeps the session when the machine fails for another reason", async () => {
  let cleared = 0;
  const sessions = { clear: () => { cleared++; } };
  const ask = async () => ({ ok: false, error: "The agent's sign-in gate did not start" });
  await assert.rejects(enrollAgent(ask, { machine: MACHINES[0], pubkey: "p", session: { token: "s" }, sessions }), /gate did not start/);
  assert.equal(cleared, 0);
});
