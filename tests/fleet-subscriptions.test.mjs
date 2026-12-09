import test from "node:test";
import assert from "node:assert/strict";
import { fleetDeviceReporting, fleetHostAgent, fleetLocalSubscription, fleetSeatGroups, fleetSharedSubscriptionRows, fleetSubscriptionUsage, fleetUnreportedUsage, fleetUsageGroups } from "../plugins/staff/plugin.js";

const pubkey = (char) => char.repeat(64);
const agent = (over = {}) => fleetHostAgent({
  pubkey: pubkey("a"), name: "Planner", running: true, harness: "codex",
  seat: { owner: "staff@example.org", slot: "codex" }, health: { turns: 3, lastHour: { rateLimited: 0 } }, ...over,
});
const host = (id, agents, over = {}) => ({ id, label: id, healthy: true, lastReadAt: "2026-12-01T10:00:00Z", agents, ...over });
const device = (rows = []) => ({ device: rows, state: "live" });

test("agent processes count once per host and matching sign-in owners on different machines stay separate", () => {
  const planner = agent({ communities: [{ community: "example.org", businessId: "one" }, { community: "other.example.org", businessId: "two" }] });
  const inventory = fleetSubscriptionUsage([host("Cloud One", [planner, planner]), host("Cloud Two", [planner])], device(),
    new Map([["one", "Garden Works"], ["two", "Woodland Store"]]));
  assert.equal(inventory.rows.length, 2);
  assert.equal(new Set(inventory.rows.map((row) => row.id)).size, 2);
  assert.deepEqual(inventory.rows[0].companies, ["Garden Works", "Woodland Store"]);
  assert.deepEqual(fleetUsageGroups(inventory.rows).map((g) => [g.location, g.rows.length, g.reporting, g.limited]), [
    ["Cloud One", 1, 1, 0], ["Cloud Two", 1, 1, 0],
  ]);
  assert.equal(fleetSeatGroups([{ pubkey: planner.pubkey, deployments: [
    { host: { id: "one" }, vitals: planner.vitals }, { host: { id: "two" }, vitals: planner.vitals },
  ] }]).length, 2);
});

test("last-known hosts retain inventory without contributing current runtime or usage", () => {
  const changed = agent({ health: { turns: 8, lastHour: { rateLimited: 2 } } });
  const inventory = fleetSubscriptionUsage([host("Offline cloud", [changed], { healthy: false }),
    host("Approval cloud", [], { healthy: null, needsApproval: true, lastReadAt: null }),
    host("Live cloud", [agent({ health: null })])], device(), new Map());
  assert.deepEqual(inventory.unavailableHosts.map((h) => [h.label, h.needsApproval]), [["Offline cloud", false], ["Approval cloud", true]]);
  const [cached, current] = inventory.rows;
  assert.equal(cached.observedAt, "2026-12-01T10:00:00Z");
  assert.equal(cached.live, false);
  assert.equal(cached.running, null);
  assert.equal(current.turns, null);
  for (const group of fleetUsageGroups(inventory.rows)) assert.equal(group.reporting, 0);
});

test("only known local subscription types attribute a billing mode and host API key rows stay separate", () => {
  assert.equal(fleetLocalSubscription("ai.black4.subscriptions/gemini"), "gemini");
  assert.equal(fleetLocalSubscription("black4.claude-subscription/claude"), "claude");
  for (const type of ["ai.black4/cloud-codex", "black4.claude-subscription/codex", "buzz.codex/codex", "ai.black4.subscriptions/claude/extra"]) {
    assert.equal(fleetLocalSubscription(type), null);
  }
  const inventory = fleetSubscriptionUsage([host("Cloud", [agent({ seat: { owner: "staff@example.org", slot: "codex-key" } }),
    agent({ pubkey: pubkey("b"), seat: { owner: null, slot: "codex" } })])], device([
    { pubkey: pubkey("c"), name: "Writer", place: "here", subscriptionProvider: "claude" },
    { pubkey: pubkey("d"), name: "Researcher", place: "elsewhere", subscriptionProvider: "gemini" },
    { pubkey: pubkey("e"), name: "Other", place: "here", harness: "codex" },
  ]), new Map());
  assert.deepEqual(inventory.rows.map((row) => [row.billing, row.live, row.location]), [
    ["key", true, "Cloud"], ["unknown", true, "Cloud"], ["subscription", true, "This device"], ["unknown", true, "This device"],
  ]);
  assert.equal(inventory.rows[2].owner, null);
});

