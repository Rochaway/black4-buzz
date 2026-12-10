// ---- Command Center: the fleet model ------------------------------------------
// One normalized picture of every agent Black 4 staff can see, across every Buzz
// community they joined, every agent machine and every cloud host. The UI reads
// only this shape (FleetSnapshot); collectors (data.js) fill its inputs.
//
// An agent is one identity (one row). Where it runs, whether it is healthy and
// what it is doing belong to each of its deployments, one per community: an
// agent can be working in one community while its deployment in another fails.
//
// Truth rules: unknown is never shown as healthy; every judgement carries its
// evidence (source, time, text); a source that could not be read says so.

/** How long without any sign of life before an agent expected to run is a warning. */
const FLEET_QUIET_MS = 24 * 60 * 60 * 1000;
/** No sign of life anywhere for this long, and nothing running it: a retired agent, kept off the counts and alerts. */
const FLEET_RETIRED_MS = 30 * 24 * 60 * 60 * 1000;
/** A context this full (percent of where it compacts, or of its window) needs a look. */
const FLEET_CONTEXT_WARN = 85;
/** This many compactions, rate limits or restarts in the last hour is a loop, not bad luck. */
const FLEET_LOOP_PER_HOUR = 3;
/** A turn still running after this long is probably stuck. */
const FLEET_STUCK_MS = 30 * 60 * 1000;
/** Typing or a running turn seen this recently counts as working now. */
const FLEET_WORKING_MS = 2 * 60 * 1000;

const FLEET_HEALTH = Object.freeze(["down", "warning", "unknown", "ok"]);
const FLEET_RUNS_LABEL = Object.freeze({ "this-mac": "This Mac", hosted: "Hosted", machine: "Black 4 machine", cloud: "Customer cloud", "someone-else": "Someone's computer", unknown: "Unknown" });

const fleetTime = (value) => {
  const ms = typeof value === "number" ? value : Date.parse(value ?? "");
  return Number.isFinite(ms) ? ms : null;
};
const fleetIso = (ms) => (ms == null ? null : new Date(ms).toISOString());
/** A host's health numbers that need a person, as warnings: a context nearly full, or a compaction, rate-limit or
 * restart loop happening now. Unknown numbers say nothing. */
function fleetVitalsEvidence(vitals, at) {
  const h = vitals?.health;
  if (!h) return [];
  const texts = [];
  const percent = h.context?.percent;
  if (typeof percent === "number" && percent >= FLEET_CONTEXT_WARN) texts.push(`Context ${Math.round(percent)}% full`);
  const loops = [["compactions", "Compacted"], ["rateLimited", "Rate limited"], ["restarts", "Restarted"]];
  for (const [key, verb] of loops) {
    const n = h.lastHour?.[key];
    if (typeof n === "number" && n >= FLEET_LOOP_PER_HOUR) texts.push(`${verb} ${n} times in the last hour`);
  }
  return texts.map((text) => ({ health: "warning", source: "host", at: at ?? null, text }));
}
const worstHealth = (list) => list.reduce((worst, next) => (FLEET_HEALTH.indexOf(next) < FLEET_HEALTH.indexOf(worst) ? next : worst), "ok");

/**
 * Merges what each source said into one FleetSnapshot.
 * input = {
 *   now, viewer?: pubkey,
 *   communities: [{ id, name, icon?, session: live|cached|offline|not-open, selected?: bool, business?: {id,name} }],
 *   members: [{ communityId, pubkey, name?, picture?, owner?: {pubkey,name}, bot: bool, presence?: online|away|offline,
 *               typing?: {channelId, threadId?, at}, activity?: {at, channelId?, threadId?, summary?, running?: bool},
 *               channels?: count, status?: text }],   // the last two are carried for the UI, not judged
 *   device: [{ pubkey, name?, picture?, owner?, harness?, model?, place: here|hosted|elsewhere, relays?: string[],
 *              editable?: bool, joinable?: bool, configProblem?, interrupted?: bool }],
 *   links: [{ ownerEmail, ownerKey, linkId, staff: bool, agents: [{agentKey, label?, lastUsedAt, blocked}] }],
 *   seats: [{ agentKey, businessId }],
 *   hosts: [{ id, label, kind: cloud|hardware, communityHost?, businessId?, healthy: bool|null, checkedAt?, error?,
 *             agents?: [{ pubkey, name?, running: bool, lastTurnAt?, error?, harness?, model?, relays?: string[], businessId?,
 *                         vitals?: { health?, seat? } }] }],   // vitals: fleetVitals (agentctl list health and seat)
 *   businessNames?: Map<businessId, name>,   // list_businesses, to name a customer's agents
 *   owners?: Map<agentKey, { staff: bool, businessId? }>,  // owners verified by signature, as Black 4 knows them
 *   waiting?: { items: [{ communityId, communityName, id, channelId, rootId?, threadOnly?, authorId, sender?, kind: dm|mention|thread|other,
 *                         preview, createdAt: ms|null, unreadCount, open: { channelId, threadId? } }],
 *               notCounted: [{ id, name, reason: not-connected|not-open|unreadable }] },  // Activity's unread, per community
 *   sources: { buzz, platform, hosts },
 * }
 */
