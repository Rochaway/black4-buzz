// Agent health in Command Center: a host's numbers (agentctl list `health` and `seat`) reach each deployment, kept to
// known fields; a context nearly full or a loop happening now reads as a warning; unknown is never shown as 0.
import assert from "node:assert/strict";
import test from "node:test";
import { buildFleet, fleetHostAgent, fleetVitals, fleetVitalsLine, fleetSlotLabel, fleetVitalsEvidence, fleetSeatGroups, fleetAgentCompactions } from "../plugins/staff/plugin.js";

const A = "wss://alpha.communities.example.org";
const K = "c".repeat(64);
const NOW = Date.parse("2026-12-08T07:00:00Z");
const health = (over = {}) => ({
  since: "2026-12-07T07:00:00Z", context: { used: 90631, window: 1000000, compactAt: 150000, percent: 60.4, at: "2026-12-08T06:59:00Z", session: "21c5581a" },
  sessions: 3, compactions: 2, restarts: 0, turns: 17, turnsPerHour: 0.7, openTurns: 0, medianTurnSeconds: 4, maxTurnSeconds: 1973,
  stops: { end_turn: 16, cancelled: 1 }, tokens: 5239708, lastTurnAt: "2026-12-08T06:56:11Z",
  errors: 0, rateLimited: 0, relayLost: 0, relayDenied: 0, lastHour: { compactions: 0, rateLimited: 0, restarts: 0 }, ...over,
});
const row = (over = {}) => ({ pubkey: K, name: "Cloudy", running: true, relays: [A], health: health(), seat: { owner: "joey@example.org", slot: "claude", agents: 3, running: 2 }, ...over });
const fleet = (hostRow) => buildFleet({
  now: NOW, communities: [{ id: A, name: "Alpha", session: "live", selected: true }], members: [], device: [], links: [], seats: [], sources: {},
  hosts: [{ id: "h1", label: "Smith box", kind: "cloud", healthy: true, checkedAt: new Date(NOW).toISOString(), agents: [fleetHostAgent(hostRow)] }],
});

test("a host's health and seat reach the agent, kept to known fields, and date its last turn", () => {
  const agent = fleetHostAgent(row({ health: { ...health(), prompt: "secret text", context: { ...health().context, extra: "x" } } }));
  assert.equal(agent.lastTurnAt, "2026-12-08T06:56:11.000Z", "the log's last turn stands in when the host has no other");
  assert.equal(agent.vitals.health.prompt, undefined, "only known fields pass");
  assert.equal(agent.vitals.health.context.extra, undefined);
  assert.equal(agent.vitals.health.context.session, undefined, "a session id stays on the machine");
  assert.deepEqual(agent.vitals.seat, { owner: "joey@example.org", slot: "claude", agents: 3, running: 2 });
  assert.deepEqual(agent.vitals.health.stops, { end_turn: 16, cancelled: 1 });
  assert.equal(fleetHostAgent({ pubkey: K, running: true }).vitals, undefined, "an older agentctl sends neither");
});

test("unknown stays unknown: a harness that reports no context or turns shows none, never 0", () => {
  const v = fleetVitals(row({ health: health({ context: null, turns: null, turnsPerHour: null, medianTurnSeconds: null, maxTurnSeconds: null, stops: null, tokens: null, compactions: 0 }) }));
  assert.equal(v.health.context, null);
  assert.equal(v.health.turns, null);
  const line = fleetVitalsLine(v);
  assert.doesNotMatch(line, /context|turn/);
  assert.match(line, /shared by 3 agents/);
  assert.equal(fleetVitals(row({ health: health({ errors: -1, rateLimited: "many" }) })).health.errors, null, "nonsense is unknown");
});

test("each deployment carries its numbers, and a healthy agent stays ok", () => {
  const d = fleet(row()).agents[0].deployments[0];
  assert.equal(d.vitals.health.context.percent, 60.4);
  assert.equal(d.health, "ok");
  assert.equal(fleetVitalsLine(d.vitals),
    "Last 24h: context 60% (91k of 150k) · 2 compactions · 17 turns (typical 4s, longest 33 min) · Claude sign-in shared by 3 agents here");
});

