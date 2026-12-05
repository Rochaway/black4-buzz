// The Builderlab sign-in an agent needs in a community that requires one
// (plugins/black4: builderlabLogin, builderlabSessions, enrollAgent,
// signinRenewer, signinNeed): a fake loopback process, fake HTTPS and a fake
// machine. No browser, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn as spawnChild, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { BUILDERLAB, LOOPBACK_READY, NEEDS_SIGNIN_TEXT, builderlabLogin, builderlabSessions, connectSignin, enrollAgent, hardwareProvider, loopbackFor, signinRenewer, signinNeed, MACHINES } from "../plugins/black4/plugin.js";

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
    ["boxed", { machine, owner: OWNER, signin: { required: true, expiresAt: t + 86400, renews: true } }],
  ];
  assert.deepEqual(await renew(rows), ["due", "none"], "not one its machine renews itself");
  assert.deepEqual(asked.map((entry) => [entry.request.pubkey, entry.request.op, entry.request.session, entry.request.sessionExpiresAt, entry.approve]),
    [["due", "signin.grant", "sess-1", 9e12, false], ["none", "signin.grant", "sess-1", 9e12, false]]);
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

test("the loopback listener is nc on a Mac and PowerShell, which says when it listens, on Windows", () => {
  assert.deepEqual(loopbackFor("MacIntel"), { id: "loopback", ready: null });
  assert.deepEqual(loopbackFor("macOS"), { id: "loopback", ready: null });
  assert.deepEqual(loopbackFor("Linux x86_64"), { id: "loopback", ready: null });
  assert.deepEqual(loopbackFor("Win32"), { id: "loopback-windows", ready: LOOPBACK_READY });
  assert.deepEqual(loopbackFor("Windows"), { id: "loopback-windows", ready: LOOPBACK_READY });
  assert.deepEqual(loopbackFor(undefined), { id: "loopback", ready: null });
  const manifest = JSON.parse(readFileSync(new URL("../plugins/black4/manifest.json", import.meta.url), "utf8"));
  const ids = manifest.host.processes.map((process) => process.id);
  assert.deepEqual(ids, ["loopback", "loopback-windows"]);
  for (const process of manifest.host.processes) {
    // Buzz's limits on a declared process (crates/plugin-manager valid_program).
    assert.match(process.program, /^[A-Za-z0-9._-]{1,80}$/);
    assert.ok(process.args.length <= 16);
    for (const arg of process.args) assert.ok(Buffer.byteLength(arg) <= 1024 && !arg.includes("\0"));
  }
});

test("a listener that says when it listens is waited for; one that exits first gives way to another port", async () => {
  const spawns = [];
  let live = null;
  const spawn = async (args, { onStdout }) => {
    let exit;
    const proc = { args, onStdout, written: [], exited: new Promise((resolve) => { exit = resolve; }) };
    proc.end = async (data) => { proc.written.push(data); exit(0); };
    proc.kill = async () => { exit(null); };
    spawns.push(proc);
    // The first port is taken: it exits, slowly, having said nothing. The
    // second says it listens after a while, past nc's settle time.
    if (spawns.length === 1) setTimeout(() => exit(3), 30);
    else { live = proc; setTimeout(() => onStdout(LOOPBACK_READY + "\n"), 30); }
    return proc;
  };
  const open = (url) => {
    const nonce = new URL(url).searchParams.get("return_to").split("/callback/")[1];
    setTimeout(() => { live.onStdout("GET /callback/" + nonce + "?code=the-code HTTP/1.1\r\n"); live.onStdout("Host: 127.0.0.1\r\n\r\n"); }, 1);
  };
  const bl = builderlab();
  const ports = [50011, 50012];
  const session = await builderlabLogin({ ...quick, settleMs: 5, readyMs: 2000, ready: LOOPBACK_READY, spawn, request: bl.request, open, pickPort: () => ports.shift() });
  assert.equal(session.token, "sess-1");
  assert.deepEqual(spawns.map((proc) => proc.args), [["50011"], ["50012"]]);
  assert.match(spawns[1].written[0], /Signed in to Builderlab/);
  // One that never says it listens is given up on, port after port.
  const silent = [];
  const mute = async (args) => { const proc = { args, exited: new Promise(() => {}), kill: () => { proc.killed = true; } }; silent.push(proc); return proc; };
  await assert.rejects(builderlabLogin({ ...quick, readyMs: 20, ready: LOOPBACK_READY, spawn: mute, request: bl.request, open: () => {} }), /Could not open a local address/);
  assert.equal(silent.length, 3);
  assert.ok(silent.every((proc) => proc.killed), "each silent one is stopped");
  // Output that is not its "listening" line does not count as listening.
  const noisy = async (args, { onStdout }) => { const proc = { args, exited: new Promise(() => {}), kill: () => {} }; setTimeout(() => onStdout("Windows PowerShell banner\n"), 1); return proc; };
  await assert.rejects(builderlabLogin({ ...quick, readyMs: 30, ready: LOOPBACK_READY, spawn: noisy, request: bl.request, open: () => {} }), /Could not open a local address/);
});

// The manifest's own Windows listener, run for real where PowerShell is:
// Windows (CI's check-windows), or pwsh elsewhere (BLACK4_PWSH, or on PATH).
function powershell() {
  if (process.platform === "win32") return "powershell";
  const candidate = process.env.BLACK4_PWSH || "pwsh";
  return spawnSync(candidate, ["-NoProfile", "-Command", "exit 0"]).status === 0 ? candidate : null;
}