/** What waits on the viewer across every community Buzz could read, newest first; the rest named, never counted as zero. */
function fleetWaiting(input) {
  const items = Array.isArray(input?.items) ? input.items.filter((item) => item && item.id && item.channelId && item.communityId) : [];
  const sorted = [...items].sort((a, b) => (fleetTime(b.createdAt) ?? 0) - (fleetTime(a.createdAt) ?? 0) || String(a.id).localeCompare(String(b.id)));
  const notCounted = Array.isArray(input?.notCounted) ? input.notCounted.filter((c) => c && c.id).map((c) => ({ id: c.id, name: c.name ?? c.id, reason: c.reason ?? "unreadable" })) : [];
  return { items: sorted, notCounted };
}
function buildFleet(input) {
  const now = input.now ?? Date.now();
  const communities = new Map((input.communities ?? []).map((c) => [c.id, { ...c, counts: { agents: 0, working: 0, unhealthy: 0, unknown: 0 } }]));
  const byHost = new Map();
  for (const community of communities.values()) {
    try { byHost.set(new URL(community.id).host.toLowerCase(), community.id); } catch { /* not a URL */ }
  }
  const communityOf = (relay) => {
    if (!relay) return null;
    if (communities.has(relay)) return relay;
    const text = String(relay).replace(/^relay:/, "");
    try { return byHost.get(new URL(text.includes("://") ? text : `wss://${text}`).host.toLowerCase()) ?? null; } catch { return null; }
  };

  const agents = new Map();
  const agentFor = (pubkey) => {
    const key = String(pubkey).toLowerCase();
    if (!agents.has(key)) agents.set(key, { pubkey: key, name: null, localName: null, picture: null, about: null, owner: null, harness: null, model: null, black4: null,
      runtime: null, editable: false, joinable: false, definition: null, primaryHost: null, deployments: new Map(), identityEvidence: [], businessIds: new Set(), teamHost: null });
    return agents.get(key);
  };
  const deploymentFor = (agent, communityId) => {
    if (!agent.deployments.has(communityId)) agent.deployments.set(communityId, { communityId, runs: null, host: null, channels: null, status: null, publishedName: null, respondTo: null, businessId: null, definition: null, sync: null, answerChannels: [], evidence: [], signals: [], flags: {} });
    return agent.deployments.get(communityId);
  };
  const named = (agent, name, picture) => { if (!agent.name && name) agent.name = name; if (!agent.picture && picture) agent.picture = picture; };

  // Community members: where each agent is a member, its presence, typing and recent turns there.
  for (const m of input.members ?? []) {
    if (!m.bot || !communities.has(m.communityId)) continue;
    const agent = agentFor(m.pubkey);
    named(agent, m.name, m.picture);
    if (!agent.about && typeof m.about === "string" && m.about.trim()) agent.about = m.about.trim();
    if (!agent.owner && m.owner) agent.owner = { ...m.owner };
    const d = deploymentFor(agent, m.communityId);
    d.flags.member = true;
    if (typeof m.name === "string" && m.name.trim()) d.publishedName = m.name.trim();
    if (typeof m.channels === "number") d.channels = m.channels;
    if (typeof m.status === "string" && m.status.trim()) d.status = m.status.trim();
    if (Array.isArray(m.answerChannels) && m.answerChannels.length) d.answerChannels = m.answerChannels.map((c) => ({ id: c.id, name: c.name || c.id }));
    if (m.presence === "online") d.flags.online = true;
    if (m.typing) d.signals.push({ ms: fleetTime(m.typing.at), source: "buzz", working: true, where: { channelId: m.typing.channelId, threadId: m.typing.threadId } });
    if (m.activity) {
      const ms = fleetTime(m.activity.at);
      d.signals.push({ ms, source: "buzz", working: !!m.activity.running, where: { channelId: m.activity.channelId, threadId: m.activity.threadId, summary: m.activity.summary } });
      if (m.activity.running && ms && now - ms > FLEET_STUCK_MS) {
        d.flags.stuck = true;
        d.evidence.push({ health: "warning", source: "buzz", at: fleetIso(ms), text: `A turn has run for ${Math.round((now - ms) / 60000)} minutes`,
          where: { channelId: m.activity.channelId ?? null, threadId: m.activity.threadId ?? null } });
      }
    }
  }

  // Agents this computer runs or knows are hosted: their runtime applies to every community they are in.
  for (const dev of input.device ?? []) {
    const agent = agentFor(dev.pubkey);
    const devName = typeof dev.name === "string" ? dev.name.trim() : "";
    if (dev.place === "here" && devName) {
      agent.localName = devName;
      agent.name = devName;
      if (dev.picture && !agent.picture) agent.picture = dev.picture;
    } else {
      named(agent, dev.name, dev.picture);
    }
    if (!agent.owner && dev.owner) agent.owner = { ...dev.owner };
    agent.harness ??= dev.harness ?? null;
    agent.model ??= dev.model ?? null;
    agent.runtime = dev.place === "here" ? "this-mac" : dev.place === "hosted" ? "hosted" : "someone-else";
    agent.editable = !!dev.editable;
    agent.joinable = !!dev.joinable;
    for (const relay of dev.relays ?? []) { const where = communityOf(relay); if (where) deploymentFor(agent, where).flags.device = true; }
    if (dev.configProblem) agent.identityEvidence.push({ health: "down", source: "device", at: fleetIso(now), text: `Can't start: ${dev.configProblem}` });
    if (dev.interrupted) agent.identityEvidence.push({ health: "warning", source: "device", at: fleetIso(now), text: "Its last turn was interrupted" });
  }

  // Agent machines and cloud hosts: the host's health and each agent's own state there, per community it serves.
  for (const h of input.hosts ?? []) {
    for (const a of h.agents ?? []) {
      const agent = agentFor(a.pubkey);
      named(agent, a.name);
      agent.runtime = h.kind === "cloud" ? "cloud" : "machine";
      // A customer's cloud host outranks a Black 4 machine: the agent belongs to the customer wherever else it runs.
      if (!agent.teamHost || h.kind === "cloud") agent.teamHost = { kind: h.kind === "cloud" ? "cloud" : "hardware", businessId: h.businessId ?? undefined };
      if (a.businessId) agent.businessIds.add(a.businessId);
      agent.harness ??= a.harness ?? null;
      agent.model ??= a.model ?? null;
      if (a.definition?.id && !agent.definition) agent.definition = { ...a.definition };
      agent.respondTo ??= a.respondTo ?? null;
      agent.access ??= a.access ?? null;
      const hostInfo = { id: h.id, label: h.label, kind: h.kind, healthy: h.healthy ?? null, checkedAt: h.checkedAt ?? null, ...(h.needsApproval ? { needsApproval: true } : {}) };
      if (!agent.primaryHost || (agent.primaryHost.healthy === false && hostInfo.healthy !== false)) agent.primaryHost = hostInfo;
      if (Array.isArray(a.communities) && a.communities.length) {
        for (const c of a.communities) {
          const where = communityOf(c.community);
          if (!where) continue;
          const d = deploymentFor(agent, where);
          d.host = hostInfo;
          d.flags.hostRunning = c.running === true;
          if (c.respondTo) d.respondTo = c.respondTo;
          if (c.businessId) d.businessId = c.businessId;
          if (a.definition?.id) d.definition = { ...a.definition };
          if (c.lastTurnAt) d.signals.push({ ms: fleetTime(c.lastTurnAt), source: "host", working: false });
          if (h.healthy === false) d.evidence.push({ health: "down", source: "host", at: h.checkedAt ?? null, text: `${h.label} isn't answering${h.error ? `: ${h.error}` : ""}` });
          else if (c.error) d.evidence.push({ health: "down", source: "host", at: h.checkedAt ?? null, text: c.error });
          else if (a.error) d.evidence.push({ health: "down", source: "host", at: h.checkedAt ?? null, text: a.error });
          else if (c.running === false) d.evidence.push({ health: "down", source: "host", at: h.checkedAt ?? null, text: `Stopped on ${h.label}`, stopped: true });
          if (a.vitals) d.vitals = a.vitals;
          if (h.healthy !== false && c.running !== false) d.evidence.push(...fleetVitalsEvidence(a.vitals, h.checkedAt));
        }
      } else {
        const relays = [...(a.relays ?? []), ...(h.communityHost ? [h.communityHost] : [])];
        const targets = [...new Set(relays.map(communityOf).filter(Boolean))];
        for (const where of targets) {
          const d = deploymentFor(agent, where);
          d.host = hostInfo;
          d.flags.hostRunning = a.running === true;
          if (a.definition?.id) d.definition = { ...a.definition };
          if (a.lastTurnAt) d.signals.push({ ms: fleetTime(a.lastTurnAt), source: "host", working: false });
          if (h.healthy === false) d.evidence.push({ health: "down", source: "host", at: h.checkedAt ?? null, text: `${h.label} isn't answering${h.error ? `: ${h.error}` : ""}` });
          else if (a.error) d.evidence.push({ health: "down", source: "host", at: h.checkedAt ?? null, text: a.error });
          else if (a.running === false) d.evidence.push({ health: "down", source: "host", at: h.checkedAt ?? null, text: `Stopped on ${h.label}`, stopped: true });
          if (a.vitals) d.vitals = a.vitals;
          if (h.healthy !== false && a.running !== false) d.evidence.push(...fleetVitalsEvidence(a.vitals, h.checkedAt));
        }
      }
    }
  }

  // Black 4: every agent key that called Platform Control, its owner and last call (not tied to a community).
  const seats = new Map();
  for (const s of input.seats ?? []) {
    seats.set(s.agentKey, [...(seats.get(s.agentKey) ?? []), s.businessId]);
    if (s.businessId) agentFor(s.agentKey).businessIds.add(s.businessId);
  }
  for (const link of input.links ?? []) {
    for (const k of link.agents ?? []) {
      const agent = agentFor(k.agentKey);
      named(agent, k.label);
      if (!agent.owner) agent.owner = { pubkey: link.ownerKey, email: link.ownerEmail, staff: !!link.staff };
      else { agent.owner.email ??= link.ownerEmail; agent.owner.staff ??= !!link.staff; }
      // Black 4 checked this agent key's owner when it linked: the one owner fact here nobody can type in.
      agent.linkStaff = (agent.linkStaff ?? false) || !!link.staff;
      agent.black4 = { lastCalledAt: k.lastUsedAt ?? null, ownerEmail: link.ownerEmail, linkId: link.linkId, blocked: !!k.blocked, seats: seats.get(k.agentKey) ?? [] };
      if (k.blocked) agent.identityEvidence.push({ health: "down", source: "platform", at: k.lastUsedAt ?? null, text: "Its key is blocked in Black 4" });
    }
  }

  // A host that didn't answer may run agents we would otherwise call staff by their owner alone.
  const hostsComplete = !(input.hosts ?? []).some((h) => h.healthy !== true);
  const names = input.businessNames instanceof Map ? input.businessNames : new Map();
  const businessName = (id) => names.get(id) ?? [...communities.values()].find((c) => c.business?.id === id)?.business.name ?? null;
  for (const agent of agents.values()) {
    // Only a verified owner counts: a link Black 4 checked (agent.linkStaff) or a signed owner
    // attestation the team directory checked (input.owners). A profile's owner field alone is a claim anyone can type.
    const checked = input.owners instanceof Map ? input.owners.get(agent.pubkey) : null;
    const ownerStaff = agent.linkStaff;
    const held = [...new Set([...agent.deployments.keys()].map((id) => communities.get(id)?.business?.id).filter(Boolean))];
    agent.team = fleetTeam({
      host: agent.teamHost,
      place: agent.runtime === "this-mac" || agent.runtime === "hosted" || agent.runtime === "someone-else" ? agent.runtime : null,
      businessId: agent.businessIds.size === 1 ? [...agent.businessIds][0] : null,
      owner: checked ?? (ownerStaff === undefined ? null : { staff: ownerStaff }),
      hostsComplete,
      businessName,
      communityBusiness: held.length === 1 ? { id: held[0], name: businessName(held[0]) } : null,
    });
  }
  const out = [...agents.values()].map((agent) => finishAgent(agent, now, communities));
  const byDefinition = new Map();
  for (const agent of out) {
    const defId = agent.definition?.id;
    if (!defId) continue;
    const list = byDefinition.get(defId) ?? [];
    list.push({ pubkey: agent.pubkey, name: agent.name, hostId: agent.host?.id ?? null, hostLabel: agent.host?.label ?? null,
      communities: agent.deployments.map((d) => d.communityId), definition: agent.definition });
    byDefinition.set(defId, list);
  }
  for (const agent of out) {
    const defId = agent.definition?.id;
    if (!defId) continue;
    const peers = byDefinition.get(defId) ?? [];
    if (peers.length > 1) {
      agent.definitionPeers = peers;
      if (agent.can?.deploy?.via === "host" && Array.isArray(agent.can.deploy.destinations)) {
        const covered = new Set(peers.flatMap((p) => p.communities));
        agent.can.deploy.destinations = agent.can.deploy.destinations.filter((d) => !covered.has(d.communityId));
      }
    }
  }
  for (const agent of out) {
    if (agent.retired) continue; // a retired agent doesn't make a community look busy, broken or unknown
    for (const d of agent.deployments) {
      const community = communities.get(d.communityId);
      if (!community) continue;
      community.counts.agents += 1;
      if (d.state === "working") community.counts.working += 1;
      if (d.health === "down" || d.health === "warning") community.counts.unhealthy += 1;
      if (d.health === "unknown") community.counts.unknown += 1;
    }
  }
  out.sort((a, b) => FLEET_HEALTH.indexOf(a.health) - FLEET_HEALTH.indexOf(b.health)
    || (b.lastSeen?.at ?? "").localeCompare(a.lastSeen?.at ?? "") || a.name.localeCompare(b.name));
  return {
    at: fleetIso(now),
    sources: input.sources ?? {},
    communities: [...communities.values()],
    businesses: [...names].map(([id, name]) => ({ id, name })),
    hosts: (input.hosts ?? []).map((h) => ({ id: h.id, label: h.label ?? h.id, kind: h.kind === "cloud" ? "cloud" : "hardware", healthy: h.healthy ?? null })),
    agents: out,
    attention: fleetAttention(out, input.hosts ?? [], [...communities.values()]),
    waiting: fleetWaiting(input.waiting),
  };
}

