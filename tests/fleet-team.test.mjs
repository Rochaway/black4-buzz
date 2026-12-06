// Black 4 staff vs a customer's agents (Joey, 2026-12-05): one rule, the same label on every screen,
// and a label nobody can claim by typing a staff key into their agent's profile.
import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { buildFleet, fleetTeam, fleetTeamLabel, fleetTeamHeading, fleetTeamCounts, fleetView, fleetScreens } from "../plugins/staff/plugin.js";
import { fleetAgentOwner, fleetSchnorrVerify, fleetTeamSession, fleetTeamDirectory, fleetTeamMarks } from "../plugins/black4/plugin.js";
import { fleetReviewInput } from "../src/fleet/fixtures.js";

const NOBLE = new URL("../bridge/black4-agent-mcp/node_modules/@noble/curves/secp256k1.js", import.meta.url);
if (!existsSync(NOBLE)) throw new Error("Run  npm ci --prefix bridge/black4-agent-mcp  (signing test attestations needs @noble/curves)");
const { schnorr } = await import(NOBLE.href);
const hex = (bytes) => Buffer.from(bytes).toString("hex");
const keypair = () => { const secret = randomBytes(32); return { secret, pubkey: hex(schnorr.getPublicKey(secret)) }; };
/** A kind-0 profile carrying a NIP-OA auth tag signed by `owner` for `agent`. */
function attested(agent, owner, { conditions = "kind=0", created_at = 1_800_000_000, signer = owner } = {}) {
  const digest = createHash("sha256").update(`nostr:agent-auth:${agent.pubkey}:${conditions}`).digest();
  return { kind: 0, pubkey: agent.pubkey, created_at, content: "{}", tags: [["auth", owner.pubkey, conditions, hex(schnorr.sign(digest, signer.secret))]] };
}

test("where it runs decides first: a customer's cloud host, a Black 4 machine, this Black 4 computer", () => {
  const names = (id) => ({ "biz-north": "Northwind" })[id];
  const cloud = fleetTeam({ host: { kind: "cloud", businessId: "biz-north" }, owner: { staff: true }, businessName: names });
  assert.equal(fleetTeamLabel(cloud), "Northwind agent", "built by staff for a customer, on its cloud host: the customer's");
  assert.equal(fleetTeamHeading(cloud), "Northwind agents");
  const commerce = fleetTeam({ host: { kind: "hardware" }, businessId: "biz-north", businessName: names });
  assert.equal(fleetTeamLabel(commerce), "Black 4 staff", "the Commerce Mac is Black 4's, whoever it answers");
  assert.equal(fleetTeamLabel(fleetTeam({ place: "this-mac" })), "Team unconfirmed", "this Mac says where the viewer sits, not whose machine it is");
  assert.equal(fleetTeamLabel(fleetTeam({ place: "this-mac", owner: { staff: true } })), fleetTeamLabel(fleetTeam({ place: "someone-else", owner: { staff: true } })),
    "a local agent reads exactly as it does from any other computer");
  assert.equal(fleetTeamLabel(fleetTeam({ host: { kind: "cloud" } })), "Customer agent", "an unnamed business still never reads as staff");
});

test("PMK's viewer cases: a customer laptop and a cloud agent with no business read the same wherever they're seen", () => {
  const names = (id) => ({ "biz-alpha": "Alpha", "biz-bravo": "Bravo" })[id];
  const laptop = { businessId: "biz-alpha", owner: { staff: true }, businessName: names };
  assert.equal(fleetTeamLabel(fleetTeam({ ...laptop, place: "this-mac" })), "Alpha agent", "seen on the laptop itself");
  assert.equal(fleetTeamLabel(fleetTeam({ ...laptop, place: "someone-else" })), "Alpha agent", "seen from another computer");
  const cloud = { host: { kind: "cloud" }, businessName: names };
  assert.equal(fleetTeamLabel(fleetTeam({ ...cloud, communityBusiness: { id: "biz-alpha", name: "Alpha" } })), "Customer agent");
  assert.equal(fleetTeamLabel(fleetTeam({ ...cloud, communityBusiness: { id: "biz-bravo", name: "Bravo" } })), "Customer agent", "a community switch never renames the team");
});

