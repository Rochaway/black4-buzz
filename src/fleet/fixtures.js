// ---- Command Center: fixtures --------------------------------------------------
// A believable fleet at scale (40 communities, ~160 agents) built through
// buildFleet, so the UI and tests see exactly what live data produces. All names
// are fictional. Deterministic: the same seed gives the same fleet. Not stamped
// into the plugin: tests and design previews import it.
import { buildFleet } from "../../plugins/black4/plugin.js";

function fleetFixtureInput({ communities: count = 40, agentsPer = 4, now = Date.parse("2026-12-05T09:00:00Z"), seed = 7 } = {}) {
  let state = seed;
  const rand = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648; };
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const words = ["Harbor", "Cedar", "Summit", "Juniper", "Atlas", "Willow", "Copper", "Lumen", "Granite", "Meadow", "Orchid", "Beacon", "Falcon", "Maple", "Quarry", "Tidal", "Aspen", "Ember", "Sable", "Vista"];
  const kinds = ["Supply", "Goods", "Studio", "Labs", "Outfitters", "Farms", "Co", "Works"];
  const roles = ["Chief", "Marketing", "Ops", "Helper", "Analyst", "Writer", "Ads", "Support"];
  const harnesses = [["claude", "claude-opus-5-5"], ["codex", "gpt-5.5"], ["claude", "claude-sonnet-5-5"], ["agy", "gemini-3-pro"], ["grok", "grok-5"]];
  const ago = (minutes) => new Date(now - minutes * 60000).toISOString();
  const key = (n) => n.toString(16).padStart(64, "0");

  const communities = [{ id: "wss://black4.communities.example.org", name: "Black 4", session: "live" }];
  for (let i = 0; i < count - 1; i += 1) {
    const name = `${words[i % words.length]} ${kinds[(i * 3) % kinds.length]}`;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    communities.push({ id: `wss://${slug}.communities.example.org`, name, session: i % 13 === 5 ? "offline" : i % 4 === 3 ? "not-open" : i % 5 === 0 ? "cached" : "live",
      business: { id: `business-${slug}`, name } });
  }
  const staff = [{ email: "joey@example.org", ownerKey: key(1), name: "Joey" }, { email: "chris@example.org", ownerKey: key(2), name: "Chris" }];
  const hosts = [
    { id: "commerce", label: "Commerce Mac", kind: "hardware", healthy: true, checkedAt: ago(1), agents: [] },
    { id: "cloud-a", label: "Harbor Cloud", kind: "cloud", communityHost: "harbor-supply.communities.example.org", healthy: true, checkedAt: ago(2), agents: [] },
    { id: "cloud-b", label: "Cedar Cloud", kind: "cloud", communityHost: "cedar-goods.communities.example.org", healthy: false, checkedAt: ago(3), error: "connection refused", agents: [] },
  ];
  const members = [];
  const device = [];
  const links = staff.map((s, i) => ({ ownerEmail: s.email, ownerKey: s.ownerKey, linkId: `link-${i}`, staff: true, agents: [] }));
  let n = 100;
  communities.forEach((community, ci) => {
    const per = ci === 0 ? 12 : agentsPer + (ci % 3) - 1;
    for (let j = 0; j < per; j += 1) {
      n += 1;
      const pubkey = key(n);
      const owner = ci === 0 || rand() < 0.6 ? pick(staff) : { email: `owner${ci}@${community.name.toLowerCase().replace(/[^a-z]+/g, "")}.example`, ownerKey: key(5000 + ci), name: `Owner ${ci}` };
      const name = ci === 0 ? `${pick(roles)} ${j + 1}` : `${community.name.split(" ")[0]} ${roles[j % roles.length]}`;
      const [harness, model] = pick(harnesses);
      const roll = rand();
      const lastTurn = roll < 0.15 ? 1 : roll < 0.6 ? Math.floor(rand() * 600) : roll < 0.9 ? Math.floor(rand() * 4000) : 3000 + Math.floor(rand() * 6000);
      const running = roll < 0.15;
      const activity = { at: ago(lastTurn), channelId: `channel-${ci}-${j % 3}`, summary: running ? "Drafting this week's ad report" : "Answered a question in #general", running };
      if (running && rand() < 0.2) activity.at = ago(45);
      members.push({ communityId: community.id, pubkey, name, bot: true, owner: { pubkey: owner.ownerKey, name: owner.name },
        presence: lastTurn < 30 ? "online" : "offline", typing: running ? { channelId: activity.channelId, at: ago(0.5) } : undefined, activity });
      if (ci > 0 && rand() < 0.15) members.push({ communityId: communities[0].id, pubkey, name, bot: true, owner: { pubkey: owner.ownerKey, name: owner.name } });
      const where = rand();
      if (where < 0.25) device.push({ pubkey, name, harness, model, place: "here", relays: [community.id], editable: true, joinable: true, configProblem: rand() < 0.05 ? "Claude isn't signed in" : undefined, interrupted: rand() < 0.04 });
      else if (where < 0.4) device.push({ pubkey, name, harness, model, place: "hosted", relays: [community.id] });
      else if (where < 0.55) hosts[0].agents.push({ pubkey, name, harness, model, running: rand() > 0.08, lastTurnAt: ago(lastTurn), relays: [community.id] });
      else if (where < 0.62 && ci % 2) hosts[1 + (ci % 2)].agents.push({ pubkey, name, harness, model, running: true, lastTurnAt: ago(lastTurn), relays: [community.id] });
      const link = links.find((l) => l.ownerKey === owner.ownerKey) ?? (links.push({ ownerEmail: owner.email, ownerKey: owner.ownerKey, linkId: `link-${links.length}`, staff: false, agents: [] }), links.at(-1));
      if (rand() < 0.85) link.agents.push({ agentKey: pubkey, label: name, lastUsedAt: ago(lastTurn + Math.floor(rand() * 20)), blocked: rand() < 0.01 });
    }
  });
  return {
    now, communities, members, device, links, seats: [], hosts,
    sources: {
      buzz: { state: "partial", at: ago(0), note: "3 communities aren't open on this computer" },
      platform: { state: "live", at: ago(0) },
      hosts: { state: "partial", at: ago(1), note: "Cedar Cloud didn't answer" },
    },
  };
}