function finishAgent(agent, now, communities) {
  const black4Ms = fleetTime(agent.black4?.lastCalledAt);
  const deployments = [...agent.deployments.values()].map((d) => {
    const session = communities.get(d.communityId)?.session ?? "not-open";
    const last = d.signals.filter((s) => s.ms).sort((a, b) => b.ms - a.ms)[0] ?? null;
    const working = d.signals.some((s) => s.working && s.ms && now - s.ms < FLEET_WORKING_MS);
    const evidence = [...d.evidence, ...agent.identityEvidence];
    const expectedOn = d.flags.hostRunning || d.flags.device;
    // Only evidence from this community or its host counts here: a Black 4 call carries no community, so it can't make
    // a deployment healthy (it stays on the identity as black4.lastCalledAt).
    const lastAny = last?.ms ?? null;
    if (expectedOn && lastAny && now - lastAny > FLEET_QUIET_MS) evidence.push({ health: "warning", source: last.source, at: fleetIso(lastAny), text: `No sign of life here for ${Math.round((now - lastAny) / 3600000)} hours` });
    if (session === "offline") evidence.push({ health: "unknown", source: "buzz", at: null, text: "This community isn't connected on this computer" });
    const seen = d.flags.hostRunning || d.flags.online || working || (lastAny && now - lastAny < FLEET_QUIET_MS);
    const health = evidence.some((e) => e.health === "down") ? "down" : evidence.some((e) => e.health === "warning") ? "warning"
      : session === "offline" || !seen ? "unknown" : "ok";
    // stuck: a turn that never ended. The row says "Needs attention in <community>" and links its conversation.
    const state = evidence.some((e) => e.stopped) ? "stopped" : health === "down" ? "error" : working ? "working" : d.flags.stuck ? "stuck" : seen || last ? "idle" : "unknown";
    // Typing says where; a turn says what. The newest signal places the work, the newest with words names it.
    const placed = d.signals.filter((s) => s.where).sort((a, b) => (b.ms ?? 0) - (a.ms ?? 0));
    const where = placed[0];
    const summary = placed.find((s) => s.where.summary)?.where.summary ?? null;
    let sync = d.sync;
    if (!sync && agent.runtime === "this-mac" && agent.editable && agent.localName) {
      if (session === "live") {
        if (d.publishedName === agent.localName) sync = { state: "confirmed", text: "Profile confirmed" };
        else if (d.publishedName) sync = { state: "drift", publishedName: d.publishedName, text: `Shows "${d.publishedName}" instead of "${agent.localName}"` };
        else sync = { state: "pending", text: "Waiting for profile to publish" };
      } else if (session === "offline") {
        sync = { state: "unverified", text: "Offline — can't confirm profile" };
      } else {
        sync = { state: "unverified", text: "Open community to confirm profile" };
      }
    }
    return {
      communityId: d.communityId,
      runs: d.host ? (d.host.kind === "cloud" ? "cloud" : "machine") : agent.runtime ?? "unknown",
      host: d.host,
      member: !!d.flags.member,
      ...(d.channels != null ? { channels: d.channels } : {}),
      ...(d.status ? { status: d.status } : {}),
      ...(d.respondTo ? { respondTo: d.respondTo } : {}),
      ...(d.businessId ? { businessId: d.businessId } : {}),
      ...(d.definition ? { definition: d.definition } : {}),
      ...(d.answerChannels?.length ? { answerChannels: d.answerChannels } : {}),
      ...(sync ? { sync } : {}),
      ...(d.vitals ? { vitals: d.vitals } : {}),
      state, health,
      evidence: evidence.map(({ health: h, source, at, text, where }) => ({ health: h, source, at, text, ...(where ? { where } : {}) })),
      lastSeen: last ? { at: fleetIso(last.ms), source: last.source } : null,
      current: where ? { channelId: where.where.channelId ?? null, threadId: where.where.threadId ?? null, summary, since: fleetIso(where.ms), working } : null,
    };
  });
  // An agent seen only through Black 4 has no community yet: one placeholder deployment keeps it visible.
  const health = deployments.length ? worstHealth(deployments.map((d) => d.health)) : agent.identityEvidence.some((e) => e.health === "down") ? "down" : black4Ms && now - black4Ms < FLEET_QUIET_MS ? "ok" : "unknown";
  // The row's last seen is from communities; a Black 4 call only stands in when the agent is in none we can see.
  const lastSeens = deployments.length ? deployments.map((d) => d.lastSeen).filter(Boolean) : black4Ms ? [{ at: fleetIso(black4Ms), source: "platform" }] : [];
  const lastSeen = lastSeens.sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
  const working = deployments.filter((d) => d.state === "working" && d.current).map((d) => ({ communityId: d.communityId, ...d.current }));
  const runs = [...new Set(deployments.map((d) => d.runs))];
  // Retired: nothing runs it (no host, not this computer, not online, no turn now) and nothing has been heard from it
  // anywhere, a Black 4 call included, for 30 days. A new agent becomes active the moment it runs or speaks.
  const heard = [lastSeen?.at, agent.black4?.lastCalledAt].map(fleetTime).filter((ms) => ms != null);
  const lastHeard = heard.length ? Math.max(...heard) : null;
  const running = working.length > 0 || [...agent.deployments.values()].some((d) => d.flags.hostRunning || d.flags.device || d.flags.online);
  const retired = !running && (lastHeard == null || now - lastHeard >= FLEET_RETIRED_MS);
  return {
    pubkey: agent.pubkey,
    name: agent.name ?? `${agent.pubkey.slice(0, 8)}…`,
    picture: agent.picture,
    ...(agent.about ? { about: agent.about } : {}),
    owner: agent.owner ?? null,
    team: agent.team,
    harness: agent.harness,
    model: agent.model,
    ...(agent.definition ? { definition: agent.definition } : {}),
    ...(agent.respondTo ? { respondTo: agent.respondTo } : {}),
    ...(agent.access ? { access: agent.access } : {}),
    ...(agent.primaryHost ? { host: agent.primaryHost } : {}),
    runs: runs.length === 1 ? runs[0] : runs.length ? "mixed" : agent.runtime ?? "unknown",
    health,
    state: working.length ? "working" : deployments.some((d) => d.state === "idle") ? "idle" : deployments[0]?.state ?? (health === "ok" ? "idle" : "unknown"),
    lastSeen,
    working,
    ...(retired ? { retired: { since: lastHeard != null ? fleetIso(lastHeard) : null } } : {}),
    deployments,
    issues: agent.identityEvidence.map(({ health: h, source, at, text }) => ({ health: h, source, at, text })),
    black4: agent.black4,
    // What this computer can do for it. Edits to a Buzz agent's name, instructions, model and workspace apply in every
    // community it is in; picture, memory and Attention are per community. Machine and cloud agents deploy as one
    // key/folder per community from the same specialist definition, and edit via definition.apply across every peer.
    can: (() => {
      const hostManageable = (agent.runtime === "machine" || agent.runtime === "cloud") && !!agent.primaryHost && agent.primaryHost.healthy !== false;
      const edit = agent.editable
        ? { scope: "all-communities", via: "buzz", communities: deployments.map((d) => d.communityId) }
        : hostManageable
          ? { scope: "all-communities", via: "host", hostId: agent.primaryHost.id, communities: deployments.map((d) => d.communityId), ...(agent.definition?.id ? { definitionId: agent.definition.id } : {}) }
          : { reason: editRefusal(agent) };
      // Where it could go. For this Mac, eligibility is Buzz's to decide right before joining; only a live community
      // whose roster was read shows absence. For a machine/cloud host, Add provisions a new per-community agent from
      // the same definition via Buzz's agent creation flow.
      const deploy = agent.runtime === "this-mac" && agent.editable
        ? { via: "buzz", destinations: [...communities.values()].filter((c) => !agent.deployments.has(c.id))
          .map((c) => ({ communityId: c.id, membership: c.session === "live" && c.roster === "read" ? "absent" : "unknown" })) }
        : hostManageable
          ? { via: "host", hostId: agent.primaryHost.id, destinations: [...communities.values()].filter((c) => !agent.deployments.has(c.id))
            .map((c) => ({ communityId: c.id, membership: "absent", ...(c.business ? { businessId: c.business.id } : {}) })) }
          : { reason: deployRefusal(agent) };
      return { edit, deploy };
    })(),
  };
}

