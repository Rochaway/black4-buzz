// One agent, many communities: copies made from one definition read as one Command Center row, and "Also join new
// communities" adds the agent only to communities joined after it was switched on, when the person opens them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFleet, fleetView, fleetMergeCopies, fleetEverywhere, fleetAutoAdd, fleetDeployHost, fleetHostAgent, fleetJoins } from "../plugins/staff/plugin.js";

const A = "wss://alpha.communities.example.org", B = "wss://bravo.communities.example.org", C = "wss://charlie.communities.example.org";
const ORIGINAL = "c".repeat(64), COPY = "d".repeat(64), OTHER = "e".repeat(64);
const DEF = `def-${ORIGINAL.slice(0, 12)}`;
const NOW = Date.parse("2026-12-07T12:00:00Z");

function input({ copyHealthy = true, sessions = {} } = {}) {
  const at = new Date(NOW - 10_000).toISOString();
  return {
    now: NOW,
    communities: [A, B, C].map((id, i) => ({ id, name: ["Alpha", "Bravo", "Charlie"][i], session: sessions[id] ?? "live" })),
    members: [], device: [], links: [], seats: [],
    hosts: [
      { id: "mac", label: "Shop Mac", kind: "hardware", healthy: true, checkedAt: at, agents: [
        { pubkey: ORIGINAL, name: "Enricher", harness: "claude", running: true, lastTurnAt: at, relays: [A], definition: { id: DEF, revision: 2, appliedRevision: 2 } },
        { pubkey: OTHER, name: "Prospector", harness: "claude", running: true, lastTurnAt: at, relays: [A] },
      ] },
      { id: "vm", label: "Bravo VM", kind: "cloud", healthy: copyHealthy, checkedAt: at, ...(copyHealthy ? {} : { error: "timed out" }), agents: copyHealthy ? [
        { pubkey: COPY, name: "Enricher", harness: "claude", running: true, lastTurnAt: at, relays: [B], definition: { id: DEF, revision: 2, appliedRevision: 2 } },
      ] : [] },
    ],
    sources: {},
  };
}

test("copies of one definition are one row: every community under it, each served by its own copy", () => {
  const view = fleetView(buildFleet(input()));
  const enrichers = view.agents.filter((a) => a.name === "Enricher");
  assert.equal(enrichers.length, 1, "one row for the agent, not one per copy");
  const row = enrichers[0];
  assert.equal(row.pubkey, ORIGINAL, "the original leads, so edits and Add go through it");
  assert.deepEqual(row.copies.map((c) => c.pubkey), [ORIGINAL, COPY]);
  assert.deepEqual(row.deployments.map((d) => [d.communityId, d.agentPubkey]).sort(), [[A, ORIGINAL], [B, COPY]]);
  assert.deepEqual(row.communities.map((c) => c.id).sort(), [A, B]);
  assert.deepEqual(row.can.deploy.destinations.map((d) => d.communityId), [C], "only the community no copy serves is offered");
  assert.ok(view.agents.some((a) => a.name === "Prospector" && !a.copies), "an agent with no copies is left alone");
});

test("the row is as unhealthy as its worst copy, and an issue on a copy points at the row", () => {
  const view = fleetView(buildFleet(input({ copyHealthy: true })));
  const copyDown = view.agents.find((a) => a.name === "Enricher");
  assert.equal(copyDown.health, "ok");
  const rows = fleetMergeCopies([
    { pubkey: ORIGINAL, name: "Enricher", health: "ok", state: "idle", definition: { id: DEF }, deployments: [{ communityId: A, health: "ok", state: "idle" }], can: {} },
    { pubkey: COPY, name: "Enricher", health: "down", state: "error", definition: { id: DEF }, deployments: [{ communityId: B, health: "down", state: "error" }], can: {}, reasons: ["Bravo: can't start"] },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].health, "down");
  assert.deepEqual(rows[0].reasons, ["Bravo: can't start"]);
  assert.equal(rows[0].deployments[0].communityId, B, "the copy that needs a look comes first");

  const fleet = buildFleet(input());
  fleet.attention.push({ severity: "down", agentPubkey: COPY, communityId: B, title: "Enricher in Bravo: can't start", evidence: [], actions: [] });
  const issue = fleetView(fleet).attention.find((i) => i.communityId === B);
  assert.equal(issue.agentPubkey, ORIGINAL, "See agent opens the one row");
});

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

function autoAdd(snapshot, { selected, everywhere }) {
  const deployed = [];
  const reported = [];
  return fleetAutoAdd({}, {
    everywhere,
    selected: () => selected,
    deploy: async (agent, communityId) => { deployed.push([agent.pubkey, communityId]); return { definitionId: DEF, communityId }; },
    report: (agent, communityId, error) => reported.push([communityId, String(error?.message ?? error)]),
  }, snapshot).then(() => ({ deployed, reported }));
}