test("on someone else's computer the person decides: assigned business, then the owner Black 4 knows, else unconfirmed", () => {
  const names = (id) => ({ "biz-bravo": "Bravo Goods" })[id];
  assert.equal(fleetTeamLabel(fleetTeam({ place: "someone-else", businessId: "biz-bravo", owner: { staff: true }, businessName: names })), "Bravo Goods agent",
    "a staff login on a customer laptop: the assigned business wins over the staff owner");
  assert.equal(fleetTeamLabel(fleetTeam({ place: "someone-else", owner: { staff: false, businessId: "biz-bravo" }, businessName: names })), "Bravo Goods agent");
  assert.equal(fleetTeamLabel(fleetTeam({ place: "someone-else", owner: { staff: true } })), "Black 4 staff");
  const unsure = fleetTeam({ owner: { staff: true }, hostsComplete: false });
  assert.equal(fleetTeamLabel(unsure), "Team unconfirmed", "a staff owner proves nothing while a customer host that could run it didn't answer");
  assert.match(unsure.why, /didn't answer/);
  assert.equal(fleetTeamHeading(fleetTeam({})), "Team unconfirmed");
});

test("NIP-OA owners are checked by signature: a forged, borrowed or out-of-bounds attestation names nobody", async () => {
  const owner = keypair(), agent = keypair(), other = keypair(), imposter = keypair();
  assert.equal(await fleetAgentOwner(attested(agent, owner)), owner.pubkey);
  assert.equal(await fleetAgentOwner(attested(agent, owner, { signer: imposter })), null, "a staff key typed in, signed by someone else");
  assert.equal(await fleetAgentOwner({ ...attested(other, owner), pubkey: agent.pubkey }), null, "another agent's attestation copied over");
  assert.equal(await fleetAgentOwner(attested(agent, owner, { conditions: "created_at<1700000000" })), null, "expired before this profile");
  assert.equal(await fleetAgentOwner(attested(agent, owner, { conditions: "" })), owner.pubkey, "no conditions holds always");
  assert.equal(await fleetAgentOwner({ kind: 0, pubkey: agent.pubkey, created_at: 1, tags: [] }), null);
  const two = attested(agent, owner);
  two.tags.push(two.tags[0]);
  assert.equal(await fleetAgentOwner(two), null, "two auth tags: neither counts");
  // The verifier agrees with @noble/curves on random messages, valid and not.
  for (let i = 0; i < 5; i += 1) {
    const msg = randomBytes(32);
    const sig = hex(schnorr.sign(msg, owner.secret));
    assert.equal(await fleetSchnorrVerify(sig, msg, owner.pubkey), true);
    assert.equal(await fleetSchnorrVerify(sig, randomBytes(32), owner.pubkey), false);
  }
});

test("Command Center: hosts and Black 4's checked links decide; a profile that claims a staff owner doesn't", () => {
  const input = fleetReviewInput();
  const A = input.communities[0].id;
  const at = new Date(input.now - 60_000).toISOString();
  const [CLOUD, MACHINE, SPOOF, LINKED, CHECKED] = ["c1", "c2", "c3", "c4", "c5"].map((c) => c.repeat(32));
  const staffKey = "9".repeat(64);
  input.members.push(
    { communityId: A, pubkey: SPOOF, name: "Claims Staff", bot: true, owner: { pubkey: staffKey }, presence: "online" },
    { communityId: A, pubkey: LINKED, name: "Linked Staff", bot: true, owner: { pubkey: staffKey }, presence: "online" },
    { communityId: A, pubkey: CHECKED, name: "Customer Laptop", bot: true, presence: "online" },
  );
  input.hosts = [
    { id: "north", label: "Northwind Cloud", kind: "cloud", businessId: "biz-north", healthy: true, checkedAt: at, agents: [{ pubkey: CLOUD, name: "North Ops", running: true, relays: [A] }] },
    { id: "commerce", label: "Commerce Mac", kind: "hardware", healthy: true, checkedAt: at, agents: [{ pubkey: MACHINE, name: "Data God", running: true, relays: [A], businessId: "biz-north" }] },
  ];
  input.links = [{ ownerEmail: "staff@example.org", ownerKey: staffKey, linkId: "l1", staff: true, agents: [{ agentKey: LINKED, lastUsedAt: at }] }];
  input.businessNames = new Map([["biz-north", "Northwind"], ["biz-bravo", "Bravo Goods"]]);
  input.owners = new Map([[CHECKED, { staff: false, businessId: "biz-bravo" }]]);
  const fleet = buildFleet(input);
  const label = (name) => fleetTeamLabel(fleet.agents.find((a) => a.name === name).team);
  assert.equal(label("North Ops"), "Northwind agent");
  assert.equal(label("Data God"), "Black 4 staff", "a staff specialist on the Commerce Mac that serves a customer is still staff");
  assert.equal(label("Claims Staff"), "Team unconfirmed", "the profile's owner field is a claim, not evidence");
  assert.equal(label("Linked Staff"), "Black 4 staff", "Black 4 checked this key's owner when it linked");
  assert.equal(label("Customer Laptop"), "Bravo Goods agent", "an owner verified by signature, known to Black 4 as a customer");

  input.hosts[0].healthy = false;
  assert.equal(fleetTeamLabel(buildFleet(input).agents.find((a) => a.name === "Linked Staff").team), "Team unconfirmed",
    "with a customer host not answering, a staff owner alone doesn't place the agent");
});

test("Command Center groups by team by default, the customer's agents first, with the team beside every name", () => {
  const input = fleetReviewInput();
  const A = input.communities[0].id;
  const at = new Date(input.now - 60_000).toISOString();
  input.hosts = [{ id: "north", label: "Northwind Cloud", kind: "cloud", businessId: "biz-north", healthy: true, checkedAt: at, agents: [{ pubkey: "c1".repeat(32), name: "North Ops", running: true, relays: [A] }] }];
  input.businessNames = new Map([["biz-north", "Northwind"]]);
  const fleet = buildFleet(input);
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh() {} };
  const react = { createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children } }), Fragment: "frag",
    useState: (init) => [typeof init === "function" ? init() : init, () => {}], useEffect() {}, useLayoutEffect() {}, useId: () => "id", useMemo: (fn) => fn(), useRef: (v) => ({ current: v }), useCallback: (fn) => fn, Component: class {} };
  const page = fleetScreens(react, store, { memory: { view: "agents" } }).CommandCenterPage({});
  const find = (node, test) => {
    if (node == null || typeof node !== "object") return null;
    if (Array.isArray(node)) { for (const c of node) { const f = find(c, test); if (f) return f; } return null; }
    if (test(node)) return node;
    if (typeof node.type === "function") return find(node.type(node.props ?? {}), test);
    return find(node.props?.children ?? [], test);
  };
  const table = find(page, (n) => n.props?.label === "Fleet agents");
  assert.ok(table.props.groups, "grouped without anyone choosing it");
  assert.equal(table.props.groups[0].label, "Northwind agents", "the customer's agents lead");
  assert.ok(table.props.groups.some((g) => g.label === "Black 4 staff" || g.label === "Team unconfirmed"));
  const text = (node) => { const out = []; const walk = (n) => { if (n == null || n === false) return; if (typeof n === "string" || typeof n === "number") return out.push(String(n)); if (Array.isArray(n)) return n.forEach(walk); if (typeof n.type === "function") return walk(n.type(n.props ?? {})); walk(n.props?.children); }; walk(node); return out.join(" "); };
  const north = fleetView(fleet).agents.find((a) => a.name === "North Ops");
  assert.match(text(table.props.columns.find((c) => c.key === "name").render({ agent: north })), /Northwind agent/);
  assert.equal(fleetTeamCounts([north.team, north.team, { kind: "staff" }]), "2 Northwind agents · 1 Black 4 staff");
});