function editRefusal(agent) {
  if ((agent.runtime === "machine" || agent.runtime === "cloud") && agent.primaryHost?.healthy === false) return `${agent.primaryHost.label} isn't answering right now.`;
  if (agent.runtime === "machine") return "Runs on a Black 4 machine: edit it through that machine's agent settings.";
  if (agent.runtime === "cloud") return "Runs on a customer's cloud host: edit it through that host's agent settings.";
  if (agent.runtime === "hosted") return "Hosted agents are edited by their owner in Buzz.";
  if (agent.runtime === "someone-else") return "Runs on someone else's computer: only its owner can edit it.";
  return "This computer doesn't manage this agent.";
}
function deployRefusal(agent) {
  if ((agent.runtime === "machine" || agent.runtime === "cloud") && agent.primaryHost?.healthy === false) return `${agent.primaryHost.label} isn't answering right now.`;
  if (agent.runtime === "machine") return "Community access for this agent is managed on its Black 4 machine.";
  if (agent.runtime === "cloud") return "Community access for this agent is managed on its customer cloud host.";
  if (agent.runtime === "hosted") return "The owner manages community access for this hosted agent in Buzz.";
  return "To add this agent to a community, open Buzz on the computer that runs it.";
}

/** What needs a person, worst first: things that are broken or stuck, each once, at the level it happened.
 * An unreachable host is one issue for all its agents; an agent that can't start is one issue, not one per community;
 * a turn stuck in one community lands on that deployment with its conversation. Quiet agents aren't here: they show
 * as warnings in the fleet, not as calls on a person's time. */
