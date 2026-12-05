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
  input.communities.push({ id: "wss://delta.communities.example.org", name: "Delta Works", session: "live", roster: "read" });
  const scout = agent(buildFleet(input), "Scout");
  assert.equal(scout.can.edit.scope, "all-communities");
  assert.deepEqual(scout.can.edit.communities.map(short), ["alpha", "bravo"]);
  assert.deepEqual(scout.can.deploy.destinations.map((d) => [short(d.communityId), d.membership]), [["charlie", "unknown"], ["delta", "absent"]],
    "not where it already is; a community whose members we can't read is unknown, never eligible");
});

test("deploy doesn't depend on the selected community: an agent Buzz won't offer to join here can still go elsewhere", () => {
  const input = fleetReviewInput();
  input.device[0].joinable = false; // joinable() is relative to the selected community, where Scout already is
  input.communities.push({ id: "wss://delta.communities.example.org", name: "Delta Works", session: "live", roster: "read" });
  const scout = agent(buildFleet(input), "Scout");
  assert.ok(scout.can.deploy.destinations.some((d) => short(d.communityId) === "delta"));
});

test("a Black 4 call with no community never turns an unobserved deployment green", () => {
  const now = Date.parse("2026-12-05T09:00:00Z");
  const iso = (m) => new Date(now - m * 60000).toISOString();
  const A = "wss://alpha.communities.example.org", B = "wss://bravo.communities.example.org", k = "9".repeat(64);
  const input = {
    now,
    communities: [{ id: A, name: "Alpha", session: "live", selected: true }, { id: B, name: "Bravo", session: "not-open" }],
    members: [{ communityId: A, pubkey: k, name: "Solo", bot: true, presence: "online", activity: { at: iso(1), channelId: "c1", summary: "Working", running: true } }],
    device: [{ pubkey: k, name: "Solo", place: "here", relays: [A, B], editable: true }],
    links: [], seats: [], hosts: [], sources: {},
  };
  const before = agent(buildFleet(input), "Solo").deployments.find((d) => short(d.communityId) === "bravo");
  assert.equal(before.health, "unknown");
  input.links = [{ ownerEmail: "joey@example.org", ownerKey: "1".repeat(64), linkId: "l", staff: true, agents: [{ agentKey: k, label: "Solo", lastUsedAt: iso(2), blocked: false }] }];
  const solo = agent(buildFleet(input), "Solo");
  const after = solo.deployments.find((d) => short(d.communityId) === "bravo");
  assert.equal(after.health, "unknown", "an unscoped call isn't evidence from Bravo");
  assert.equal(after.lastSeen, null);
  assert.equal(solo.black4.lastCalledAt, iso(2), "the call stays on the identity");
  assert.equal(solo.lastSeen.source, "buzz", "the row's last seen comes from a community");
});

