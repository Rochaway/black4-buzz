// Command Center's collectors: a fake Buzz (two retained communities, one that
// lost its connection, one never opened), this computer's own agents, a scripted
// Black 4 and two hosts, one of which never answers. Fictional names only.
import assert from "node:assert/strict";
import test from "node:test";
import { fleetCollector, fleetCommunityName, fleetHostAgent, fleetSessionState, FLEET_FAST_MS, FLEET_SLOW_MS } from "../plugins/staff/plugin.js";

const key = (c) => c.repeat(64);
const VIEWER = key("1"), OTHER = key("2"), SCOUT = key("a"), COURIER = key("b"), CLERK = key("c"), HUMAN = key("d");
const A = "wss://alpha.communities.example.org", B = "wss://bravo.communities.example.org", C = "wss://charlie.communities.example.org", D = "wss://delta.communities.example.org";
const START = Date.parse("2026-12-05T09:00:00Z");
const tick = () => new Promise((resolve) => setImmediate(resolve));
const settle = async (n = 12) => { for (let i = 0; i < n; i += 1) await tick(); };

/** A hand-turned clock with its own timers, so the throttles are checked, not waited for. */
function clock() {
  let at = START;
  const timers = new Map();
  let serial = 0;
  return {
    now: () => at,
    setTimer: (fn, ms) => { const id = ++serial; timers.set(id, { fn, due: at + ms }); return id; },
    clearTimer: (id) => timers.delete(id),
    setRepeat: (fn, ms) => { const id = ++serial; timers.set(id, { fn, due: at + ms, every: ms }); return id; },
    clearRepeat: (id) => timers.delete(id),
    pending: () => timers.size,
    async advance(ms) {
      const until = at + ms;
      for (;;) {
        const next = [...timers.entries()].filter(([, t]) => t.due <= until).sort((x, y) => x[1].due - y[1].due)[0];
        if (!next) break;
        const [id, timer] = next;
        at = Math.max(at, timer.due);
        if (timer.every) timer.due = at + timer.every; else timers.delete(id);
        timer.fn();
        await settle();
      }
      at = until;
      await settle();
    },
  };
}

/** One retained Buzz session with a counted presence follow and an agent-activity lease. */
function session({ agents = [], humans = [], typing = [], channels = [], presence = {}, local = [], statuses = {} } = {}) {
  const profiles = new Map();
  for (const [pubkey, name, ownerPubkey] of agents) profiles.set(pubkey, { name, isAgent: true, ownerPubkey });
  for (const [pubkey, name] of humans) profiles.set(pubkey, { name });
  const follows = new Map();
  let leases = 0;
  const self = {
    follows, leases: () => leases,
    profiles: { snapshot: () => profiles, owner: (pubkey) => profiles.get(pubkey)?.ownerPubkey, subscribe: () => () => {} },
    channels: { list: () => ({ status: "ready", channels }), subscribeList: () => () => {}, ensureList: () => {} },
    typing: { snapshot: () => typing, subscribe: () => () => {} },
    statuses: { snapshot: () => new Map(Object.entries(statuses).map(([k, text]) => [k, { text }])), subscribe: () => () => {} },
    presence: { status: (pubkey) => presence[pubkey] ?? "unknown", subscribe: (pubkey) => { follows.set(pubkey, (follows.get(pubkey) ?? 0) + 1); return () => follows.set(pubkey, follows.get(pubkey) - 1); } },
    agentActivity: { snapshot: () => ({ status: "listening", turns: [], local, typing: [] }), subscribe: () => () => {}, activate: () => { leases += 1; return () => { leases -= 1; }; } },
  };
  return self;
}