test("the Windows listener takes one request, prints it, and answers it with what it is given", { skip: !powershell() && "no PowerShell here" }, async () => {
  const manifest = JSON.parse(readFileSync(new URL("../plugins/black4/manifest.json", import.meta.url), "utf8"));
  const declared = manifest.host.processes.find((process) => process.id === "loopback-windows");
  const program = process.platform === "win32" ? declared.program : powershell();
  // Buzz's ctx.host.spawn, as far as the plugin sees it: declared args, then the caller's.
  const spawn = async (args, { onStdout }) => {
    const child = spawnChild(program, [...declared.args, ...args], { stdio: ["pipe", "pipe", "pipe"] });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => onStdout(chunk));
    const exited = new Promise((resolve) => child.on("exit", (code) => resolve(code)));
    return { exited, kill: () => child.kill(), end: (data) => new Promise((resolve) => child.stdin.end(data, resolve)) };
  };
  // A port someone else holds: the listener exits without saying it listens.
  const holder = net.createServer().listen(0, "127.0.0.1");
  await new Promise((resolve) => holder.once("listening", resolve));
  const taken = holder.address().port;
  const free = await new Promise((resolve) => { const probe = net.createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); }); });
  const ports = [taken, free];
  let page = null;
  const open = (url) => {
    const back = new URL(new URL(url).searchParams.get("return_to"));
    back.searchParams.set("code", "the-code");
    http.get(back, (res) => { let body = ""; res.setEncoding("utf8"); res.on("data", (c) => { body += c; }); res.on("end", () => { page = { status: res.statusCode, body }; }); });
  };
  const bl = builderlab();
  try {
    const session = await builderlabLogin({ spawn, ready: LOOPBACK_READY, request: bl.request, open, pickPort: () => ports.shift(), waitMs: 60_000,
      later: (fn, ms) => setTimeout(fn, ms).unref() });
    assert.equal(session.token, "sess-1");
    assert.deepEqual(ports, [], "the taken port was skipped");
    assert.equal(JSON.parse(bl.calls[0].body).code, "the-code");
    for (let i = 0; i < 100 && !page; i++) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(page?.status, 200);
    assert.match(page.body, /Signed in to Builderlab/);
  } finally {
    holder.close();
  }
});

test("creating an agent in a sign-in community connects it instead of failing", async () => {
  const PUB = "c".repeat(64);
  const AUTH = ["auth", "a".repeat(64), "", "b".repeat(128)];
  const asked = [];
  let activateReply = { ok: true, pid: null, needsSignin: true, profilePublished: true };
  const ask = async (machine, request) => { asked.push(request.op); return request.op === "activate" ? activateReply : { ok: true }; };
  const connects = [];
  let connect = async (input) => { connects.push(input); return { ok: true, expiresAt: 2e9, pid: 42 }; };
  const make = () => hardwareProvider(ask, () => "r", undefined, MACHINES, { connect: (input) => connect(input) });
  await make().activate({ pubkey: PUB, name: "Dekra Marketing", community: "wss://x.example.org", auth: AUTH, config: {} });
  assert.deepEqual(connects.map((c) => [c.machine.id, c.pubkey]), [[MACHINES[0].id, PUB]], "connected on its machine, for that agent");

  connect = async () => { throw new Error("Builderlab did not sign you in."); };
  await assert.rejects(make().activate({ pubkey: PUB, name: "D", community: "wss://x.example.org", auth: AUTH, config: {} }),
    (error) => error.message.includes("Builderlab did not sign you in.") && error.message.includes(NEEDS_SIGNIN_TEXT), "says how to finish");

  connect = async () => ({ ok: true, expiresAt: 2e9, pid: null, startError: "Claude Code is not signed in for x on this machine." });
  await assert.rejects(make().activate({ pubkey: PUB, name: "D", community: "wss://x.example.org", auth: AUTH, config: {} }), /Claude Code is not signed in/);

  await assert.rejects(hardwareProvider(ask, () => "r", undefined, MACHINES).activate({ pubkey: PUB, name: "D", community: "wss://x.example.org", auth: AUTH, config: {} }),
    (error) => error.message === NEEDS_SIGNIN_TEXT, "without a way to connect, it says what to do");

  connects.length = 0;
  connect = async (input) => { connects.push(input); return { ok: true }; };
  activateReply = { ok: true, pid: 7, profilePublished: true };
  await make().activate({ pubkey: PUB, name: "D", community: "wss://x.example.org", auth: AUTH, config: {} });
  assert.equal(connects.length, 0, "an agent that started needs nothing more");
});

test("connectSignin uses the kept session, falls back to the browser when it is refused, and keeps the new one", async () => {
  const ME = "a".repeat(64);
  const sent = [];
  let refuse = false;
  const ask = async (machine, request) => {
    sent.push(request.session);
    if (refuse && request.session === "old") return { ok: false, error: "Builderlab refused (400) [session_expired]" };
    return { ok: true, expiresAt: 2e9 };
  };
  let held = { token: "old", expiresAt: 9e12, owner: ME };
  const sessions = { get: (owner) => (held && owner === held.owner ? held : null), set: (value) => { held = value; }, clear: () => { held = null; } };
  const logins = [];
  const login = async () => { logins.push(1); return { token: "new", expiresAt: 9e12 }; };
  await connectSignin({ ask, machine: MACHINES[0], pubkey: "p", me: ME, sessions, login });
  assert.deepEqual([sent, logins.length], [["old"], 0], "no browser while a kept session works");
  refuse = true; sent.length = 0;
  await connectSignin({ ask, machine: MACHINES[0], pubkey: "p", me: ME, sessions, login });
  assert.deepEqual([sent, logins.length, held.token, held.owner], [["old", "new"], 1, "new", ME]);
  held = null;
  await assert.rejects(connectSignin({ ask, machine: MACHINES[0], pubkey: "p", me: ME, sessions }), /cannot open a Builderlab sign-in/);
});