function fleetAttention(agents, hosts, communities) {
  const issues = [];
  const communityNames = new Map(communities.map((c) => [c.id, c.name]));
  // Hosts Black 4 won't ask until the person approves their sign-in: one call to action, nothing called down.
  const waiting = hosts.filter((h) => h.needsApproval && h.healthy !== false);
  if (waiting.length) {
    const labels = waiting.map((h) => h.label);
    const affected = agents.filter((a) => a.deployments.some((d) => waiting.some((h) => d.host?.id === h.id))).map((a) => a.pubkey);
    issues.push({ severity: "warning", hostId: waiting[0].id, hostIds: waiting.map((h) => h.id), approval: true,
      title: labels.length === 1 ? `${labels[0]} needs your approval` : `${labels.length} hosts need your approval`,
      evidence: [{ health: "unknown", source: "host", at: waiting[0].checkedAt ?? null,
        text: `Approve your Black 4 sign-in in your browser so ${labels.length === 1 ? "it" : `${labels.join(" and ")}`} can be checked.` }],
      agents: affected, owner: null, actions: ["approve"] });
  }
  for (const h of hosts) if (h.healthy === false) {
    const affected = agents.filter((a) => a.deployments.some((d) => d.host?.id === h.id)).map((a) => a.pubkey);
    issues.push({ severity: "down", hostId: h.id, title: `${h.label} isn't answering`, evidence: [{ health: "down", source: "host", at: h.checkedAt ?? null, text: h.error ?? "Its health check failed." }],
      agents: affected, owner: null, actions: ["open-host"] });
  }
  for (const a of agents) {
    if (a.retired) continue; // an old turn that never ended isn't a call on anyone's time
    const actions = [...(a.can.edit.scope ? ["edit"] : []), "open-conversation", "open-community"];
    const identity = (a.issues ?? []).filter((e) => e.health === "down");
    if (identity.length) {
      // Its own problem (can't start, key blocked): one issue, wherever it is.
      issues.push({ severity: "down", agentPubkey: a.pubkey, communityId: a.deployments[0]?.communityId ?? null,
        communityName: a.deployments.length > 1 ? `${a.deployments.length} communities` : communityNames.get(a.deployments[0]?.communityId) ?? null,
        communityIds: a.deployments.map((d) => d.communityId), title: `${a.name}: ${identity[0].text}`, where: null, evidence: identity, owner: a.owner, actions });
      continue;
    }
    for (const d of a.deployments) {
      if (d.host && d.host.healthy === false) continue; // reported once, on its host
      const stuck = d.state === "stuck";
      if (d.health !== "down" && !stuck) continue;
      const place = communityNames.get(d.communityId) ?? d.communityId;
      const lead = d.evidence.find((e) => e.health === d.health) ?? d.evidence[0];
      issues.push({ severity: d.health === "down" ? "down" : "warning", agentPubkey: a.pubkey, communityId: d.communityId, communityName: place,
        title: `${a.name} in ${place}: ${lead?.text ?? "needs a look"}`,
        where: d.evidence.find((e) => e.where)?.where ?? (d.current?.channelId ? { channelId: d.current.channelId, threadId: d.current.threadId } : null),
        evidence: d.evidence, owner: a.owner, actions });
    }
  }
  const offline = communities.filter((c) => c.session === "offline");
  if (offline.length) issues.push({ severity: "warning", communityId: offline.length === 1 ? offline[0].id : null, communityIds: offline.map((c) => c.id),
    communityName: offline.length === 1 ? offline[0].name : `${offline.length} communities`,
    title: offline.length === 1 ? `${offline[0].name} isn't connected` : `${offline.length} communities aren't connected`,
    evidence: [{ health: "unknown", source: "buzz", at: null, text: offline.length === 1 ? "Open it in Buzz to reconnect and see its agents." : `Open ${offline.map((c) => c.name).join(", ")} in Buzz to reconnect and see their agents.` }], owner: null, actions: ["open-community"] });
  return issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "down" ? -1 : 1));
}

export { buildFleet, fleetWaiting, fleetVitalsEvidence, FLEET_CONTEXT_WARN, FLEET_LOOP_PER_HOUR, FLEET_HEALTH, FLEET_RUNS_LABEL, FLEET_QUIET_MS, FLEET_RETIRED_MS, FLEET_STUCK_MS, FLEET_WORKING_MS };