test("an issue names its community and links its conversation", () => {
  const issue = review().attention.find((i) => i.agentPubkey === "a".repeat(64));
  assert.equal(issue.communityName, "Bravo Goods");
  assert.match(issue.title, /^Scout in Bravo Goods: /);
  assert.deepEqual(issue.where, { channelId: "ch-b1", threadId: "th-b1" });
  assert.equal(issue.actions[0], "edit", "the recovery action comes first");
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

test("Needs you holds what's broken or stuck, each once: an agent that can't start is one issue, a quiet one is none", () => {
  const input = fleetReviewInput();
  input.device[0].configProblem = "Claude isn't signed in";
  const quiet = "q".repeat(64);
  input.members.push({ communityId: input.communities[0].id, pubkey: quiet, name: "Quiet", bot: true, activity: { at: new Date(input.now - 30 * 3600000).toISOString(), channelId: "c" } });
  input.device.push({ pubkey: quiet, name: "Quiet", place: "here", relays: [input.communities[0].id], editable: true });
  const fleet = buildFleet(input);
  const scoutIssues = fleet.attention.filter((i) => i.agentPubkey === "a".repeat(64));
  assert.equal(scoutIssues.length, 1, "not one per community");
  assert.match(scoutIssues[0].title, /Can't start: Claude isn't signed in/);
  assert.equal(scoutIssues[0].communityName, "2 communities");
  assert.equal(agent(fleet, "Quiet").health, "warning", "quiet still shows on the agent");
  assert.ok(!fleet.attention.some((i) => i.agentPubkey === quiet), "but doesn't call on a person");
});

test("a cached community with no live roster can't show absence: membership stays unknown", () => {
  const input = fleetReviewInput();
  input.communities.push({ id: "wss://delta.communities.example.org", name: "Delta Works", session: "cached" });
  const scout = agent(buildFleet(input), "Scout");
  assert.equal(scout.can.deploy.destinations.find((d) => short(d.communityId) === "delta").membership, "unknown");
});

test("a live community whose roster couldn't be read can't show absence either", () => {
  const input = fleetReviewInput();
  input.communities.push({ id: "wss://delta.communities.example.org", name: "Delta Works", session: "live", roster: "unread" });
  const scout = agent(buildFleet(input), "Scout");
  assert.equal(scout.can.deploy.destinations.find((d) => short(d.communityId) === "delta").membership, "unknown");
});

test("about, status, and answerChannels forward cleanly through buildFleet for community views", () => {
  const input = fleetReviewInput();
  input.members[0].about = "Daily sales and pricing answers";
  input.members[0].status = "Ready in #sales";
  input.members[0].channels = 2;
  input.members[0].answerChannels = [
    { id: "ch-sales", name: "sales" },
    { id: "ch-general", name: "general" },
  ];
  const scout = agent(buildFleet(input), "Scout");
  assert.equal(scout.about, "Daily sales and pricing answers");
  const dep = scout.deployments.find((d) => d.communityId === input.members[0].communityId);
  assert.equal(dep.channels, 2);
  assert.equal(dep.status, "Ready in #sales");
  assert.deepEqual(dep.answerChannels, [
    { id: "ch-sales", name: "sales" },
    { id: "ch-general", name: "general" },
  ]);
});

test("this-mac edits report per-community profile confirmation, drift, pending and unverified", () => {
  const input = fleetReviewInput();
  const scoutDev = input.device.find((d) => d.name === "Scout");
  scoutDev.name = "Scout v2";
  scoutDev.relays.push("wss://charlie.communities.example.org");
  // Alpha published the new name; Bravo still shows the old name; Charlie is offline/not-live.
  const alphaMember = input.members.find((m) => m.pubkey === scoutDev.pubkey && short(m.communityId) === "alpha");
  const bravoMember = input.members.find((m) => m.pubkey === scoutDev.pubkey && short(m.communityId) === "bravo");
  alphaMember.name = "Scout v2";
  bravoMember.name = "Scout";
  const scout = agent(buildFleet(input), "Scout v2");
  assert.equal(scout.name, "Scout v2", "local device name wins over stale community profile names");
  const byShort = new Map(scout.deployments.map((d) => [short(d.communityId), d]));
  assert.equal(byShort.get("alpha").sync.state, "confirmed");
  assert.equal(byShort.get("bravo").sync.state, "drift");
  assert.equal(byShort.get("bravo").sync.publishedName, "Scout");
  assert.match(byShort.get("bravo").sync.text, /Scout.*Scout v2/);
  assert.equal(byShort.get("charlie").sync.state, "unverified");
});

test("machine and cloud agents expose per-community state, host edit/deploy, and templatePeers across separate VMs", () => {
  const input = fleetReviewInput();
  const alphaKey = "d".repeat(64);
  const bravoKey = "e".repeat(64);
  input.hosts.push(
    {
      id: "vm-alpha", label: "Alpha Cloud VM", kind: "cloud", healthy: true, checkedAt: new Date(input.now - 10_000).toISOString(),
      agents: [{
        pubkey: alphaKey, name: "Specialist", harness: "claude", model: "claude-opus-5-5", running: true, templateId: "tpl-specialist",
        communities: [
          { community: "wss://alpha.communities.example.org", running: true, respondTo: "business", businessId: "biz-alpha", lastTurnAt: new Date(input.now - 60_000).toISOString() },
          { community: "wss://bravo.communities.example.org", running: false, respondTo: "business", businessId: "biz-bravo", error: "Turn timed out" },
        ],
      }],
    },
    {
      id: "vm-bravo", label: "Bravo Cloud VM", kind: "cloud", healthy: true, checkedAt: new Date(input.now - 10_000).toISOString(),
      agents: [{
        pubkey: bravoKey, name: "Specialist", harness: "claude", model: "claude-opus-5-5", running: true, templateId: "tpl-specialist",
        communities: [
          { community: "wss://charlie.communities.example.org", running: true, respondTo: "business", businessId: "biz-charlie", lastTurnAt: new Date(input.now - 60_000).toISOString() },
        ],
      }],
    },
  );
  const fleet = buildFleet(input);
  const alphaAgent = fleet.agents.find((a) => a.pubkey === alphaKey);
  assert.equal(alphaAgent.can.edit.via, "host");
  assert.equal(alphaAgent.can.edit.hostId, "vm-alpha");
  assert.equal(alphaAgent.can.deploy.via, "host");
  assert.ok(alphaAgent.can.deploy.destinations.some((d) => short(d.communityId) === "charlie" && d.membership === "absent"));
  assert.equal(alphaAgent.deployments.find((d) => short(d.communityId) === "alpha").health, "ok");
  assert.equal(alphaAgent.deployments.find((d) => short(d.communityId) === "bravo").health, "down");
  assert.equal(alphaAgent.templatePeers.length, 2, "separate-VM peers sharing templateId are linked");
});