test("known agents stay visible without reports and a matching report replaces the placeholder", () => {
  const roster = [
    { pubkey: pubkey("a"), name: "Cloud Planner", deployments: [{ communityId: "garden", member: true }] },
    { pubkey: pubkey("b"), name: "Laptop Editor", runs: "someone-else", deployments: [{ communityId: "garden", member: true }] },
    { pubkey: pubkey("c"), name: "Quiet Roster Agent", retired: {}, deployments: [{ communityId: "garden", member: true }] },
    { pubkey: pubkey("d"), name: "Old Linked Key", retired: {}, deployments: [] },
  ];
  const communities = [{ id: "garden", business: { name: "Garden Works" } }];
  const inventory = fleetSubscriptionUsage([host("Garden Cloud", [agent()])], device(), new Map());
  const placeholders = fleetUnreportedUsage(roster, inventory.rows, communities);
  assert.deepEqual(placeholders.map((row) => [row.name, row.location, row.provider, row.billing, row.turns, row.companies]), [
    ["Laptop Editor", "Other device", null, "unknown", null, ["Garden Works"]],
    ["Quiet Roster Agent", "Host unknown", null, "unknown", null, ["Garden Works"]],
  ]);
  const shared = fleetSharedSubscriptionRows([{ id: pubkey("f"), label: "Desk Mac", reportedAt: "2026-12-01T10:01:00Z",
    agents: [{ pubkey: pubkey("b"), name: "Laptop Editor", provider: "claude" }] }], null, Date.parse("2026-12-01T10:02:00Z"));
  assert.deepEqual(fleetUnreportedUsage(roster, [...inventory.rows, ...shared], communities).map((row) => row.name), ["Quiet Roster Agent"]);
});

test("local sharing is opt-in, waits for a readable snapshot, and retries a failed removal without republishing", async () => {
  const data = new Map();
  let tick;
  let person = "operator";
  let ready = false;
  let offline = false;
  const calls = [];
  const reporter = fleetDeviceReporting({
    scope: () => person, makeId: () => "device", repeat(fn) { tick = fn; return 1; }, clear() {},
    storage: () => ({ getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) }),
    call: async (name, args) => {
      calls.push({ name, args });
      if (offline) throw new Error("Offline");
      return { reportedAt: args.inventory ? "2026-12-01T10:00:00Z" : null };
    },
    readDevice: () => ({ state: ready ? "live" : "partial", device: [
      { pubkey: pubkey("a"), name: "Planner", place: "here", subscriptionProvider: "codex", config: { secret: "never share" } },
      { pubkey: pubkey("b"), place: "elsewhere", subscriptionProvider: "grok" },
    ] }),
  });
  reporter.sync();
  assert.equal(calls.length, 0);
  await reporter.set("Desk Mac");
  assert.equal(calls.length, 0, "unreadable inventory doesn't wipe a prior report");
  ready = true;
  tick();
  await Promise.resolve();
  assert.deepEqual(calls[0], { name: "report_staff_fleet_device", args: { deviceId: "device", inventory: {
    label: "Desk Mac", agents: [{ pubkey: pubkey("a"), name: "Planner", provider: "codex", turns: null, tokens: null }],
  } } });
  person = "different operator";
  reporter.sync();
  assert.equal(reporter.snapshot().prefs, null);
  person = "operator";
  reporter.sync();
  offline = true;
  await reporter.set(null);
  assert.equal(reporter.snapshot().prefs.enabled, false);
  assert.match(reporter.snapshot().error, /Offline/);
  offline = false;
  await reporter.set(null);
  assert.equal(reporter.snapshot().prefs, null);
  assert.deepEqual(calls.slice(-2).map((x) => x.args.inventory), [null, null]);
  reporter.dispose();
});

test("devices age independently and the current device's report does not duplicate its local roster", () => {
  const agents = [{ pubkey: pubkey("a"), name: "Writer", provider: "claude" }];
  const cards = [
    { id: pubkey("a"), ownDeviceId: "desk", label: "This Mac", reportedAt: "2026-12-01T10:01:00Z", agents },
    { id: pubkey("b"), ownDeviceId: null, owner: "Other operator", label: "Home Mac", reportedAt: "2026-12-01T10:00:00Z", agents },
    { id: pubkey("c"), ownDeviceId: null, owner: "Other operator", label: "Travel Mac", reportedAt: "2026-12-01T09:50:00Z", agents },
  ];
  const rows = fleetSharedSubscriptionRows(cards, "desk", Date.parse("2026-12-01T10:02:00Z"));
  assert.deepEqual(rows.map((row) => [row.location, row.live, row.limited]), [["Home Mac", true, null], ["Travel Mac", false, null]]);
});
