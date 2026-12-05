// ---- Fleet: deterministic 40-community x 160-agent fixture snapshot ----------
// Strictly fictional businesses and people (public repo). Matches the
// FleetSnapshot contract so the Command Center UI can be built, tested, and
// visually inspected while live collectors land in src/fleet/data.js.

function fleetFixtureSnapshot(now = Date.now()) {
  const MIN = 60_000;
  const HOUR = 3_600_000;
  const communityNames = [
    "Northstar Outdoor", "Cedar & Co", "Harbor Bakery", "Signal Labs", "Pinecrest Home",
    "Alder Audio", "Bramble Coffee", "Kestrel Cycles", "Loom & Linen", "Summit Roasters",
    "Copperfield Books", "Driftwood Surf", "Juniper Kitchen", "Meadowbrook Farm", "Redwood Gear",
    "Cobalt Studio", "Solstice Yoga", "Vesper Lighting", "Cinder Ceramics", "Marigold Florals",
    "Ironwood Tools", "Tidepool Goods", "Birchwood Paper", "Saffron Pantry", "Osprey Optics",
    "Finch Apparel", "Larkspur Garden", "Quarry Stone", "Wren Leather", "Thistle Tea",
    "Granite Fitness", "Clover Pet Care", "Ambergris Candle", "Holloway Bikes", "Fennel Market",
    "Canyon Camping", "Nutmeg Provisions", "Pebble Kids", "Seagrass Home", "Black 4 HQ",
  ];
  const owners = [
    { pubkey: "a100000000000000000000000000000000000000000000000000000000000001", name: "Sam Rivera", email: "sam@example.com", staff: true },
    { pubkey: "a100000000000000000000000000000000000000000000000000000000000002", name: "Alex Chen", email: "alex@example.com", staff: true },
    { pubkey: "a100000000000000000000000000000000000000000000000000000000000003", name: "Jordan Lee", email: "jordan@example.com", staff: true },
    { pubkey: "a100000000000000000000000000000000000000000000000000000000000004", name: "Morgan Patel", email: "morgan@example.com", staff: false },
    { pubkey: "a100000000000000000000000000000000000000000000000000000000000005", name: "Casey Brooks", email: "casey@example.com", staff: false },
    { pubkey: "a100000000000000000000000000000000000000000000000000000000000006", name: "Taylor Kim", email: "taylor@example.com", staff: false },
  ];
  const hosts = [
    { id: "host-local", label: "MacBook Pro (local)", kind: "local", healthy: true, checkedAt: now - 4_000 },
    { id: "host-commerce-01", label: "commerce-01", kind: "machine", healthy: true, checkedAt: now - 18_000 },
    { id: "host-commerce-02", label: "commerce-02", kind: "machine", healthy: false, checkedAt: now - 14 * MIN },
    { id: "host-gcp-west", label: "cloud-us-west-1", kind: "cloud", healthy: true, checkedAt: now - 9_000 },
    { id: "host-gcp-east", label: "cloud-us-east-1", kind: "cloud", healthy: true, checkedAt: now - 25_000 },
    { id: "host-builderlab", label: "builderlab-fleet", kind: "hosted", healthy: true, checkedAt: now - 12_000 },
  ];
  const rolePrefixes = ["Scout", "Atlas", "Wanda", "Pulse", "Harbor", "Kite", "Vega", "Milo", "Nova", "Quinn", "Echo", "Sable", "Rowan", "Lumen", "flint", "Moss"];
  const harnesses = ["claude", "codex", "gemini", "antigravity"];
  const models = ["Claude Sonnet 4.6", "Claude Opus 4.6", "Gemini 4 Neon", "GPT-5.3 Codex"];
  const summaries = [
    "Auditing paid search terms in #growth",
    "Drafting weekly sales digest in #sales-ops",
    "Reviewing storefront variant pricing in #merchandising",
    "Checking warehouse sync freshness in #ops",
    "Preparing email campaign brief in #marketing",
    "Triaging inventory stockout alerts in #fulfillment",
  ];
  const channels = ["general", "growth", "sales-ops", "merchandising", "ops", "marketing", "fulfillment"];

  const communities = communityNames.map((name, idx) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const session = idx < 22 ? "live" : idx < 30 ? "cached" : idx < 34 ? "offline" : "not-open";
    return {
      id: `https://${slug}.communities.example.invalid`,
      name,
      session,
      business: { id: `biz_${String(idx + 1).padStart(3, "0")}`, name },
      counts: { agents: 0, working: 0, unhealthy: 0, unknown: 0 },
    };
  });

  const agents = [];
  const attention = [];
  for (let i = 0; i < 160; i++) {
    const primaryIdx = i % communities.length;
    const primary = communities[primaryIdx];
    const extraCount = i % 7 === 0 ? 3 : i % 4 === 0 ? 2 : i % 3 === 0 ? 1 : 0;
    const commList = [{ id: primary.id, channels: 3 + (i % 8) }];
    for (let k = 1; k <= extraCount; k++) {
      const other = communities[(primaryIdx + k * 5) % communities.length];
      if (!commList.some((c) => c.id === other.id)) commList.push({ id: other.id, channels: 1 + ((i + k) % 5) });
    }
    const owner = owners[i % owners.length];
    const runsPool = ["this-mac", "hosted", "machine", "cloud", "someone-else", "unknown"];
    const runs = i % 29 === 0 ? "unknown" : runsPool[i % 5];
    const host = runs === "this-mac" ? hosts[0]
      : runs === "hosted" ? hosts[5]
        : runs === "machine" ? (i % 19 === 0 ? hosts[2] : hosts[1])
          : runs === "cloud" ? (i % 2 === 0 ? hosts[3] : hosts[4])
            : undefined;

    let state = "idle";
    let health = "ok";
    const reasons = [];
    let lastSeen = { at: now - ((i % 45) + 1) * MIN, source: runs === "this-mac" ? "device" : host ? "host" : "buzz" };
    let current;

    if (i === 2 || i === 19 || i === 57) {
      state = "error";
      health = "down";
      reasons.push(host && !host.healthy ? `Host ${host.label} unreachable for 14m` : "Agent process exited with auth error");
      lastSeen = { at: now - 14 * MIN, source: "host" };
    } else if (i === 7 || i === 23 || i === 41 || i === 88) {
      state = "working";
      health = "warning";
      reasons.push(i % 2 === 0 ? "Black 4 MCP token expiring soon" : "Turn running for 22m without reply");
      lastSeen = { at: now - 30_000, source: "buzz" };
      current = {
        communityId: primary.id,
        channelId: `ch-${channels[i % channels.length]}`,
        threadId: `th-${1000 + i}`,
        summary: summaries[i % summaries.length],
        since: now - 22 * MIN,
      };
    } else if (primary.session === "not-open" || runs === "unknown" || i % 13 === 0) {
      state = "unknown";
      health = "unknown";
      reasons.push(primary.session === "not-open"
        ? "Community not opened in Buzz yet"
        : runs === "unknown" ? "No host telemetry reported" : "Last heartbeat older than 30m");
      lastSeen = primary.session === "not-open" ? null : { at: now - 2 * HOUR, source: "platform" };
    } else if (i % 9 === 0) {
      state = "stopped";
      health = "ok";
      lastSeen = { at: now - 4 * HOUR, source: "host" };
    } else if (i % 5 === 0) {
      state = "working";
      health = "ok";
      lastSeen = { at: now - 8_000, source: "buzz" };
      current = {
        communityId: primary.id,
        channelId: `ch-${channels[i % channels.length]}`,
        threadId: `th-${2000 + i}`,
        summary: summaries[i % summaries.length],
        since: now - ((i % 7) + 1) * MIN,
      };
    }

    const pubkey = `${(i + 1).toString(16).padStart(8, "0")}${"b4f1ee70".repeat(7)}`;
    const prefix = rolePrefixes[i % rolePrefixes.length];
    const name = `${prefix[0].toUpperCase()}${prefix.slice(1)} ${primary.name.split(" ")[0]}${i >= 40 ? ` ${Math.floor(i / 40) + 1}` : ""}`;
    const blocked = i === 19;
    if (blocked) reasons.push("Black 4 link blocked — owner re-approval required");

    const agent = {
      pubkey,
      name,
      owner,
      runs,
      host,
      harness: harnesses[i % harnesses.length],
      model: models[i % models.length],
      communities: commList,
      state,
      health,
      reasons,
      lastSeen,
      current,
      black4: {
        lastCalledAt: lastSeen ? lastSeen.at - 20_000 : undefined,
        ownerEmail: owner.email,
        linkId: `lnk_${String(i + 100)}`,
        blocked,
        seats: commList.map((c) => communities.find((x) => x.id === c.id)?.business?.id).filter(Boolean),
      },
    };
    agents.push(agent);

    for (const cRef of commList) {
      const c = communities.find((x) => x.id === cRef.id);
      if (!c) continue;
      c.counts.agents += 1;
      if (state === "working") c.counts.working += 1;
      if (health === "down" || health === "warning") c.counts.unhealthy += 1;
      if (health === "unknown") c.counts.unknown += 1;
    }

    if (health === "down" || health === "warning") {
      attention.push({
        severity: health === "down" ? "down" : "warning",
        agentPubkey: pubkey,
        communityId: primary.id,
        hostId: host?.id,
        title: `${name} · ${health === "down" ? "Down" : "Warning"}`,
        detail: reasons[0] ?? "Needs attention",
        jump: {
          communityId: primary.id,
          channelId: current?.channelId,
          threadId: current?.threadId,
        },
      });
    }
  }

  return {
    at: now,
    sources: {
      buzz: { state: "partial", at: now - 5_000, note: "22 live, 8 cached, 4 offline, 6 not opened" },
      platform: { state: "live", at: now - 11_000, note: "160 agent keys synced" },
      hosts: { state: "partial", at: now - 18_000, note: "5 of 6 hosts healthy (commerce-02 unreachable)" },
    },
    communities,
    agents,
    attention,
  };
}
