// Command Center's fleet model: one row per agent, health and work per community,
// unknown never shown as healthy, every issue landing on one deployment.
import assert from "node:assert/strict";
import test from "node:test";
import { buildFleet } from "../plugins/black4/plugin.js";
import { fleetFixture, fleetReviewInput } from "../src/fleet/fixtures.js";

const review = () => buildFleet(fleetReviewInput());
const agent = (fleet, name) => fleet.agents.find((a) => a.name === name);
const short = (id) => id?.split("//")[1]?.split(".")[0];

test("one agent working in one community while its deployment in another needs a look stays one row", () => {
  const fleet = review();
  const scout = agent(fleet, "Scout");
  assert.equal(fleet.agents.filter((a) => a.name === "Scout").length, 1);
  assert.deepEqual(scout.deployments.map((d) => [short(d.communityId), d.state, d.health]), [["alpha", "working", "ok"], ["bravo", "stuck", "warning"]]);
  assert.equal(scout.health, "warning", "the agent reads as its worst deployment");
  assert.deepEqual(scout.working.map((w) => short(w.communityId)), ["alpha"]);
  const issue = fleet.attention.find((i) => i.agentPubkey === scout.pubkey);
  assert.equal(short(issue.communityId), "bravo", "the issue lands on the failing deployment");
  assert.match(issue.evidence[0].text, /turn has run for 50 minutes/);
  assert.deepEqual(issue.evidence[0].where, { channelId: "ch-b1", threadId: "th-b1" }, "the evidence links the affected conversation");
  assert.equal(issue.owner.name, "Joey");
});

test("typing places the work and the turn names it: a fresher typing pulse keeps the turn's summary", () => {
  const input = fleetReviewInput();
  const scout = input.members[0];
  scout.typing = { channelId: "ch-a1", at: new Date(input.now).toISOString() };
  scout.activity = { at: new Date(input.now - 5000).toISOString(), channelId: "ch-a1", threadId: "th-a1", summary: "Reading the report", running: true };
  const alpha = agent(buildFleet(input), "Scout").deployments[0];
  assert.equal(alpha.current.summary, "Reading the report");
  assert.equal(alpha.current.since, new Date(input.now).toISOString(), "the newest signal still dates it");
});

test("a disconnected community is unknown, never healthy, and a hosted agent says why it can't be edited here", () => {
  const fleet = review();
  const courier = agent(fleet, "Courier");
  const charlie = courier.deployments.find((d) => short(d.communityId) === "charlie");
  assert.equal(charlie.health, "unknown");
  assert.equal(courier.health, "unknown");
  assert.match(courier.can.edit.reason, /owner/);
  assert.ok(courier.can.deploy.reason);
  assert.ok(fleet.attention.some((i) => short(i.communityId) === "charlie" && /isn't connected/.test(i.title)));
});

test("an agent this computer runs can be edited across every community it is in, and deployed only where it isn't yet", () => {
  const input = fleetReviewInput();
  input.communities.push({ id: "wss://delta.communities.example.org", name: "Delta Works", session: "live" });
  const scout = agent(buildFleet(input), "Scout");
  assert.equal(scout.can.edit.scope, "all-communities");
  assert.deepEqual(scout.can.edit.communities.map(short), ["alpha", "bravo"]);
  assert.deepEqual(scout.can.deploy.candidates.map(short), ["delta"], "not the offline community, not where it already is");
});

test("a stopped agent on a reachable host is down; an unreachable host is one issue, not one per agent", () => {
  const input = fleetReviewInput();
  const A = input.communities[0].id;
  input.hosts = [
    { id: "m1", label: "Machine One", kind: "hardware", healthy: true, checkedAt: new Date(input.now).toISOString(), agents: [{ pubkey: "c".repeat(64), name: "Clerk", running: false, relays: [A] }] },
    { id: "m2", label: "Machine Two", kind: "cloud", healthy: false, error: "connection refused", agents: [{ pubkey: "d".repeat(64), name: "Ditto", running: true, relays: [A] }, { pubkey: "e".repeat(64), name: "Echo", running: true, relays: [A] }] },
  ];
  const fleet = buildFleet(input);
  assert.equal(agent(fleet, "Clerk").deployments[0].state, "stopped");
  assert.equal(agent(fleet, "Clerk").health, "down");
  const hostIssues = fleet.attention.filter((i) => i.hostId === "m2");
  assert.equal(hostIssues.length, 1);
  assert.deepEqual(hostIssues[0].agents.length, 2);
  assert.ok(!fleet.attention.some((i) => i.agentPubkey === "d".repeat(64)));
});

test("an agent seen only through Black 4 still shows, with its last call as its sign of life", () => {
  const input = fleetReviewInput();
  input.links[0].agents.push({ agentKey: "f".repeat(64), label: "Ledger", lastUsedAt: new Date(input.now - 5 * 60000).toISOString(), blocked: false });
  const ledger = agent(buildFleet(input), "Ledger");
  assert.equal(ledger.deployments.length, 0);
  assert.equal(ledger.health, "ok");
  assert.equal(ledger.lastSeen.source, "platform");
});

test("the fleet holds at scale and puts the worst first", () => {
  const fleet = fleetFixture();
  assert.ok(fleet.agents.length > 150 && fleet.communities.length === 40);
  const order = ["down", "warning", "unknown", "ok"];
  assert.ok(fleet.agents.every((a, i, all) => i === 0 || order.indexOf(all[i - 1].health) <= order.indexOf(a.health)));
});