/** A directory over fakes: one customer cloud host, Black 4's audience, and profiles on the relay. */
function directory({ audience, hostAgents = [], hostFails = false, profiles = [], business = null }) {
  const calls = [];
  const reads = [];
  const relay = { readRemote: async (filters) => { reads.push(filters); return profiles; } };
  const dir = fleetTeamDirectory({
    call: async (name, args) => {
      calls.push([name, args]);
      if (name === "get_buzz_audience") return { keys: args.businessId ? [...audience, ...(business?.people ?? [])] : audience };
      if (name === "list_businesses") return { businesses: business ? [{ businessId: business.id, name: business.name, buzzCommunity: { communityId: "wss://north.example.org" } }] : [] };
      throw new Error("unexpected");
    },
    hosts: () => [{ id: "north", label: "Northwind Cloud", kind: "cloud", businessId: "biz-north" }],
    askMachine: async () => { if (hostFails) throw new Error("connection refused"); return { ok: true, agents: hostAgents }; },
    community: () => "wss://north.example.org",
    session: () => relay,
    later: (fn) => { queueMicrotask(fn); return 1; },
  });
  return { dir, calls, reads };
}
const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setImmediate(r)); };
/** Waits (real time, up to 10 s) for `ready()`: signature checks are BigInt work a slow CI runner takes a while over. */
async function until(ready, what) {
  const stop = Date.now() + 10_000;
  while (!ready()) {
    if (Date.now() > stop) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

test("customer side: any signed-in person gets the same answer from hosts, Black 4's audience and checked owners", async () => {
  const staff = keypair(), customer = keypair(), spoofed = keypair();
  const [cloudAgent, staffAgent, customerAgent, liar] = [keypair(), keypair(), keypair(), keypair()];
  const { dir, calls } = directory({
    audience: [{ pubkey: staff.pubkey, kind: "staff" }],
    business: { id: "biz-north", name: "Northwind", people: [{ pubkey: customer.pubkey, kind: "customer", businessId: "biz-north" }] },
    hostAgents: [{ pubkey: cloudAgent.pubkey, respondTo: "business", audience: { businessId: "biz-north" } }],
    profiles: [attested(staffAgent, staff), attested(customerAgent, customer), attested(liar, staff, { signer: spoofed })],
  });
  assert.equal(dir.teamOf(cloudAgent.pubkey), null, "nothing read yet: no label rather than a wrong one");
  await until(() => dir.teamOf(cloudAgent.pubkey), "Black 4 and the hosts to answer");
  assert.equal(fleetTeamLabel(dir.teamOf(cloudAgent.pubkey)), "Northwind agent");
  assert.equal(dir.teamOf(staffAgent.pubkey), null, "its profile is being read");
  dir.teamOf(customerAgent.pubkey); dir.teamOf(liar.pubkey);
  await until(() => [staffAgent, customerAgent, liar].every((a) => dir.teamOf(a.pubkey)), "the three profiles to be checked");
  assert.equal(fleetTeamLabel(dir.teamOf(staffAgent.pubkey)), "Black 4 staff");
  assert.equal(fleetTeamLabel(dir.teamOf(customerAgent.pubkey)), "Northwind agent");
  assert.equal(fleetTeamLabel(dir.teamOf(liar.pubkey)), "Team unconfirmed", "a staff key in an auth tag someone else signed");
  assert.equal(dir.teamOf(customer.pubkey, { agent: false }), null, "people get no agent label");
  assert.ok(calls.some(([name, args]) => name === "get_buzz_audience" && args.businessId === "biz-north"),
    "staff name the community's business, so its people's agents are known too");
});

test("customer side: a host that didn't answer leaves a staff-owned agent unconfirmed; signed out labels nothing", async () => {
  const staff = keypair(), agent = keypair();
  const { dir } = directory({ audience: [{ pubkey: staff.pubkey, kind: "staff" }], hostFails: true, profiles: [attested(agent, staff)] });
  await settle();
  dir.teamOf(agent.pubkey);
  await until(() => dir.teamOf(agent.pubkey), "the profile to be checked");
  assert.equal(fleetTeamLabel(dir.teamOf(agent.pubkey)), "Team unconfirmed");

  const out = fleetTeamDirectory({ call: async () => { throw Object.assign(new Error("signed out"), { code: "offline" }); }, later: (fn) => queueMicrotask(fn) });
  out.teamOf(agent.pubkey);
  await settle();
  assert.equal(out.teamOf(agent.pubkey), null);
});

test("team marks follow the current sign-in even if a previous read finishes later", async () => {
  const key = "ab".repeat(32);
  const make = (label, list) => fleetTeamDirectory({
    call: async (name) => name === "list_businesses" ? { businesses: [{ businessId: "example", name: label }] } : { keys: [] },
    hosts: () => [{ kind: "cloud", businessId: "example" }],
    askMachine: list,
  });
  const view = fleetTeamSession();
  const first = make("Northwind", async () => ({ agents: [{ pubkey: key }] }));
  view.use(first);
  await first.refresh();
  assert.equal(view.teamOf(key).business.name, "Northwind");
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  const second = make("Contoso", () => pending);
  view.use(second);
  assert.equal(view.teamOf(key), null);
  const read = second.refresh();
  view.use(null);
  assert.equal(view.teamOf(key), null);
  const third = make("Fabrikam", async () => ({ agents: [{ pubkey: key }] }));
  view.use(third);
  await third.refresh();
  let notifications = 0;
  view.subscribe(() => { notifications++; });
  finish({ agents: [{ pubkey: key }] });
  await read;
  assert.equal(notifications, 0);
  assert.equal(view.teamOf(key).business.name, "Fabrikam");
  view.use(null);
  assert.equal(notifications, 1);
  assert.equal(view.teamOf(key), null);
});

test("Buzz's own screens: the mention picker's identity mark and the byline marker show the team, people get none", async () => {
  const staff = keypair(), agent = keypair();
  const { dir } = directory({ audience: [{ pubkey: staff.pubkey, kind: "staff" }], profiles: [attested(agent, staff)] });
  const registered = {};
  const react = { createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children } }), Fragment: "frag",
    useState: (init) => [typeof init === "function" ? init() : init, () => {}], useEffect() {}, useLayoutEffect() {}, useId: () => "id", useMemo: (fn) => fn(), useRef: (v) => ({ current: v }), useCallback: (fn) => fn, Component: class {} };
  fleetTeamMarks({ react, conversation: { registerIdentityMark: (m) => { registered.mark = m; }, registerMessageAction: (a) => { registered.action = a; } } }, dir);
  assert.equal(registered.mark.id, "black4-team");
  const profiles = { snapshot: () => new Map([[agent.pubkey, { isAgent: true, ownerPubkey: staff.pubkey }], [staff.pubkey, { name: "Joey" }]]) };
  const session = { profiles, readRemote: async () => [attested(agent, staff)] };
  dir.teamOf(agent.pubkey);
  await until(() => dir.teamOf(agent.pubkey), "the profile to be checked");
  const text = (node) => JSON.stringify(node ?? null);
  const drawn = (C, props) => { const out = C(props); return out && typeof out.type === "function" ? out.type(out.props) : out; };
  assert.match(text(drawn(registered.mark.component, { pubkey: agent.pubkey, profiles })), /Black 4 staff/);
  assert.equal(registered.mark.component({ pubkey: staff.pubkey, profiles }), null, "a person: nothing drawn");
  const message = { authorId: agent.pubkey };
  assert.equal(registered.action.matches(message, session), true);
  assert.equal(registered.action.matches({ authorId: staff.pubkey }, session), false);
  assert.match(text(drawn(registered.action.marker, { message, session })), /Black 4 staff/);
});