test("a context nearly full, or a compaction, rate-limit or restart loop in the last hour, needs a look", () => {
  const full = fleet(row({ health: health({ context: { ...health().context, used: 130000, percent: 86.7 } }) })).agents[0];
  assert.equal(full.health, "warning");
  assert.deepEqual(full.deployments[0].evidence.map((e) => e.text), ["Context 87% full"]);
  const loop = fleet(row({ health: health({ lastHour: { compactions: 4, rateLimited: 3, restarts: 2 } }) })).agents[0].deployments[0];
  assert.deepEqual(loop.evidence.map((e) => e.text), ["Compacted 4 times in the last hour", "Rate limited 3 times in the last hour"]);
  assert.equal(loop.health, "warning");
  const stopped = fleet(row({ running: false, health: health({ lastHour: { compactions: 9, rateLimited: 0, restarts: 0 } }) })).agents[0].deployments[0];
  assert.deepEqual(stopped.evidence.map((e) => e.text), ["Stopped on Smith box"], "a stopped agent says it stopped, not that it loops");
  assert.deepEqual(fleetVitalsEvidence({ health: health({ context: null, lastHour: null }) }, null), []);
});

test("sign-in slots read as people say them", () => {
  assert.equal(fleetSlotLabel("claude"), "Claude");
  assert.equal(fleetSlotLabel("claude-key"), "Claude API key");
  assert.equal(fleetSlotLabel("antigravity"), "Antigravity");
  assert.equal(fleetSlotLabel(undefined), "Unknown sign-in");
});

test("the line's denominator is the one the percent used, and half-known numbers read cleanly", () => {
  const h = health({ context: { used: 180000, window: 200000, compactAt: 250000, percent: 90 }, maxTurnSeconds: null, relayDenied: 2, compactions: 0 });
  const line = fleetVitalsLine({ health: h });
  assert.match(line, /context 90% \(180k of 200k\)/);
  assert.match(line, /17 turns \(typical 4s\)/);
  assert.match(line, /relay refused it 2×/);
  assert.equal(fleetVitalsLine({ seat: { owner: "a", slot: "claude", agents: 3, running: 1 } }), "Claude sign-in shared by 3 agents here",
    "a seat alone is not a 24h number");
});

const vit = (owner, slot, over = {}) => ({ health: health(over), seat: { owner, slot, agents: 1, running: 1 } });
const dep = (communityId, vitals, extra = {}) => ({ communityId, vitals, state: "idle", ...extra });

test("subscriptions: each group judges only its own seat's copies, counts copies, and the unknown goes last", () => {
  const limited = { lastHour: { compactions: 0, rateLimited: 2, restarts: 0 } };
  const agents = [
    { pubkey: "a", name: "Analyst", deployments: [
      dep("c1", vit("joey@example.org", "claude"), { agentPubkey: "a1", host: { id: "h1" } }),
      dep("c2", vit("joey@example.org", "codex", limited), { agentPubkey: "a2", host: { id: "h2" }, state: "working" }),
      dep("c3", vit("joey@example.org", "claude"), { agentPubkey: "a3", host: { id: "h1" } })] },
    ...["m1", "m2", "m3", "m4"].map((k) => ({ pubkey: k, name: k, deployments: [dep("c1", undefined)] })),
    { pubkey: "n", name: "Unowned", deployments: [dep("c1", vit(null, "claude"))] },
  ];
  const groups = fleetSeatGroups(agents);
  assert.deepEqual(groups.map((g) => g.id), ['["h1","joey@example.org","claude"]', '["h2","joey@example.org","codex"]', "unknown-seat"]);
  const claude = groups[0];
  assert.equal(claude.tone, "ok", "the Codex copy's rate limits don't bleed into Claude");
  assert.equal(claude.meta, "2 copies");
  assert.equal(claude.agents.length, 1);
  assert.deepEqual([groups[1].tone, groups[1].meta], ["warning", "1 working now · 1 rate limited in the last hour"]);
  assert.equal(groups[2].agents.length, 5, "no owner is no known sign-in");
});

test("compactions count each process once, however many communities it serves", () => {
  const shared = vit("joey@example.org", "claude", { compactions: 4 });
  const agent = { pubkey: "a", deployments: [dep("c1", shared, { host: { id: "h1" } }), dep("c2", shared, { host: { id: "h1" } }),
    dep("c3", vit("joey@example.org", "claude", { compactions: 2 }), { agentPubkey: "b", host: { id: "h1" } })] };
  assert.equal(fleetAgentCompactions(agent), 6);
});