function fixture({ callScript, hostScript } = {}) {
  const ago = (minutes) => new Date(START - minutes * 60000).toISOString();
  const alpha = session({
    agents: [[SCOUT, "Scout", VIEWER], [COURIER, "Courier", OTHER]], humans: [[VIEWER, "Joey"], [HUMAN, "Pat"], [OTHER, "Owner at Bravo"]],
    channels: [{ id: "ch-a1", name: "general", members: [SCOUT, COURIER, HUMAN], lastActivityAt: (START - 60000) / 1000 }, { id: "ch-a2", name: "ops", members: [SCOUT] }],
    typing: [{ channelId: "ch-a1", threadRootId: "th-1", pubkey: SCOUT }, { channelId: "ch-a1", pubkey: HUMAN }],
    presence: { [SCOUT]: "online", [COURIER]: "offline", [HUMAN]: "online" },
    local: [{ agent: SCOUT, channelId: "ch-a1", threadRootId: "th-1", state: "working", startedAt: START - 30000, lastAction: { occurredAt: START - 5000 }, step: { tool: "Read", target: "report.md" } }],
    statuses: { [COURIER]: "Out until Monday" },
  });
  const bravo = session({ agents: [[SCOUT, "Scout", VIEWER]], humans: [[VIEWER, "Joey"]], presence: { [SCOUT]: "online" } });
  const retained = {
    [A]: { status: "ready", session: alpha, viewer: VIEWER, origin: A },
    [B]: { status: "ready", session: bravo, viewer: VIEWER, origin: B },
    [C]: { status: "error", error: "connection lost", session: session(), viewer: VIEWER, origin: C },
  };
  const readerListeners = new Set();
  const reader = {
    snapshot: () => ({ status: "ready", viewer: VIEWER, selected: A, memberships: [
      { id: A, name: "Alpha Supply" }, { id: B, name: "Bravo Goods" }, { id: C, name: "Charlie Farms" }, { id: D, name: "Delta Works" }] }),
    subscribe: (fn) => { readerListeners.add(fn); return () => readerListeners.delete(fn); },
    retained: ({ viewer, communityOrigin }) => (viewer === VIEWER ? retained[communityOrigin] : undefined),
  };
  const running = [
    { key: `${SCOUT}@${A}`, pubkey: SCOUT, name: "Scout", type: "buzz.claude-code/claude", owner: VIEWER, relay: A, place: "here", config: { model: "claude-opus-5-5" } },
    { key: `${SCOUT}@${B}`, pubkey: SCOUT, name: "Scout", type: "buzz.claude-code/claude", owner: VIEWER, relay: B, place: "here", config: { model: "claude-opus-5-5" } },
    { key: `${COURIER}@${A}`, pubkey: COURIER, name: "Courier", type: "block.builderlab/builderlab", owner: VIEWER, relay: A, place: "hosted", config: {} },
  ];
  const agents = { snapshot: () => ({ status: "ready", agents: running.slice(0, 1), running, interrupted: [], teams: [] }), joinable: () => [running[0]], subscribe: () => () => {} };
  const ctx = { reflect: { get: (name) => (name === "communityReader" ? reader : undefined) }, agents };
  const calls = [];
  const tool = (data) => ({ structuredContent: { data }, content: [{ type: "text", text: JSON.stringify({ data }) }] });
  const call = callScript ?? (async (name, args) => {
    calls.push({ name, args });
    if (name === "list_agent_owner_keys") return tool({ links: [
      { linkId: "link-1", ownerKey: VIEWER, email: "joey@black4.ai", lastUsedAt: ago(1), revokedAt: null, agents: [{ agentKey: SCOUT, agentLabel: "Scout", lastUsedAt: ago(2), blocked: false }] },
      { linkId: "link-2", ownerKey: OTHER, email: "owner@example.test", revokedAt: null, agents: [{ agentKey: COURIER, lastUsedAt: ago(90), blocked: false }] },
      { linkId: "link-3", ownerKey: key("9"), email: "gone@black4.ai", revokedAt: ago(5), agents: [{ agentKey: key("e"), lastUsedAt: ago(5) }] },
    ] });
    if (name === "list_businesses") return tool({ businesses: [
      { businessId: "business-alpha", name: "Alpha Supply", status: "active", buzzCommunity: { communityId: `relay:${A}/` } },
      { businessId: "business-retired", name: "Old", status: "retired", buzzCommunity: { communityId: `relay:${B}/` } },
    ] });
    throw new Error(`unexpected tool ${name}`);
  });
  const hosts = [
    { id: "m1", label: "Machine One", kind: "hardware", communityHost: "alpha.communities.example.org" },
    { id: "cloud-b", label: "Cloud B", kind: "cloud", communityHost: "bravo.communities.example.org" },
  ];
  const asked = [];
  const askMachine = hostScript ?? (async (host, request) => {
    asked.push({ host: host.id, op: request.op });
    if (host.id === "cloud-b") throw new Error("connection refused");
    return { ok: true, agents: [{ pubkey: CLERK, name: "Clerk", harness: "claude", model: "claude-sonnet-5-5", running: false, heartbeat: 30, respondTo: "staff", owner: VIEWER }] };
  });
  return { ctx, call, calls, hosts, askMachine, asked, alpha, bravo, retained, readerListeners };
}

const by = (fleet, name) => fleet.agents.find((a) => a.name === name);
const short = (id) => id?.split("//")[1]?.split(".")[0];