test("an agent created after the host list was read gets no label until the hosts are asked again, never its creator's team", async () => {
  const staff = keypair(), fresh = keypair(), local = keypair();
  let listed = [];
  let lists = 0;
  const t0 = Date.now();
  const relay = { readRemote: async (filters) => filters[0].authors.map((key) => key === fresh.pubkey
    ? attested(fresh, staff, { created_at: Math.floor(t0 / 1000) + 30 }) // made on the cloud host after the list was read
    : attested(local, staff, { created_at: Math.floor(t0 / 1000) - 3600 })) };
  const dir = fleetTeamDirectory({
    call: async (name) => name === "get_buzz_audience" ? { keys: [{ pubkey: staff.pubkey, kind: "staff" }] }
      : { businesses: [{ businessId: "biz-north", name: "Northwind" }] },
    hosts: () => [{ id: "north", kind: "cloud", businessId: "biz-north" }],
    askMachine: async () => { lists += 1; return { ok: true, agents: listed.map((pubkey) => ({ pubkey })) }; },
    session: () => relay,
    later: (fn) => { queueMicrotask(fn); return 1; },
  });
  await dir.refresh();
  assert.equal(lists, 1);
  listed = [fresh.pubkey]; // the host now runs it; the cached list doesn't know yet
  const seen = [];
  dir.subscribe(() => { const team = dir.teamOf(fresh.pubkey); if (team) seen.push(fleetTeamLabel(team)); });
  dir.teamOf(fresh.pubkey);
  await until(() => dir.teamOf(fresh.pubkey), "the host list to be read again");
  assert.equal(fleetTeamLabel(dir.teamOf(fresh.pubkey)), "Northwind agent");
  assert.deepEqual([...new Set(seen)], ["Northwind agent"], "never labelled with its creator's team on the way");
  assert.equal(lists, 2, "one more read of the hosts, on its account");

  // An agent that isn't on any host and whose profile is old is labelled by its owner, with no extra read.
  dir.teamOf(local.pubkey);
  await until(() => dir.teamOf(local.pubkey), "its profile to be checked");
  assert.equal(fleetTeamLabel(dir.teamOf(local.pubkey)), "Black 4 staff");
  assert.equal(lists, 2);
});