test("switching it on never adds the agent to a community the person was already in", async () => {
  const storage = memoryStorage();
  const everywhere = fleetEverywhere("viewer", () => storage);
  everywhere.set(DEF, true, [A, B, C]);
  const { deployed } = await autoAdd(buildFleet(input()), { selected: C, everywhere });
  assert.deepEqual(deployed, [], "Charlie was there before the switch: it waits for Add");
});

test("opening a community joined after the switch adds the agent once, through its original", async () => {
  const storage = memoryStorage();
  const everywhere = fleetEverywhere("viewer", () => storage);
  everywhere.set(DEF, true, [A, B]);
  const snapshot = buildFleet(input());
  const first = await autoAdd(snapshot, { selected: C, everywhere });
  assert.deepEqual(first.deployed, [[ORIGINAL, C]]);
  const again = await autoAdd(snapshot, { selected: C, everywhere });
  assert.deepEqual(again.deployed, [], "a community is tried once, even before the new copy shows up");
  assert.ok(fleetEverywhere("viewer", () => storage).get(DEF).known.includes(C), "kept across Buzz restarts");
});

test("nothing is added while a host is silent, the community isn't live, or a copy already serves it", async () => {
  const storage = memoryStorage();
  const everywhere = fleetEverywhere("viewer", () => storage);
  everywhere.set(DEF, true, [A]);
  // The Bravo VM is silent: its copy in Bravo can't be seen, so Bravo would look empty.
  assert.deepEqual((await autoAdd(buildFleet(input({ copyHealthy: false })), { selected: B, everywhere })).deployed, []);
  assert.deepEqual((await autoAdd(buildFleet(input({ sessions: { [C]: "cached" } })), { selected: C, everywhere })).deployed, []);
  assert.deepEqual((await autoAdd(buildFleet(input()), { selected: B, everywhere })).deployed, [], "Bravo has its copy");
  assert.ok(everywhere.get(DEF).known.includes(B), "a served community is marked handled");
  assert.ok(!everywhere.get(DEF).known.includes(C), "Charlie, never live yet, is still to come");
});

test("a failed add is reported once and left to the Add button", async () => {
  const storage = memoryStorage();
  const everywhere = fleetEverywhere("viewer", () => storage);
  everywhere.set(DEF, true, [A, B]);
  const reported = [];
  const attempt = () => fleetAutoAdd({}, {
    everywhere, selected: () => C,
    deploy: async () => { throw new Error("Shop Mac couldn't make the copy"); },
    report: (agent, communityId, error) => reported.push([communityId, error.message]),
  }, buildFleet(input()));
  await attempt();
  await attempt();
  assert.deepEqual(reported, [[C, "Shop Mac couldn't make the copy"]]);
});

test("switching it off forgets the agent", () => {
  const storage = memoryStorage();
  const everywhere = fleetEverywhere("viewer", () => storage);
  everywhere.set(DEF, true, [A]);
  everywhere.set(DEF, false);
  assert.equal(everywhere.get(DEF), null);
  assert.deepEqual(everywhere.all(), []);
});

async function addTo(communityId, { respondTo, access, business = "biz-charlie" } = {}) {
  const fleetInput = input();
  const original = fleetInput.hosts[0].agents[0];
  Object.assign(original, fleetHostAgent({ pubkey: ORIGINAL, name: "Enricher", running: true, relays: [A], definition: { id: DEF, revision: 2 },
    ...(respondTo ? { respondTo } : {}), ...(access ? { access } : {}), ...(respondTo === "business" ? { audience: { businessId: "biz-alpha" } } : {}) }));
  fleetInput.communities.find((c) => c.id === C).business = { id: business, name: "Charlie Farms" };
  const agent = buildFleet(fleetInput).agents.find((a) => a.pubkey === ORIGINAL);
  const created = [];
  let selected = A;
  const ctx = {
    reflect: { get: (name) => name === "communityReader" ? { snapshot: () => ({ selected, viewer: "1".repeat(64) }) }
      : name === "navigation" ? { open: async (target) => { selected = target.scope.communityOrigin; return { status: "opened" }; } } : null },
    agents: { types: () => [{ key: "ai.black4/hardware" }], create: async (args) => { created.push(args); return { pubkey: COPY }; } },
  };
  const askMachine = async (host, req) => req.op === "instructions.get" ? { ok: true, instructions: "Enrich leads." } : { ok: true };
  await fleetDeployHost(ctx, { hosts: [{ id: "mac", label: "Shop Mac", kind: "hardware" }], askMachine, viewerKey: () => "1".repeat(64), joins: fleetJoins() }, agent, communityId);
  return created[0].config;
}

test("a staff agent added to a customer's community stays a staff agent there", async () => {
  const config = await addTo(C, { respondTo: "staff", access: "full" });
  assert.equal(config.respondTo, "staff");
  assert.equal(config.businessId, undefined, "a full-access agent never answers a business");
});

test("a customer-facing agent answers the business of the community it is added to", async () => {
  const config = await addTo(C, { respondTo: "business", access: "platform" });
  assert.equal(config.respondTo, "business");
  assert.equal(config.businessId, "biz-charlie");
});