test("communities read as live, offline or not open, and Buzz says what it could not see", async () => {
  const time = clock();
  const f = fixture();
  const fleet = fleetCollector(f.ctx, { ...f, viewerKey: () => VIEWER, ...time });
  assert.equal(fleet.snapshot(), null, "nothing before the first subscriber");
  const seen = [];
  const off = fleet.subscribe((snapshot) => seen.push(snapshot));
  const first = fleet.snapshot();
  assert.deepEqual(first.communities.map((c) => [short(c.id), c.session]), [["alpha", "live"], ["bravo", "live"], ["charlie", "offline"], ["delta", "not-open"]]);
  assert.equal(first.communities[0].selected, true);
  assert.equal(first.sources.buzz.state, "partial");
  assert.match(first.sources.buzz.note, /1 community isn't open on this computer/);
  assert.match(first.sources.buzz.note, /Charlie Farms isn't connected/);
  assert.equal(first.sources.platform.state, "partial", "Black 4 has not answered yet");
  off(); fleet.dispose();
});

test("agent members come with owner, presence, typing and this computer's own turn; humans are left out", async () => {
  const time = clock();
  const f = fixture();
  const fleet = fleetCollector(f.ctx, { ...f, viewerKey: () => VIEWER, ...time });
  const off = fleet.subscribe(() => {});
  const snapshot = fleet.snapshot();
  const scout = by(snapshot, "Scout");
  assert.ok(scout && !by(snapshot, "Pat") && !by(snapshot, "Joey"));
  assert.deepEqual(scout.deployments.map((d) => [short(d.communityId), d.member, d.state]), [["alpha", true, "working"], ["bravo", true, "idle"]]);
  assert.equal(scout.owner.name, "Joey");
  assert.equal(scout.working[0].summary, "Read report.md", "the harness step this computer saw");
  assert.equal(scout.working[0].threadId, "th-1");
  assert.equal(scout.harness, "claude");
  assert.equal(scout.model, "claude-opus-5-5");
  assert.equal(scout.runs, "this-mac");
  assert.equal(scout.can.edit.scope, "all-communities");
  assert.deepEqual(scout.can.deploy.destinations.map((d) => [short(d.communityId), d.membership]), [["charlie", "unknown"], ["delta", "unknown"]],
    "not where it already is; a community this computer can't read members of is unknown, never offered as eligible");
  const courier = by(snapshot, "Courier");
  assert.equal(courier.owner.name, "Owner at Bravo");
  assert.equal(courier.runs, "hosted");
  assert.equal(courier.deployments[0].state, "unknown", "offline presence and no turn is not a sign of life");
  // Presence follows agents only, and the lease on each shown session's agent activity is held while mounted.
  assert.deepEqual([...f.alpha.follows.keys()].sort(), [SCOUT, COURIER].sort());
  assert.equal(f.alpha.follows.get(SCOUT), 1);
  assert.equal(f.alpha.leases(), 1);
  assert.equal(f.bravo.leases(), 1);
  off();
  assert.equal(f.alpha.follows.get(SCOUT), 0, "unsubscribing releases presence");
  assert.equal(f.alpha.leases(), 0, "and the activity lease");
  fleet.dispose();
});

test("Black 4 and the hosts arrive on their own clock; a host that fails is one honest note, not a crash", async () => {
  const time = clock();
  const f = fixture();
  const fleet = fleetCollector(f.ctx, { ...f, viewerKey: () => VIEWER, ...time });
  const off = fleet.subscribe(() => {});
  await time.advance(0);
  const snapshot = fleet.snapshot();
  assert.deepEqual(f.calls.map((c) => c.name).sort(), ["list_agent_owner_keys", "list_businesses"], "one of each per refresh, not one per community");
  assert.deepEqual(f.calls.find((c) => c.name === "list_agent_owner_keys").args, { everyone: true });
  assert.equal(snapshot.sources.platform.state, "live");
  assert.equal(snapshot.communities[0].business?.id, "business-alpha");
  assert.equal(snapshot.communities[1].business, undefined, "a retired business names no community");
  const scout = by(snapshot, "Scout");
  assert.equal(scout.owner.email, "joey@black4.ai");
  assert.equal(scout.owner.staff, true);
  assert.equal(scout.black4.linkId, "link-1");
  assert.equal(by(snapshot, "Courier").owner.staff, false);
  assert.ok(!snapshot.agents.some((a) => a.pubkey === key("e")), "a revoked link's agents are not listed");
  assert.deepEqual(f.asked.map((a) => a.host).sort(), ["cloud-b", "m1"]);
  assert.equal(snapshot.sources.hosts.state, "partial");
  assert.equal(snapshot.sources.hosts.note, "Cloud B didn't answer");
  const clerk = by(snapshot, "Clerk");
  assert.equal(clerk.runs, "machine");
  assert.equal(clerk.deployments[0].state, "stopped");
  assert.equal(clerk.deployments[0].lastSeen, null, "heartbeat minutes are not a last turn");
  assert.equal(short(clerk.deployments[0].communityId), "alpha", "placed by the host's community");
  assert.ok(snapshot.attention.some((i) => i.hostId === "cloud-b" && /didn't answer|isn't answering/.test(i.title)));
  off(); fleet.dispose();
});

test("Buzz is read at most every five seconds while mounted, hosts and Black 4 every thirty, nothing when unmounted", async () => {
  const time = clock();
  const f = fixture();
  let builds = 0;
  const fleet = fleetCollector(f.ctx, { ...f, viewerKey: () => VIEWER, ...time });
  const off = fleet.subscribe(() => { builds += 1; });
  await time.advance(0);
  const after = builds;
  for (const fn of f.readerListeners) fn();
  for (const fn of f.readerListeners) fn();
  assert.equal(builds, after, "a burst of changes waits for the throttle");
  assert.equal(fleet.due(), START + FLEET_FAST_MS);
  await time.advance(FLEET_FAST_MS);
  assert.equal(builds, after + 1, "then reads once");
  const remoteCalls = f.calls.length;
  await time.advance(FLEET_SLOW_MS);
  assert.equal(f.calls.length, remoteCalls + 2, "Black 4 is asked again after thirty seconds");
  assert.ok(f.asked.length >= 4);
  off();
  const quiet = { builds, calls: f.calls.length, asked: f.asked.length };
  await time.advance(FLEET_SLOW_MS * 2);
  for (const fn of f.readerListeners) fn();
  await fleet.refresh();
  assert.deepEqual({ builds, calls: f.calls.length, asked: f.asked.length }, quiet, "unmounted, nothing is read");
  assert.equal(time.pending(), 0, "no timers left behind");
  fleet.dispose();
});

test("a signed-out Black 4 and a failing host list are reported in sources, never thrown", async () => {
  const time = clock();
  const offline = Object.assign(new Error("Black 4 is reconnecting. Try again once connected."), { code: "offline" });
  const f = fixture({ callScript: async () => { throw offline; }, hostScript: async () => { throw new Error("no door"); } });
  const fleet = fleetCollector(f.ctx, { ...f, viewerKey: () => VIEWER, ...time });
  const off = fleet.subscribe(() => {});
  await time.advance(0);
  const snapshot = fleet.snapshot();
  assert.equal(snapshot.sources.platform.state, "signed-out");
  assert.equal(snapshot.sources.hosts.state, "error");
  assert.match(snapshot.sources.hosts.note, /Machine One, Cloud B didn't answer/);
  assert.equal(snapshot.attention.filter((i) => i.hostId).length, 2);
  assert.ok(by(snapshot, "Scout"), "Buzz still shows its agents");
  off(); fleet.dispose();
});

test("a missing communityReader or agents service is an error in sources, not a crash", async () => {
  const time = clock();
  const fleet = fleetCollector({}, { ...time });
  const off = fleet.subscribe(() => {});
  await time.advance(0);
  const snapshot = fleet.snapshot();
  assert.equal(snapshot.sources.buzz.state, "error");
  assert.equal(snapshot.sources.hosts.state, "live");
  assert.match(snapshot.sources.hosts.note, /No agent machines/);
  assert.equal(snapshot.sources.platform.state, "signed-out");
  assert.deepEqual(snapshot.agents, []);
  off(); fleet.dispose();
});

test("session states and host rows map the way Buzz and agentctl spell them", () => {
  assert.equal(fleetSessionState(undefined), "not-open");
  assert.equal(fleetSessionState({ status: "ready" }), "live");
  assert.equal(fleetSessionState({ status: "ready", cached: true }), "cached");
  assert.equal(fleetSessionState({ status: "connecting", cached: true }), "cached");
  assert.equal(fleetSessionState({ status: "error" }), "offline");
  assert.equal(fleetSessionState({ status: "disconnected" }), "offline");
  const row = fleetHostAgent({ pubkey: CLERK.toUpperCase(), name: "Clerk", harness: "codex", model: "", running: true, heartbeat: 15, keepsStopping: true, signin: { required: true, renews: false } });
  assert.deepEqual(row, { pubkey: CLERK, name: "Clerk", running: true, harness: "codex", model: undefined, error: "Keeps stopping" });
  assert.equal(fleetHostAgent({ pubkey: CLERK, lastTurnAt: "2026-12-05T08:00:00Z", heartbeat: 15 }).lastTurnAt, "2026-12-05T08:00:00.000Z");
  assert.deepEqual(fleetHostAgent({ pubkey: CLERK, community: "https://alpha.communities.example.org" }).relays, ["https://alpha.communities.example.org"]);
  const withDef = fleetHostAgent({
    pubkey: CLERK, name: "Clerk", running: true, community: "wss://alpha.communities.example.org",
    definition: { id: "def-analyst", revision: 3, appliedRevision: 2, profilePending: true },
  });
  assert.deepEqual(withDef.definition, { id: "def-analyst", revision: 3, appliedRevision: 2, profilePending: true });
  assert.deepEqual(withDef.relays, ["wss://alpha.communities.example.org"]);
});

test("a community reads by its name, never its address: Buzz's name, then the one business, then the address's first word", () => {
  const id = "wss://bravo-goods.communities.example.org";
  assert.equal(fleetCommunityName({ id, name: "bravo-goods.communities.example.org" }), "Bravo Goods", "Buzz's default name is the address");
  assert.equal(fleetCommunityName({ id, name: "bravo-goods.communities.example.org" }, { id: "b1", name: "Bravo & Co" }), "Bravo & Co");
  assert.equal(fleetCommunityName({ id, name: "bravo-goods.communities.example.org", publishedName: "Bravo HQ" }, { id: "b1", name: "Bravo & Co" }), "Bravo HQ");
  assert.equal(fleetCommunityName({ id, localName: "My Bravo", publishedName: "Bravo HQ" }), "My Bravo", "the person's own rename wins");
  assert.equal(fleetCommunityName({ id, name: "Bravo Goods Team" }), "Bravo Goods Team", "a real name from Buzz is kept");
});

test("a host Black 4 won't ask until the person approves is waiting, not down, and Approve in browser asks once with approval", async () => {
  const time = clock();
  let approved = false;
  const asks = [];
  const f = fixture({ hostScript: async (host, request, options = {}) => {
    asks.push({ host: host.id, approve: options.approve === true });
    if (options.approve) approved = true;
    if (!approved) throw Object.assign(new Error("Black 4 hardware needs your approval in your browser."), { code: "approval" });
    return { ok: true, agents: [{ pubkey: CLERK, name: "Clerk", harness: "claude", running: true, owner: VIEWER }] };
  } });
  const fleet = fleetCollector(f.ctx, { ...f, viewerKey: () => VIEWER, ...time });
  const off = fleet.subscribe(() => {});
  await time.advance(0);
  let snapshot = fleet.snapshot();
  assert.ok(!snapshot.attention.some((i) => /isn't answering|didn't answer/.test(i.title)), "no host is called down before approval");
  const wait = snapshot.attention.find((i) => i.approval);
  assert.equal(wait.title, "2 hosts need your approval");
  assert.match(wait.evidence[0].text, /Approve your Black 4 sign-in in your browser/);
  assert.match(snapshot.sources.hosts.note, /wait for your approval/);
  assert.equal(await fleet.approve(), true);
  assert.equal(asks.filter((a) => a.approve).length, 1, "one approval covers every host");
  snapshot = fleet.snapshot();
  assert.ok(!snapshot.attention.some((i) => i.approval), "after approval nothing waits");
  assert.equal(await fleet.approve(), false, "nothing left to approve");
  off(); fleet.dispose();
});

test("refresh discovers new cloud hosts and shows directory errors alongside existing host reports", async () => {
  const time = clock();
  const f = fixture();
  let online = true;
  const fleet = fleetCollector(f.ctx, { ...f, viewerKey: () => VIEWER, ...time,
    hosts: () => f.hosts,
    async refreshHosts() {
      if (online && !f.hosts.some((host) => host.id === "new-cloud")) {
        f.hosts.push({ id: "new-cloud", kind: "cloud", label: "New Cloud" });
      }
      return online;
    },
  });
  const off = fleet.subscribe(() => {});
  await time.advance(0);
  assert.ok(fleet.snapshot().subscriptions.hosts.some((host) => host.id === "new-cloud" && host.live));
  online = false;
  await fleet.refresh({ remote: true });
  assert.equal(fleet.snapshot().subscriptions.directoryUnavailable, true);
  assert.ok(fleet.snapshot().subscriptions.rows.some((row) => row.locationId === "new-cloud"));
  off(); fleet.dispose();
});