const fleetFixture = (options) => buildFleet(fleetFixtureInput(options));

/** The review case: one local agent in two communities (working in A, failing in B), a hosted agent this
 * viewer can't edit, and a community that isn't connected, all at once. */
function fleetReviewInput() {
  const now = Date.parse("2026-12-05T09:00:00Z");
  const ago = (minutes) => new Date(now - minutes * 60000).toISOString();
  const A = "wss://alpha.communities.example.org", B = "wss://bravo.communities.example.org", C = "wss://charlie.communities.example.org";
  const scout = "a".repeat(64), courier = "b".repeat(64);
  return {
    now,
    communities: [{ id: A, name: "Alpha Supply", session: "live", selected: true }, { id: B, name: "Bravo Goods", session: "live" }, { id: C, name: "Charlie Farms", session: "offline" }],
    members: [
      { communityId: A, pubkey: scout, name: "Scout", about: "Tracks weekly sales reports and inventory pacing", bot: true, owner: { pubkey: "1".repeat(64), name: "Joey" }, presence: "online",
        channels: 2, answerChannels: [{ id: "ch-a1", name: "#weekly-reports" }, { id: "ch-a2", name: "#general" }], status: "Online and monitoring sales",
        typing: { channelId: "ch-a1", at: ago(0.5) }, activity: { at: ago(1), channelId: "ch-a1", summary: "Writing the weekly report", running: true } },
      { communityId: B, pubkey: scout, name: "Scout", about: "Tracks weekly sales reports and inventory pacing", bot: true, owner: { pubkey: "1".repeat(64), name: "Joey" },
        channels: 1, answerChannels: [{ id: "ch-b1", name: "#orders" }],
        activity: { at: ago(50), channelId: "ch-b1", threadId: "th-b1", summary: "Checking last week's orders", running: true } },
      { communityId: B, pubkey: courier, name: "Courier", about: "Answers shipping and fulfillment questions", bot: true, owner: { pubkey: "2".repeat(64), name: "Owner at Bravo" }, presence: "online",
        channels: 1, answerChannels: [{ id: "ch-b2", name: "#shipping" }], status: "Ready for shipping questions",
        activity: { at: ago(12), channelId: "ch-b2", summary: "Answered a shipping question" } },
      { communityId: C, pubkey: courier, name: "Courier", bot: true, owner: { pubkey: "2".repeat(64), name: "Owner at Bravo" } },
    ],
    device: [
      { pubkey: scout, name: "Scout", harness: "claude", model: "claude-opus-5-5", place: "here", relays: [A, B], editable: true, joinable: true },
      { pubkey: courier, name: "Courier", harness: "builderlab", place: "hosted", relays: [B, C], editable: false, joinable: false },
    ],
    links: [{ ownerEmail: "joey@example.org", ownerKey: "1".repeat(64), linkId: "link-1", staff: true, agents: [{ agentKey: scout, label: "Scout", lastUsedAt: ago(1), blocked: false }] }],
    seats: [], hosts: [],
    sources: { buzz: { state: "partial", at: ago(0), note: "Charlie Farms isn't connected" }, platform: { state: "live", at: ago(0) }, hosts: { state: "live", at: ago(0) } },
  };
}

export { fleetFixtureInput, fleetFixture, fleetReviewInput };
