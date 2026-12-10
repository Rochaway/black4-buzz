// ---- Fleet Command Center: UI screens --------------------------------------
// Drawn strictly with the Buzz UI kit (kit/buzz-ui.js). Zero homemade CSS or
// raw HTML controls. Consumes the FleetSnapshot contract (src/fleet/model.js).

function fleetFormatAge(ts, now = Date.now()) {
  if (typeof ts !== "number" || !Number.isFinite(ts)) return "—";
  const diff = Math.max(0, Math.round((now - ts) / 1000));
  if (diff < 15) return "now";
  if (diff < 60) return `${diff}s`;
  const mins = Math.round(diff / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h`;
  return `${Math.round(hrs / 24)}d`;
}

/** "just now", "6m ago": an age a person reads in a sentence. */
/** How long until a future time, in the same short units as an age ("3h", "2d"). */
/** Time until a reset, to the two largest units: "3d 4h", "2h 15m", "40m". */
function fleetResetIn(ts, now = Date.now()) {
  const mins = Math.max(0, Math.round((ts - now) / 60_000));
  const d = Math.floor(mins / 1440), hr = Math.floor((mins % 1440) / 60), m = mins % 60;
  return d ? `${d}d ${hr}h` : hr ? `${hr}h ${m}m` : `${m}m`;
}

function fleetUntil(ts, now = Date.now()) {
  return fleetFormatAge(now - (ts - now), now);
}

// agentctl's quota.read answers for these (Antigravity through the quota reader setup.sh installs beside agy).
const FLEET_HOST_QUOTA_PROVIDERS = ["codex", "claude", "antigravity", "grok"];
const FLEET_QUOTA_EVERY = 5 * 60_000;

function fleetAgo(ts, now = Date.now()) {
  const age = fleetFormatAge(ts, now);
  return age === "—" ? "at an unknown time" : age === "now" ? "just now" : `${age} ago`;
}

function fleetHealthLabel(health) {
  if (health === "down") return "Down";
  if (health === "warning") return "Warning";
  if (health === "ok") return "Healthy";
  return "Unknown";
}

function fleetHealthTone(health) {
  if (health === "down") return "down";
  if (health === "warning") return "warning";
  if (health === "ok") return "ok";
  return "unknown";
}

function fleetStateLabel(state) {
  if (state === "working") return "Working";
  if (state === "idle") return "Idle";
  if (state === "stuck") return "Stuck";
  if (state === "stopped") return "Stopped";
  if (state === "error") return "Not running";
  return "No signal";
}

function fleetSessionLabel(session) {
  if (session === "live") return "Connected";
  if (session === "cached") return "Catching up";
  if (session === "offline") return "Not connected";
  return "Not open on this computer";
}

function fleetSourceLabel(source) {
  if (source === "buzz") return "in Buzz";
  if (source === "host") return "from its host";
  if (source === "platform") return "Black 4 call";
  if (source === "device") return "this computer";
  return "no signal";
}

function fleetStateTone(state) {
  if (state === "working") return "working";
  if (state === "error") return "down";
  if (state === "stuck") return "warning";
  if (state === "stopped") return "stopped";
  if (state === "idle") return "ok";
  return "unknown";
}

function fleetRunsLabel(runs) {
  if (runs === "this-mac") return "This Mac";
  if (runs === "hosted") return "Hosted";
  if (runs === "machine") return "Black 4 machine";
  if (runs === "cloud") return "Customer cloud";
  if (runs === "someone-else") return "Someone else";
  return "Unknown";
}

/** Where an agent runs, as one label: its host by name ("Harbor Cloud"), else the kind of place ("This Mac"). */
function fleetRunsOn(agent) {
  return agent?.host?.label ?? (agent?.runs === "mixed" ? "Several places" : fleetRunsLabel(agent?.runs));
}

function fleetSourceTone(state) {
  if (state === "live") return "ok";
  if (state === "partial") return "warning";
  if (state === "error") return "down";
  return "unknown";
}

function fleetCommunityTone(comm) {
  if (!comm) return "unknown";
  if ((comm.counts?.unhealthy ?? 0) > 0) return "down";
  if (comm.session === "offline") return "warning";
  if (comm.session === "not-open") return "unknown";
  if ((comm.counts?.working ?? 0) > 0) return "working";
  if ((comm.counts?.agents ?? 0) > 0 && comm.counts?.unknown === comm.counts?.agents) return "unknown";
  return "ok";
}

function fleetSeverityRank(agent) {
  if (agent.health === "down") return 60;
  if (agent.health === "warning") return 50;
  if (agent.state === "error") return 45;
  if (agent.state === "working") return 40;
  if (agent.health === "unknown") return 30;
  if (agent.state === "idle") return 20;
  if (agent.state === "stopped") return 10;
  return 0;
}

const FLEET_TILE_COLORS = ["blue", "green", "purple", "amber"];
/** A community's tile color, the same everywhere it appears. */
function fleetTileColor(id) {
  return FLEET_TILE_COLORS[[...String(id)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7) % FLEET_TILE_COLORS.length];
}

/** Each provider's brand color, for its subscription meters (Grok's is black, so it follows the text color). */
const FLEET_PROVIDER_COLORS = { claude: "#D97757", codex: "#10A37F", antigravity: "#4285F4", gemini: "#4285F4", grok: "var(--text-standard)", qwen: "#615CED" };
const FLEET_SLOT_LABEL = { claude: "Claude", codex: "Codex", grok: "Grok", qwen: "Qwen", muse: "Muse", antigravity: "Antigravity", gemini: "Gemini" };
/** A harness slot as people say it: "claude" is Claude (its subscription), "claude-key" Claude API key. */
function fleetSlotLabel(slot) {
  if (typeof slot !== "string" || !slot) return "Unknown sign-in";
  const key = slot.endsWith("-key");
  const harness = key ? slot.slice(0, -4) : slot;
  return `${FLEET_SLOT_LABEL[harness] ?? harness}${key ? " API key" : ""}`;
}
function fleetTokens(n) {
  if (typeof n !== "number") return "—";
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
}
function fleetSeconds(s) {
  if (typeof s !== "number") return "—";
  return s < 90 ? `${Math.round(s)}s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;
}
/** The fullest context across an agent's deployments, with its deployment's numbers; null when none reports one. */
function fleetFullest(agent) {
  return (agent.deployments ?? []).map((d) => d.vitals?.health).filter((h) => typeof h?.context?.percent === "number")
    .sort((x, y) => y.context.percent - x.context.percent)[0] ?? null;
}
/** One deployment's last day in a line: context, refreshes, turns, limits, and who shares its sign-in. Null when the
 * host sent nothing; a number the harness never reports is left out, never shown as 0. */
function fleetVitalsLine(vitals) {
  const h = vitals?.health;
  const seat = vitals?.seat;
  const parts = [];
  if (typeof h?.context?.percent === "number") {
    // The same denominator agentctl used: where it compacts, or its window when that is smaller.
    const limit = [h.context.compactAt, h.context.window].filter((n) => typeof n === "number" && n > 0);
    parts.push(`context ${Math.round(h.context.percent)}% (${fleetTokens(h.context.used)}${limit.length ? ` of ${fleetTokens(Math.min(...limit))}` : ""})`);
  }
  if (h?.compactions) parts.push(fleetPlural(h.compactions, "compaction", "compactions"));
  if (h?.restarts) parts.push(fleetPlural(h.restarts, "restart", "restarts"));
  if (typeof h?.turns === "number") {
    const times = [typeof h.medianTurnSeconds === "number" ? `typical ${fleetSeconds(h.medianTurnSeconds)}` : null,
      typeof h.maxTurnSeconds === "number" ? `longest ${fleetSeconds(h.maxTurnSeconds)}` : null].filter(Boolean);
    parts.push(`${fleetPlural(h.turns, "turn", "turns")}${times.length ? ` (${times.join(", ")})` : ""}`);
  }
  if (h?.rateLimited) parts.push(`rate limited ${h.rateLimited}×`);
  if (h?.errors) parts.push(fleetPlural(h.errors, "error", "errors"));
  if (h?.relayLost) parts.push(`relay dropped ${h.relayLost}×`);
  if (h?.relayDenied) parts.push(`relay refused it ${h.relayDenied}×`);
  const shared = typeof seat?.agents === "number" && seat.agents > 1 ? `${fleetSlotLabel(seat.slot)} sign-in shared by ${seat.agents} agents here` : null;
  if (!parts.length) return shared;
  return `Last 24h: ${parts.join(" · ")}${shared ? ` · ${shared}` : ""}`;
}
/** The credential slot is scoped to the machine that reports it. */
const fleetSeatKey = (host, seat) => (host?.id && seat?.owner && seat?.slot ? JSON.stringify([host.id, seat.owner, seat.slot]) : "unknown-seat");
/**
 * Agents by their configured host sign-in. An agent whose copies use several slots is in each group.
 * The unknown group always goes last.
 */
function fleetSeatGroups(agents) {
  const groups = new Map();
  for (const agent of agents) {
    const bySeat = new Map();
    for (const d of agent.deployments ?? []) {
      const key = fleetSeatKey(d.host, d.vitals?.seat);
      if (!bySeat.has(key)) bySeat.set(key, []);
      bySeat.get(key).push(d);
    }
    if (!bySeat.size) bySeat.set("unknown-seat", []);
    for (const [key, deployments] of bySeat) {
      let g = groups.get(key);
      if (!g) {
        const seat = deployments[0]?.vitals?.seat;
        const host = deployments[0]?.host;
        g = { id: key, label: key === "unknown-seat" ? "Sign-in not reported" : `${fleetSlotLabel(seat.slot)} · ${host.label ?? host.id} · ${seat.owner}`,
          agents: [], copies: new Set(), working: new Set(), limited: new Set() };
        groups.set(key, g);
      }
      g.agents.push(agent);
      for (const d of deployments) {
        const copy = `${d.agentPubkey ?? agent.pubkey}@${d.host?.id ?? ""}`;
        g.copies.add(copy);
        if (d.state === "working") g.working.add(copy);
        if ((d.vitals?.health?.lastHour?.rateLimited ?? 0) > 0) g.limited.add(copy);
      }
    }
  }
  return [...groups.values()].map((g) => {
    if (g.id === "unknown-seat") return { id: g.id, label: g.label, tone: "unknown", meta: "Runs where Black 4 can't see its sign-in", agents: g.agents };
    const meta = [g.copies.size > g.agents.length ? `${g.copies.size} copies` : null, g.working.size ? `${g.working.size} working now` : null,
      g.limited.size ? `${g.limited.size} rate limited in the last hour` : null].filter(Boolean).join(" · ");
    return { id: g.id, label: g.label, tone: g.limited.size ? "warning" : "ok", meta, agents: g.agents, load: g.copies.size };
  }).sort((x, y) => (x.id === "unknown-seat") - (y.id === "unknown-seat") || (y.load ?? 0) - (x.load ?? 0) || x.label.localeCompare(y.label));
}
/** An agent's compactions in the last day: each process once, however many communities it serves; copies add up. */
function fleetAgentCompactions(agent) {
  const seen = new Map();
  for (const d of agent.deployments ?? []) {
    const n = d.vitals?.health?.compactions;
    if (typeof n === "number") seen.set(`${d.agentPubkey ?? agent.pubkey}@${d.host?.id ?? ""}`, n);
  }
  return [...seen.values()].reduce((sum, n) => sum + n, 0);
}
/** A row's description with its health line under it, when the host sent one. */
function fleetWithVitals(h, Fragment, text, vitals) {
  const line = fleetVitalsLine(vitals);
  if (!line) return text;
  return text ? h(Fragment, null, text, h("br"), line) : line;
}
function fleetShortKey(pubkey) {
  const s = String(pubkey ?? "");
  return s.length > 12 ? `${s.slice(0, 8)}…${s.slice(-4)}` : s || "—";
}

function fleetMatchesQuery(text, query) {
  if (!query) return true;
  return String(text ?? "").toLowerCase().includes(query);
}

const FLEET_HEALTH_RANK = { down: 0, warning: 1, unknown: 2, ok: 3 };

/** What kind of conversation waits, in Activity's words. */
function fleetKindLabel(kind) {
  if (kind === "dm") return "DM";
  if (kind === "mention") return "Mention";
  if (kind === "thread") return "Thread reply";
  return "Marked unread";
}
function fleetKindTone(kind) {
  if (kind === "dm") return "working";
  if (kind === "mention") return "warning";
  if (kind === "thread") return "ok";
  return "unknown";
}
/** A message preview as one or two lines: whitespace folded, cut at a word before `max` characters. */
function fleetPreviewText(text, max = 110) {
  const folded = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!folded) return "(no text)";
  if (folded.length <= max) return folded;
  const cut = folded.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).trimEnd()}…`;
}
/** "2 communities aren't connected, so their messages aren't counted here": what Waiting on you couldn't read. */
function fleetWaitingNote(notCounted = []) {
  const count = (reason) => notCounted.filter((c) => c.reason === reason).length;
  const phrase = (n, state) => n ? `${n} ${n === 1 ? "community" : "communities"} ${n === 1 ? "isn't" : "aren't"} ${state}, so ${n === 1 ? "its" : "their"} messages aren't counted here` : null;
  const unreadable = count("unreadable");
  return [phrase(count("not-connected"), "connected"), phrase(count("not-open"), "open on this computer"),
    unreadable ? `${unreadable} ${unreadable === 1 ? "community doesn't" : "communities don't"} share what's unread with plugins, so ${unreadable === 1 ? "its" : "their"} messages aren't counted here` : null]
    .filter(Boolean).join("; ") || null;
}

const fleetPlural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** The Waiting on you header: "7 unread conversations across 3 communities", or what a filter shows. */
function fleetWaitingCount(items = [], shown = items, { scopeId = null, scopeName = null, filtered = false, unavailable = false } = {}) {
  if (scopeId && unavailable) return `Unread in ${scopeName ?? "this community"} can't be counted here`;
  if (!items.length) return "No unread conversations";
  if (scopeId) {
    const inScope = items.filter((i) => i.communityId === scopeId).length;
    return filtered && shown.length !== inScope
      ? `Showing ${shown.length} of ${fleetPlural(inScope, "unread conversation", "unread conversations")} in ${scopeName}`
      : `${fleetPlural(shown.length, "unread conversation", "unread conversations")} in ${scopeName}`;
  }
  if (filtered && shown.length !== items.length) return `Showing ${shown.length} of ${fleetPlural(items.length, "unread conversation", "unread conversations")}`;
  const communities = new Set(items.map((i) => i.communityId)).size;
  return `${fleetPlural(items.length, "unread conversation", "unread conversations")} across ${fleetPlural(communities, "community", "communities")}`;
}
/** Why a community's unread can't be read here, in a few words for the rail. */
function fleetUnavailableReason(reason) {
  return reason === "not-connected" ? "Not connected" : reason === "not-open" ? "Not open on this computer" : "Doesn't share unread with plugins";
}
/** The rail's count for one community on Waiting on you: "3 unread", or "Unavailable" when its unread can't be read. */
function fleetWaitingRailCount(waiting, communityId) {
  if ((waiting?.notCounted ?? []).some((c) => c.id === communityId)) return "Unavailable";
  return `${(waiting?.items ?? []).filter((i) => i.communityId === communityId).length} unread`;
}

/** Where each issue happened, as "agent@community": an agent stuck in Bravo doesn't put Alpha on the Needs you list. */
function fleetIssuePlaces(attention = []) {
  const at = new Set();
  for (const i of attention ?? []) {
    const who = i.agentPubkey ? [i.agentPubkey] : i.agents ?? [];
    const where = i.communityIds ?? (i.communityId ? [i.communityId] : []);
    for (const p of who) for (const c of where) at.add(`${p}@${c}`);
  }
  return at;
}
/** A community tile's badge. Down and warnings are counted apart, and a deployment with no reading keeps the tile off
 * green: "All quiet" only when every listed deployment reads healthy. `rows` are { agent, d } for that community. */
function fleetTileStatus(c, rows) {
  const down = rows.filter((r) => r.d.health === "down").length;
  const warn = rows.filter((r) => r.d.health === "warning").length;
  const unknown = rows.filter((r) => r.d.health === "unknown").length;
  const working = rows.filter((r) => r.d.health === "ok" && r.d.state === "working").length;
  if (down) return { tone: "down", text: `${down} down${warn ? ` · ${warn} warning${warn === 1 ? "" : "s"}` : ""}` };
  if (warn) return { tone: "warning", text: `${warn} warning${warn === 1 ? "" : "s"}` };
  if (c.session === "offline") return { tone: "warning", text: "Not connected" };
  if (c.session === "not-open" && !rows.length) return { tone: "unknown", text: "Not open here" };
  if (!rows.length) return { tone: "unknown", text: "No agents" };
  if (unknown === rows.length) return { tone: "unknown", text: "No signal" };
  if (unknown) return { tone: "unknown", text: `${unknown} not checked yet` };
  if (working) return { tone: "working", text: `${working} working` };
  return { tone: "ok", text: "All quiet" };
}
/** A tile's headline: who needs a look and why, worst first; else who is working on what. */
function fleetTileHeadline(rows) {
  const worst = rows.filter((r) => r.d.health === "down" || r.d.health === "warning");
  if (!worst.length) {
    const busy = rows.find((r) => r.d.health === "ok" && r.d.state === "working");
    return busy ? `${busy.agent.name}: ${busy.d.current?.summary ?? "Working"}` : null;
  }
  const [first] = worst;
  const why = first.d.evidence?.find((e) => e.health === first.d.health)?.text ?? (first.d.health === "down" ? "Down" : "Needs a look");
  return `${first.agent.name}: ${why}${worst.length > 1 ? ` (+${worst.length - 1} more)` : ""}`;
}

/** "2 Northwind agents · 3 Black 4 staff": a community's agents by team, customers first. */
function fleetTeamCounts(teams) {
  const groups = new Map();
  for (const team of teams) {
    const key = fleetTeamKey(team);
    if (!groups.has(key)) groups.set(key, { team, n: 0 });
    groups.get(key).n += 1;
  }
  return [...groups.values()].sort((x, y) => fleetTeamRank(x.team) - fleetTeamRank(y.team))
    .map(({ team, n }) => team?.kind === "staff" ? `${n} Black 4 staff` : team?.kind === "unconfirmed" ? `${n} team unconfirmed`
      : `${n} ${n === 1 ? fleetTeamLabel(team) : fleetTeamHeading(team)}`).join(" · ");
}

/** The model's fleet (ISO times, health per deployment) as the screens read it: times in ms, each agent with its
 * deployments named, the conversation it's working in, and reasons that say which community they're from. */
function fleetView(fleet) {
  if (!fleet) return null;
  const ms = (v) => { const t = typeof v === "number" ? v : Date.parse(v ?? ""); return Number.isFinite(t) ? t : null; };
  const names = new Map((fleet.communities ?? []).map((c) => [c.id, c.name]));
  const agents = (fleet.agents ?? []).map((a) => {
    const identity = new Set((a.issues ?? []).map((e) => e.text));
    const deployments = (a.deployments ?? []).map((d) => ({
      ...d,
      name: names.get(d.communityId) ?? d.communityId,
      lastSeen: d.lastSeen ? { ...d.lastSeen, at: ms(d.lastSeen.at) } : null,
      host: d.host ? { ...d.host, checkedAt: ms(d.host.checkedAt) } : null,
      current: d.current ? { ...d.current, since: ms(d.current.since) } : null,
    })).sort((x, y) => (FLEET_HEALTH_RANK[x.health] ?? 2) - (FLEET_HEALTH_RANK[y.health] ?? 2) || (x.state === "working" ? -1 : 0) - (y.state === "working" ? -1 : 0));
    const busy = deployments.find((d) => d.state === "working" && d.current) ?? deployments.find((d) => d.current?.channelId);
    const reasons = [...new Set([
      ...deployments.flatMap((d) => d.evidence.filter((e) => (e.health === "down" || e.health === "warning") && !identity.has(e.text)).map((e) => `${d.name}: ${e.text}`)),
      ...(a.issues ?? []).filter((e) => e.health === "down" || e.health === "warning").map((e) => e.text),
    ])];
    return {
      ...a,
      deployments,
      communities: deployments.map((d) => ({ id: d.communityId, health: d.health, state: d.state })),
      current: busy ? { communityId: busy.communityId, channelId: busy.current.channelId, threadId: busy.current.threadId, summary: busy.current.summary, since: busy.current.since, working: busy.state === "working" } : null,
      reasons,
      host: deployments.find((d) => d.host)?.host ?? null,
      lastSeen: a.lastSeen ? { ...a.lastSeen, at: ms(a.lastSeen.at) } : null,
      black4: a.black4 ? { ...a.black4, lastCalledAt: ms(a.black4.lastCalledAt) } : null,
    };
  });
  const merged = fleetMergeCopies(agents);
  const byKey = new Map(merged.flatMap((a) => (a.copies ?? [a]).map((c) => [c.pubkey, a])));
  const lead = (pubkey) => byKey.get(pubkey)?.pubkey ?? pubkey;
  const attention = (fleet.attention ?? []).map((raw, i) => {
    // An issue names the copy it happened to; the screens show that copy's agent, one row for all its copies.
    const issue = { ...raw, ...(raw.agentPubkey ? { agentPubkey: lead(raw.agentPubkey) } : {}), ...(raw.agents ? { agents: [...new Set(raw.agents.map(lead))] } : {}) };
    const agent = issue.agentPubkey ? byKey.get(issue.agentPubkey) : null;
    const place = issue.communityName ?? names.get(issue.communityId) ?? null;
    const first = issue.evidence?.find((e) => e.health === issue.severity) ?? issue.evidence?.[0];
    return {
      ...issue,
      id: `${issue.hostId ?? ""}:${issue.agentPubkey ?? ""}:${issue.communityId ?? ""}:${i}`,
      // The card's first line names who and where; the second says what.
      title: agent ? `${agent.name}${place ? ` in ${place}` : ""}` : issue.title,
      detail: agent ? first?.text ?? issue.title : first?.text ?? null,
      jump: issue.communityId ? { communityId: issue.communityId, ...(issue.where?.channelId ? issue.where : {}) } : null,
    };
  });
  const sources = Object.fromEntries(Object.entries(fleet.sources ?? {}).map(([k, v]) => [k, { ...v, at: ms(v?.at) }]));
  const waiting = { items: (fleet.waiting?.items ?? []).map((item) => ({ ...item, createdAt: ms(item.createdAt) })), notCounted: fleet.waiting?.notCounted ?? [] };
  return { ...fleet, at: ms(fleet.at), agents: merged, attention, sources, waiting };
}

/** One agent, many communities: copies made from the same definition (one key and folder per community) read as one
 * row. Each deployment keeps the pubkey of the copy that serves it; the row's health is the worst copy's. The lead is
 * the original (its pubkey names the definition) so edits and Add go through it; the rest are listed in `copies`. */
function fleetMergeCopies(agents) {
  const groups = new Map();
  const order = [];
  for (const a of agents) {
    const id = a.definition?.id;
    if (!id) { order.push(a); continue; }
    if (!groups.has(id)) { groups.set(id, []); order.push({ group: id }); }
    groups.get(id).push(a);
  }
  return order.map((item) => {
    if (!item.group) return item;
    const list = groups.get(item.group);
    if (list.length === 1) return list[0];
    const original = list.find((a) => item.group === `def-${a.pubkey.slice(0, 12)}`);
    const lead = original ?? [...list].sort((x, y) => (y.can?.edit?.scope ? 1 : 0) - (x.can?.edit?.scope ? 1 : 0) || x.pubkey.localeCompare(y.pubkey))[0];
    const copies = [lead, ...list.filter((a) => a !== lead)];
    const deployments = copies.flatMap((a) => (a.deployments ?? []).map((d) => ({ ...d, agentPubkey: a.pubkey })))
      .sort((x, y) => (FLEET_HEALTH_RANK[x.health] ?? 2) - (FLEET_HEALTH_RANK[y.health] ?? 2) || (x.state === "working" ? -1 : 0) - (y.state === "working" ? -1 : 0));
    const health = copies.map((a) => a.health).sort((x, y) => (FLEET_HEALTH_RANK[x] ?? 2) - (FLEET_HEALTH_RANK[y] ?? 2))[0] ?? lead.health;
    const lastSeen = copies.map((a) => a.lastSeen).filter((l) => l?.at != null).sort((x, y) => y.at - x.at)[0] ?? null;
    const working = copies.flatMap((a) => a.working ?? []);
    const covered = new Set(deployments.map((d) => d.communityId));
    const deploy = lead.can?.deploy?.destinations
      ? { ...lead.can.deploy, destinations: lead.can.deploy.destinations.filter((d) => !covered.has(d.communityId)) }
      : lead.can?.deploy;
    const retired = copies.every((a) => a.retired) ? lead.retired : undefined;
    const row = {
      ...lead,
      copies: copies.map((a) => ({ pubkey: a.pubkey, name: a.name, host: a.host ?? null, health: a.health, communities: (a.deployments ?? []).map((d) => d.communityId) })),
      deployments,
      communities: deployments.map((d) => ({ id: d.communityId, health: d.health, state: d.state })),
      health,
      state: copies.some((a) => a.state === "working") ? "working" : copies.some((a) => a.state === "idle") ? "idle" : lead.state,
      lastSeen,
      working,
      current: copies.find((a) => a.current?.working)?.current ?? copies.find((a) => a.current)?.current ?? null,
      reasons: [...new Set(copies.flatMap((a) => a.reasons ?? []))],
      issues: copies.flatMap((a) => a.issues ?? []),
      can: { ...lead.can, deploy },
    };
    if (retired) row.retired = retired; else delete row.retired;
    return row;
  });
}

/** Command Center screens over a fleet snapshot store. */
function fleetScreens(React, store, bridge) {
  const h = React.createElement;
  const Fragment = React.Fragment;
  const ui = buzzUi(React);
  const {
    Page, PanelHeader, PanelBody, Subview, Toolbar, SearchField, Pill, Button, IconButton, Badge,
    Group, Row, Stack, Actions, CountBadge, ChipRow, Avatar, Notice, Failure, Input, TextField,
    EmptyState, Skeleton, Lines, Line, Strong, Caption, Value, Alert,
    StatusDot, StatusBadge, Menu, QuotaMeter, QuotaMeters, Kbd, ActivityStrip, AttentionLane, DataTable, CommandPalette, CommandWorkspace, RailRow,
    AvatarStack, Tabs, AvatarCell, SwitchRow, LeftMeter, LogoTile, IconLabel, ListSection, ListRow, ToneText, CenteredScroll, InitialTile, DotLabel,
    Columns, InfoCard, FilterPills, Disclosure, Accordion, Pre, Chip, SectionTitle,
  } = ui;

  /** A provider's own mark; a letter when we carry no mark. */
  function ProviderMark({ provider, size = 20 }) {
    const src = FLEET_PROVIDER_LOGOS[provider];
    return src ? h(LogoTile, { src, size }) : h(Avatar, { name: fleetSlotLabel(provider), size: "tiny", shape: "squircle" });
  }

  /** The team beside an agent's name, the same words on every Black 4 screen. */
  function FleetTeamBadge({ team, sender = false }) {
    return h(StatusBadge, { tone: fleetTeamTone(team), title: team?.why ?? "Black 4 can't confirm whose computer runs it" }, sender ? fleetSenderTeamLabel(team) : fleetTeamLabel(team));
  }

  function useFleetStore() {
    const [, setTick] = React.useState(0);
    React.useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
    return store.snapshot();
  }

  function QuotaWindows({ windows, now, compact = false }) {
    return h(QuotaMeters, null, ...windows.map(window => {
      const state = fleetQuotaWindowState(window, now);
      const resetMs = fleetMs(window.resetsAt);
      const reset = !resetMs ? "Reset unavailable" : resetMs <= now ? "Reset since reading"
        : compact ? (fleetUntil(resetMs, now) === "now" ? "Resets now" : `Resets in ${fleetUntil(resetMs, now)}`) : `Resets ${new Date(resetMs).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`;
      const source = state === "Provider" ? (compact ? null : `Read ${fleetAgo(fleetMs(window.observedAt), now)}`)
        : state === "Reset passed" ? null : `${state} ${fleetAgo(fleetMs(window.observedAt), now)}`;
      return h(QuotaMeter, { key: window.id, label: window.label, percent: window.remainingPercent, muted: state !== "Provider",
        detail: [reset, source].filter(Boolean).join(" · ") });
    }));
  }

  function SubscriptionAccountPanel({ account, linkable, now, canSave, close, onSave, knownAgents, openAgent }) {
    const [provider, setProvider] = React.useState(account?.provider ?? "codex");
    const [label, setLabel] = React.useState(account?.record?.label ?? "");
    const [payer, setPayer] = React.useState(account?.payer ?? "");
    const [sourceKeys, setSourceKeys] = React.useState(account?.record?.sourceKeys ?? []);
    const [windowId, setWindowId] = React.useState("");
    const [windowLabel, setWindowLabel] = React.useState("");
    const [percent, setPercent] = React.useState("");
    const [reset, setReset] = React.useState("");
    const [pending, setPending] = React.useState(false);
    const [error, setError] = React.useState(null);
    const record = account?.record;
    const ownSources = (account?.sources ?? []).filter(source => source.id !== "this-device" && !source.quota?.accountKey);
    const needsSharedId = account?.sources.some(source => source.id === "this-device") && !FLEET_KEY.test(account.id);
    const sources = [...new Map([...ownSources, ...linkable].map(source => [source.key, source])).values()].filter(source => source.provider === provider);
    const manualWindows = record?.manualQuota?.windows ?? [];
    const editingWindow = Boolean(windowLabel.trim() || percent !== "" || reset);
    function selectWindow(id) {
      const previous = manualWindows.find(window => window.id === id);
      setWindowId(id);
      setWindowLabel(previous?.label ?? "");
      setPercent(previous ? String(previous.remainingPercent) : "");
      const date = previous?.resetsAt && new Date(previous.resetsAt);
      setReset(date ? new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");
    }
    async function submit(event) {
      event.preventDefault();
      if (!label.trim() || pending) return;
      const value = Number(percent);
      const resetTime = reset ? Date.parse(reset) : null;
      if (editingWindow && (!windowLabel.trim() || !percent.trim() || !Number.isFinite(value) || value < 0 || value > 100 || (reset && !Number.isFinite(resetTime)))) {
        setError("Enter a window name, a percent from 0 to 100 and a valid reset time.");
        return;
      }
      if (editingWindow && !windowId && manualWindows.length >= 24) { setError("Select an existing window to update."); return; }
      const accountKey = FLEET_KEY.test(account?.id ?? "") ? account.id
        : Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
      const observedAt = new Date().toISOString();
      const id = windowId || `manual/${crypto.randomUUID()}`;
      const manualQuota = editingWindow ? { observedAt, windows: [
        ...manualWindows.filter(window => window.id !== id).map(window => ({ ...window, observedAt: window.observedAt ?? record.manualQuota.observedAt })),
        { id, label: windowLabel.trim(), remainingPercent: value, resetsAt: resetTime === null ? null : new Date(resetTime).toISOString(), observedAt },
      ] } : record?.manualQuota ?? null;
      setPending(true);
      setError(null);
      try { await onSave({ accountKey, provider, label: label.trim(), payer: payer.trim() || null,
        sourceKeys: [...new Set([...sourceKeys, ...(!record ? ownSources.map(source => source.key) : [])])], manualQuota }); }
      catch (cause) { setError(fleetText(cause)); }
      finally { setPending(false); }
    }
    return h(Subview, { header: h(PanelHeader, {
      title: account?.label ?? "Add subscription",
      actions: h(IconButton, { label: "Close subscription", glyph: "x", onClick: close }),
    }) }, h(PanelBody, null,
      account?.windows.length ? h(QuotaWindows, { windows: account.windows, now }) : account ? Caption("Quota unavailable") : null,
      account?.rows.length ? h(Group, null, ...account.rows.map(row => h(Row, { key: row.id,
        title: row.name, description: [row.location, row.model, ...row.companies].filter(Boolean).join(" · "),
        trailing: h(Actions, null,
          Caption(row.live ? [row.turns == null ? null : `${row.turns} turns`, row.tokens == null ? null : `${fleetTokens(row.tokens)} tokens`].filter(Boolean).join(" · ") || "Usage unavailable" : "Awaiting a report"),
          knownAgents.has(row.pubkey) ? h(IconButton, { label: `Open ${row.name}`, glyph: "external", onClick: () => openAgent(row.pubkey) }) : null),
      }))) : null,
      needsSharedId && canSave ? Caption("Share this device to link this sign-in to a fleet subscription.") : null,
      canSave && !needsSharedId ? h(Stack, { as: "form", gap: 2, onSubmit: submit },
        !account ? h(Pill, { value: provider, onChange: setProvider, label: "Provider", options: FLEET_QUOTA_PROVIDERS.map(id => ({ id, label: fleetSlotLabel(id) })) }) : null,
        h(Input, { value: label, onChange: event => setLabel(event.target.value), maxLength: 80, "aria-label": "Subscription name", placeholder: "Subscription name", required: true }),
        h(Input, { value: payer, onChange: event => setPayer(event.target.value), maxLength: 80, "aria-label": "Paying company", placeholder: "Paying company" }),
        sources.length ? h(Group, null, ...sources.map(source => h(Row, { key: source.key, title: source.location, description: source.owner,
          trailing: h(Button, { type: "button", size: "sm", variant: "outline", disabled: !record && ownSources.includes(source),
            onClick: () => setSourceKeys(keys => keys.includes(source.key) ? keys.filter(key => key !== source.key) : [...keys, source.key]) },
          sourceKeys.includes(source.key) || (!record && ownSources.includes(source)) ? "Linked" : "Link sign-in"),
        }))) : null,
        h(Pill, { value: windowId, onChange: selectWindow, label: "Manual quota window",
          options: [{ id: "", label: "Add manual quota window" }, ...manualWindows.map(window => ({ id: window.id, label: window.label }))] }),
        h(Input, { value: windowLabel, onChange: event => setWindowLabel(event.target.value), maxLength: 120, "aria-label": "Window name", placeholder: "Window name, e.g. Weekly" }),
        h(Input, { value: percent, onChange: event => setPercent(event.target.value), type: "number", min: 0, max: 100, step: "any", "aria-label": "Percent remaining", placeholder: "Percent remaining" }),
        Caption("Reset time in your device’s time zone"),
        h(Input, { value: reset, onChange: event => setReset(event.target.value), type: "datetime-local", "aria-label": "Reset time" }),
        error ? Alert(error) : null,
        h(Actions, null, h(Button, { type: "submit", size: "sm", variant: "prominent", disabled: pending || !label.trim() }, "Save subscription"))) : null));
  }

  function useSubscriptionUsage({ active, inventory, agents, communities, now, approve, busy, viewTabs, openAgent, openTab }) {
    const [query, setQuery] = React.useState("");
    const [deviceOpen, setDeviceOpen] = React.useState(false);
    const [selected, setSelected] = React.useState(null);
    const [expanded, setExpanded] = React.useState(() => new Set());
    const [hostQuotas, setHostQuotas] = React.useState({});
    const [refreshingQuotas, setRefreshingQuotas] = React.useState(false);
    const [quotaRead, setQuotaRead] = React.useState(null);
    const refreshNow = React.useRef(null);
    const deviceReporting = bridge.deviceReporting;
    const [sharing, setSharing] = React.useState(() => deviceReporting?.snapshot());
    const [devices, setDevices] = React.useState(null);
    const [readFailed, setReadFailed] = React.useState(false);
    const [deviceName, setDeviceName] = React.useState("");
    const [saving, setSaving] = React.useState(false);
    const [saveError, setSaveError] = React.useState(null);
    React.useEffect(() => deviceReporting?.subscribe(() => setSharing(deviceReporting.snapshot())), [deviceReporting]);
    React.useEffect(() => {
      if (!active || !sharing?.available) return;
      let mounted = true;
      let pending = false;
      async function read() {
        if (pending) return;
        pending = true;
        try {
          const result = await deviceReporting.list();
          if (mounted) { setDevices(result); setReadFailed(!result); }
        } catch { if (mounted) setReadFailed(true); }
        finally { pending = false; }
      }
      void read();
      const timer = setInterval(read, FLEET_SLOW_MS);
      return () => { mounted = false; clearInterval(timer); };
    }, [active, deviceReporting, sharing?.available, sharing?.prefs?.id, sharing?.prefs?.enabled]);
    const online = new Set((inventory?.hosts ?? []).filter(host => host.live).map(host => host.id));
    const readKeys = [...new Set((inventory?.rows ?? [])
      .filter(row => row.quotaSource && online.has(row.locationId) && FLEET_HOST_QUOTA_PROVIDERS.includes(row.provider))
      .map(row => row.quotaSource))].sort();
    const readSignature = JSON.stringify(readKeys);
    // Opening the tab is the person's request for quota: show what the hosts last read at once, then ask the providers
    // (each host answers from its own reading when it is under five minutes old), and again every few minutes while open.
    React.useEffect(() => {
      if (!active) return;
      let mounted = true;
      const cachedSources = JSON.parse(readSignature);
      async function readCached() {
        if (!bridge.readHostQuota) return;
        for (let index = 0; mounted && index < cachedSources.length; index += 4) {
          const batch = await Promise.allSettled(cachedSources.slice(index, index + 4).map(async key => {
            const [, id, owner, provider] = JSON.parse(key);
            return [key, (await bridge.readHostQuota(id, owner, provider, true))?.quota ?? null];
          }));
          if (!mounted) return;
          setHostQuotas(previous => {
            const next = { ...previous };
            for (const result of batch) {
              if (result.status !== "fulfilled") continue;
              const [key, quota] = result.value;
              if (quota && fleetMs(quota.observedAt) > fleetMs(next[key]?.observedAt)) next[key] = quota;
            }
            return next;
          });
        }
      }
      void readCached().then(() => { if (mounted) void refreshNow.current?.(); });
      const timer = setInterval(() => void refreshNow.current?.(), FLEET_QUOTA_EVERY);
      return () => { mounted = false; clearInterval(timer); };
    }, [active, readSignature]);
    if (!active) return null;
    async function changeSharing(label) {
      setSaving(true);
      setSaveError(null);
      try { await deviceReporting.set(label); }
      catch (error) { setSaveError(fleetText(error)); }
      finally { setSaving(false); }
    }
    const rows = [...(inventory?.rows ?? []), ...fleetSharedSubscriptionRows(sharing?.available ? devices?.devices : [], sharing?.prefs?.id, now)];
    const knownAgents = new Set(agents.map(agent => agent.pubkey));
    const hosts = inventory?.hosts ?? [];
    const localId = sharing?.prefs?.enabled
      ? devices?.devices?.find(device => device.ownDeviceId === sharing.prefs.id)?.id ?? "this-device" : "this-device";
    const accounts = fleetQuotaAccounts({ rows, devices: devices?.devices, localId, local: bridge.readLocalQuotas?.(), hosted: hostQuotas, records: devices?.accounts });
    const selectedAccount = accounts.find(account => account.id === selected);
    const canSaveAccounts = Boolean(bridge.canSaveSubscriptionAccount?.());
    async function refreshQuotas() {
      if (refreshNow.busy) return;
      refreshNow.busy = true;
      setRefreshingQuotas(true);
      const local = [...new Set(accounts.flatMap(account => account.sources)
        .filter(source => source.kind === "device" && source.id === localId).map(source => source.provider))];
      const checks = readKeys.map(key => async () => {
        const [, id, owner, provider] = JSON.parse(key);
        const reply = await bridge.readHostQuota?.(id, owner, provider, false);
        if (!reply?.quota) return 0;
        setHostQuotas(previous => ({ ...previous, [key]: reply.quota }));
        return 1;
      });
      try {
        const eligible = local.filter(provider => ["codex", "claude", "antigravity", "grok"].includes(provider));
        const localCheck = Promise.resolve().then(() => eligible.length ? bridge.refreshLocalQuotas?.(eligible) : []).catch(() => []);
        for (let index = 0; index < checks.length; index += 4) await Promise.allSettled(checks.slice(index, index + 4).map(check => check()));
        await localCheck;
        setQuotaRead(Date.now());
      } finally { refreshNow.busy = false; setRefreshingQuotas(false); }
    }
    refreshNow.current = refreshQuotas;
    async function saveAccount(input) {
      const saved = await bridge.saveSubscriptionAccount(input);
      if (!saved?.accountKey) throw new Error("Black 4 didn’t confirm the subscription.");
      setDevices(previous => ({ ...previous, accounts: [...(previous?.accounts ?? []).filter(record => record.accountKey !== saved.accountKey), saved] }));
      setSelected(saved.accountKey);
    }
    const toggle = id => setExpanded(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    const openDetails = id => { setDeviceOpen(false); setSelected(id); };
    const search = query.trim().toLowerCase();
    const visible = accounts.map(account => ({ account, usage: fleetAccountAgents(account), lowest: fleetAccountLowest(account, now) }))
      .filter(({ account }) => fleetMatchesQuery([account.label, account.payer, account.plan, fleetSlotLabel(account.provider), ...account.locations,
        ...account.rows.map(row => row.name)].filter(Boolean).join(" "), search))
      .sort((a, b) => (a.lowest?.remainingPercent ?? 101) - (b.lowest?.remainingPercent ?? 101)
        || b.usage.agents.length - a.usage.agents.length || a.account.label.localeCompare(b.account.label));
    const noReading = account => account.provider === "qwen" ? "Untrackable"
      : account.provider === "muse" ? "No meter"
      : refreshingQuotas ? "Reading…" : "No reading yet";
    // The window closest to running out is the subscription's state: fresh readings first, else the latest stale one.
    const binding = account => fleetAccountLowest(account, now)
      ?? account.windows.reduce((low, window) => !low || window.remainingPercent < low.remainingPercent ? window : low, null);
    const resetText = window => {
      const reset = fleetMs(window?.resetsAt);
      return !reset ? null : reset <= now ? "Reset since reading" : fleetResetIn(reset, now);
    };
    const rowsOf = ({ account, usage, lowest }) => [
      { id: account.id, kind: "account", account, usage, lowest },
      ...(expanded.has(account.id) ? usage.agents.map(agent => ({ id: JSON.stringify([account.id, agent.id]), kind: "agent", account, agent })) : []),
    ];
    // One section per provider, each provider once: the provider closest to running out first (Joey, 2026-12-08).
    const byProvider = new Map();
    for (const entry of visible) byProvider.set(entry.account.provider, [...(byProvider.get(entry.account.provider) ?? []), entry]);
    const groups = [...byProvider.entries()].map(([provider, entries]) => ({
      id: provider, count: entries.length,
      label: h(IconLabel, { icon: h(ProviderMark, { provider }) }, fleetSlotLabel(provider)),
      rows: entries.flatMap(rowsOf),
    }));
    const tableRows = groups.flatMap(group => group.rows);
    const lowestEntry = visible.find(entry => entry.lowest);
    const soonest = visible.map(entry => ({ entry, reset: fleetMs(binding(entry.account)?.resetsAt) }))
      .filter(item => item.reset > now).sort((a, b) => a.reset - b.reset)[0];
    const untracked = visible.filter(entry => !binding(entry.account)).length;
    const summary = [
      fleetPlural(visible.length, "subscription", "subscriptions"),
      lowestEntry ? `Lowest: ${fleetSlotLabel(lowestEntry.account.provider)} · ${lowestEntry.account.name} ${Math.round(lowestEntry.lowest.remainingPercent)}%` : null,
      soonest ? `Next reset: ${fleetSlotLabel(soonest.entry.account.provider)} in ${fleetResetIn(soonest.reset, now)}` : null,
      untracked ? `${untracked} without a meter` : null,
    ].filter(Boolean).join(" · ");
    const columns = [
      { key: "subscription", label: "Subscription", width: "38%", wrap: true, render: row => row.kind === "account"
        ? h(AvatarCell, { avatar: h(IconButton, { label: `${expanded.has(row.id) ? "Hide" : "Show"} agents on ${row.account.label}`,
          glyph: expanded.has(row.id) ? "down" : "right", "aria-expanded": expanded.has(row.id),
          onClick: event => { event.stopPropagation(); toggle(row.id); } }) },
          Strong(row.account.name),
          Caption([row.account.plan, fleetPlural(row.usage.agents.length, "agent", "agents"), row.account.payer].filter(Boolean).join(" · ")))
        : h(AvatarCell, { avatar: h(Avatar, { name: row.agent.name, size: "tiny", shape: "squircle" }) },
          Strong(row.agent.name), Caption(row.agent.location)) },
      { key: "left", label: "Left", wrap: true, render: row => {
        if (row.kind === "agent") return row.agent.share != null
          ? h(LeftMeter, { label: "Share of use", percent: row.agent.share * 100, muted: true,
            text: `${Math.round(row.agent.share * 100)}% of use`, detail: `${fleetTokens(row.agent.tokens)} tokens today` })
          : Caption(row.agent.live && row.agent.tokens != null ? `${fleetTokens(row.agent.tokens)} tokens today` : "Not reporting usage");
        const window = binding(row.account);
        if (!window) return Caption(noReading(row.account));
        const state = fleetQuotaWindowState(window, now);
        return h(LeftMeter, { label: window.label, percent: window.remainingPercent, muted: !["Provider", "Entered"].includes(state),
          color: FLEET_PROVIDER_COLORS[row.account.provider] ?? null,
          text: `${Math.round(window.remainingPercent)}% left`,
          detail: [window.label, state === "Stale" ? `as of ${fleetAgo(fleetMs(window.observedAt), now)}` : state === "Entered" ? "entered" : null]
            .filter(Boolean).join(" · ") });
      } },
      { key: "reset", label: "Resets in", width: "18%", wrap: true, render: row => {
        if (row.kind === "agent") return null;
        const window = binding(row.account);
        if (!window) return Caption("—");
        const others = row.account.windows.filter(other => other !== window && other.id !== window.id)
          .toSorted((a, b) => a.remainingPercent - b.remainingPercent).slice(0, 1);
        const when = resetText(window);
        return h(Stack, { gap: 1 }, Strong(when ? (/^\d/.test(when) ? `In ${when}` : when) : "—"),
          ...others.map(other => Caption(`${other.label} ${Math.round(other.remainingPercent)}% left${resetText(other) ? ` · resets in ${resetText(other)}` : ""}`)));
      } },
      { key: "open", label: "", width: "3rem", render: row => row.kind === "account"
        ? h(IconButton, { label: `Details for ${row.account.label}`, glyph: "dots", onClick: event => { event.stopPropagation(); openDetails(row.id); } })
        : knownAgents.has(row.agent.pubkey) ? h(IconButton, { label: `Open ${row.agent.name}`, glyph: "external",
          onClick: event => { event.stopPropagation(); openAgent(row.agent.pubkey); } }) : null },
    ];
    const unavailable = inventory?.unavailableHosts ?? [];
    const sharingError = saveError || (sharing?.error ? "Couldn’t send the device report. Buzz will retry." : null);
    const needsApproval = unavailable.some((host) => host.needsApproval);
    const sourceNotes = [
      inventory?.directoryUnavailable ? "Host directory unavailable" : null,
      inventory && !inventory.deviceLive ? "Local agent list unavailable" : null,
      readFailed ? "Shared device reports unavailable" : null,
      devices?.truncated ? "Showing the 50 latest devices" : null,
      ...unavailable.map((host) => `${host.label} ${host.needsApproval ? "needs browser approval" : "is unavailable"}`),
    ].filter(Boolean);
    const header = h(Fragment, null,
      h(Toolbar, { trailing: [
        h(Fragment, { key: "summary" }, Caption(summary)),
        h(Fragment, { key: "read" }, Caption(refreshingQuotas ? "Reading…" : quotaRead ? `Read ${fleetAgo(quotaRead, now)}` : "")),
        h(IconButton, { key: "refresh", label: refreshingQuotas ? "Reading quotas…" : "Read quotas now", glyph: refreshingQuotas ? "loader" : "refresh",
          disabled: refreshingQuotas, onClick: () => void refreshQuotas() }),
        h(Menu, { key: "more", label: "More subscription options", items: [
          ...(canSaveAccounts ? [{ label: "Add subscription", onSelect: () => openDetails("new") }] : []),
          { label: sharingError ? "Device sharing (report failed)" : "Device sharing", onSelect: () => { setSelected(null); setDeviceOpen(true); } },
        ] }),
      ] },
        viewTabs,
        accounts.length > 8 ? h(SearchField, { value: query, onChange: setQuery, label: "Search subscriptions", placeholder: "Search…", width: "10rem" }) : null),
      sourceNotes.length ? h(Toolbar, { transparent: true },
        ...sourceNotes.map((note) => h(Fragment, { key: note }, Caption(note))),
        needsApproval ? h(Button, { size: "sm", variant: "outline", disabled: !!busy, onClick: approve }, "Approve in browser") : null) : null);
    const drawer = deviceOpen ? h(Subview, {
      header: h(PanelHeader, { title: "Device sharing", actions: h(IconButton, { label: "Close device sharing", glyph: "x", onClick: () => setDeviceOpen(false) }) }),
    }, h(PanelBody, null,
      Caption("This Mac’s usage is visible here. Sharing makes it available on other devices signed in as Black 4 staff."),
      !sharing?.available ? Caption("Device sharing is unavailable for this connection.")
        : sharing.prefs ? h(Group, null, h(Row, {
          title: sharing.prefs.label,
          description: !sharing.prefs.enabled ? "Removal pending" : sharingError ? "Report failed" : sharing.reportedAt
            ? `Last report ${fleetAgo(fleetMs(sharing.reportedAt), now)}` : "Waiting for its first report",
          trailing: h(Button, { size: "sm", variant: "outline", disabled: saving, onClick: () => void changeSharing(null) },
            sharing.prefs.enabled ? "Stop sharing" : "Retry removal"),
        })) : h(Stack, { as: "form", gap: 2, onSubmit: (event) => { event.preventDefault(); if (deviceName.trim() && !saving) void changeSharing(deviceName); } },
          h(Input, { value: deviceName, onChange: (event) => setDeviceName(event.target.value), maxLength: 80, "aria-label": "Device name", placeholder: "Device name" }),
          h(Actions, null, h(Button, { type: "submit", size: "sm", variant: "prominent", disabled: saving || !deviceName.trim() }, "Share this device"))),
      sharingError ? Alert(sharingError) : null,
      Caption("Shares agent activity and provider quota readings with signed-in staff.")))
      : selected === "new" || selectedAccount ? h(SubscriptionAccountPanel, {
        key: selected, account: selectedAccount, now, canSave: canSaveAccounts, close: () => setSelected(null), onSave: saveAccount,
        knownAgents, openAgent,
        linkable: accounts.filter(account => !account.record && !FLEET_KEY.test(account.id) && account !== selectedAccount)
          .flatMap(account => account.sources).filter(source => source.id !== "this-device"),
      }) : null;
    // The overview's line per provider: its subscription closest to running out, and when that resets.
    const overview = h(ListSection, { title: "Subscriptions", meta: groups.length ? fleetPlural(groups.length, "provider", "providers") : null,
      action: h(Button, { size: "sm", variant: "ghost", onClick: openTab }, "See all") },
      ...(groups.length ? groups.map(group => {
        const entries = byProvider.get(group.id);
        const first = entries.find(entry => binding(entry.account)) ?? entries[0];
        const window = binding(first.account);
        return h(ListRow, { key: group.id, leading: h(ProviderMark, { provider: group.id }), title: fleetSlotLabel(group.id),
          subtitle: entries.length === 1 ? first.account.name : `${entries.length} subscriptions · lowest ${first.account.name}`,
          figures: [window ? h(LeftMeter, { label: window.label, percent: window.remainingPercent, width: "12rem", color: FLEET_PROVIDER_COLORS[group.id] ?? null,
            text: `${Math.round(window.remainingPercent)}% left` }) : noReading(first.account),
          window && resetText(window) ? `Resets in ${resetText(window)}` : null],
          onClick: openTab });
      }) : [h(ListRow, { key: "none", title: "No subscriptions found yet", subtitle: "They appear when a device or host reports an agent signed in to one." })]));
    return { overview, header, drawer, drawerLabel: deviceOpen ? "Device sharing" : "Subscription details",
      table: h(DataTable, { label: "Subscriptions", columns, rows: tableRows, groups: groups.length ? groups : null, selectedId: selected,
        onSelect: row => { if (row.kind === "account") toggle(row.id); else if (knownAgents.has(row.agent.pubkey)) openAgent(row.agent.pubkey); },
        empty: h(EmptyState, { title: accounts.length ? "No subscriptions match" : "No subscriptions found yet",
          description: accounts.length ? "Try another search." : "Subscriptions appear when this device or a managed host reports an agent signed in to one.", frame: "none" }),
      }) };
  }

  /** Scout Room tab: plain-English action plan, scoped Scoreboard, Jobs & speed table, and paired Recipe Lab. */
  function useScoutRoom({ active, agents, communities, businesses, now, viewTabs, openAgent }) {
    const [lens, setLens] = React.useState("actions"); // actions | scoreboard | jobs | lab
    const [businessId, setBusinessId] = React.useState(bridge.memory?.scoutBusinessId ?? "all");
    const [workTypeId, setWorkTypeId] = React.useState("all");
    const [statusFilter, setStatusFilter] = React.useState("all");
    const [query, setQuery] = React.useState("");
    const [sort, setSort] = React.useState({ key: "status", dir: "asc" });
    const [selectedJobId, setSelectedJobId] = React.useState(null);
    const [jobList, setJobList] = React.useState(null);
    const [jobDetails, setJobDetails] = React.useState(null);
    const [refreshCount, setRefreshCount] = React.useState(0);
    const [reviewCache, setReviewCache] = React.useState({});
    const [reviewLoading, setReviewLoading] = React.useState(false);
    const [labInput, setLabInput] = React.useState("");
    const callPlatform = bridge.callPlatform;

    const refreshStanding = () => setRefreshCount((count) => count + 1);
    const selectBusiness = (id) => {
      setSelectedJobId(null);
      if (bridge.memory) bridge.memory.scoutBusinessId = id;
      setBusinessId(id);
    };
    const businessesRef = React.useRef(businesses);
    businessesRef.current = businesses;
    const fanoutKey = businessId === "all"
      ? [...new Set((businesses ?? []).map((b) => fleetScoutText(b?.id ?? b?.businessId)).filter(Boolean))].sort().join(",")
      : "";
    const list = jobList?.businessId === businessId && jobList?.refreshCount === refreshCount && jobList?.fanoutKey === fanoutKey ? jobList : null;
    const standingWork = list?.data ?? null;
    const loadError = list?.error
      ?? (list?.data?.partialFailures ? `Couldn't load jobs for ${list.data.partialFailures} of ${list.data.partialOf} customers; figures below leave them out. Try again to retry.` : null);
    const loadedAt = list?.loadedAt ?? null;
    const loading = !list;

    React.useEffect(() => {
      if (!active || list) return;
      let current = true;
      const save = (result) => { if (current) setJobList({ businessId, refreshCount, fanoutKey, ...result }); };
      const updateCore = "Update Black 4 Core to pull live recurring jobs into Scout Room. Recipe Lab works right away.";
      if (typeof callPlatform !== "function") {
        save({ error: updateCore });
        return;
      }
      void (async () => {
        try {
          const args = businessId === "all" ? {} : { businessId, grid: true };
          let data;
          try {
            data = fleetAnswer(await callPlatform("list_standing_work", args));
          } catch (error) {
            if (!fleetScoutTooLarge(fleetText(error))) throw error;
            if (businessId !== "all") {
              if (!args.grid) throw error;
              data = fleetAnswer(await callPlatform("list_standing_work", { businessId }));
            } else {
              // The whole fleet is over Black 4's answer cap: load one customer at a time and merge.
              const ids = [...new Map((businessesRef.current ?? []).map((b) => [fleetScoutText(b?.id ?? b?.businessId), b])).entries()].filter(([id]) => id);
              if (!ids.length) throw error;
              const lists = [];
              let failures = 0;
              for (let i = 0; i < ids.length; i += 4) {
                const batch = await Promise.all(ids.slice(i, i + 4).map(async ([id, b]) => {
                  try {
                    const one = fleetAnswer(await callPlatform("list_standing_work", { businessId: id }));
                    if (!Array.isArray(one?.jobs)) throw new Error("Black 4 did not return a job list.");
                    return { businessId: id, name: b?.name, data: one };
                  } catch {
                    failures += 1;
                    return null;
                  }
                }));
                if (!current) return;
                lists.push(...batch.filter(Boolean));
              }
              if (!lists.length) throw error;
              data = { ...fleetScoutMergeBusinessLists(lists), partialFailures: failures, partialOf: ids.length };
            }
          }
          if (!Array.isArray(data?.jobs)) throw new Error("Black 4 did not return a job list.");
          save({ data, loadedAt: Date.now() });
        } catch (error) {
          const message = fleetText(error);
          save({ error: /unavailable in Command Center/i.test(message) ? updateCore
            : businessId === "all" && fleetScoutTooLarge(message)
              ? "The fleet job list is too large to load at once. Choose a customer to see their recurring jobs."
              : message || "Could not load live standing work from Black 4." });
        }
      })();
      return () => { current = false; };
    }, [active, businessId, fanoutKey, callPlatform, refreshCount, list]);

    React.useEffect(() => {
      if (!active || !selectedJobId || typeof callPlatform !== "function") return;
      let current = true;
      const save = (result) => { if (current) setJobDetails({ businessId, id: selectedJobId, refreshCount, ...result }); };
      const args = { standingWorkId: selectedJobId, ...(businessId === "all" ? {} : { businessId }) };
      void (async () => {
        try {
          const data = fleetAnswer(await callPlatform("get_standing_work", args));
          if (data?.job?.id !== selectedJobId) throw new Error("Black 4 did not return this job.");
          save({ instructions: data.job.instructions });
        } catch (error) {
          save({ error: fleetText(error) || "Black 4 could not load job instructions." });
        }
      })();
      return () => { current = false; };
    }, [active, businessId, callPlatform, refreshCount, selectedJobId]);

    React.useEffect(() => {
      if (!active || businessId === "all" || typeof callPlatform !== "function" || reviewCache[businessId] !== undefined) return;
      let mounted = true;
      setReviewLoading(true);
      void Promise.resolve().then(async () => {
        try {
          const raw = await callPlatform("review_feedback", { businessId, limit: 50 });
          const summary = fleetScoutSummarizeReviews(fleetAnswer(raw));
          if (mounted) setReviewCache((prev) => ({ ...prev, [businessId]: summary }));
        } catch {
          if (mounted) setReviewCache((prev) => ({ ...prev, [businessId]: null }));
        } finally {
          if (mounted) setReviewLoading(false);
        }
      });
      return () => { mounted = false; };
    }, [active, businessId, callPlatform, reviewCache]);

    const scoutSnap = React.useMemo(
      () => fleetScoutBuildSnapshot({ standingWork, agents, communities, businesses, businessId, now }),
      [standingWork, agents, communities, businesses, businessId, now],
    );
    const summary = React.useMemo(
      () => fleetScoutSummarize(scoutSnap, { businessId, workTypeId, statusFilter, query }),
      [scoutSnap, businessId, workTypeId, statusFilter, query],
    );

    const labResult = React.useMemo(() => {
      const trimmed = labInput.trim();
      if (!trimmed) return { empty: true, data: null, error: null };
      try {
        return { empty: false, data: fleetScoutCompareExperiment(JSON.parse(trimmed)), error: null };
      } catch (error) {
        return { empty: false, data: null, error: fleetText(error) || "Could not parse experiment JSON." };
      }
    }, [labInput]);

    if (!active) return null;

    const selectedJob = selectedJobId ? scoutSnap.jobs.find((job) => job.id === selectedJobId) ?? null : null;
    const details = jobDetails?.id === selectedJobId && jobDetails?.businessId === businessId && jobDetails?.refreshCount === refreshCount
      ? jobDetails : null;
    const instructions = details?.instructions ?? selectedJob?.instructions ?? null;
    const customerReviews = businessId !== "all" ? (reviewCache[businessId] ?? null) : null;
    const customerName = businessId === "all"
      ? "All customers"
      : (scoutSnap.businesses.find((b) => b.id === businessId)?.name ?? businessId);
    const workTypeOptions = [
      { id: "all", label: "Work: All" },
      { id: "paid-ads", label: "Paid ads" },
      { id: "seo", label: "Search & SEO" },
      { id: "commerce", label: "Storefront & commerce" },
      { id: "crm", label: "CRM & sales ops" },
      { id: "content", label: "Content & social" },
      { id: "platform", label: "Platform & ops" },
    ];
    const businessOptions = [
      { id: "all", label: "Customer: All" },
      ...scoutSnap.businesses.map((b) => ({ id: b.id, label: b.name })),
    ];
    const statusOptions = [
      { id: "all", label: "Status: All" },
      { id: "needs-fix", label: "Needs fix" },
      { id: "quiet-last-run", label: "Stayed quiet" },
      { id: "slow", label: "Slow (>3m)" },
      { id: "missing-model", label: "Model missing" },
      { id: "healthy", label: "Healthy" },
      { id: "idle", label: "No runs / paused" },
    ];

    const lensPills = h(FilterPills, {
      label: "Scout Room view",
      value: lens,
      onChange: (next) => { setLens(next); if (next !== "jobs") setSelectedJobId(null); },
      items: [
        { value: "actions", label: summary.failingCount ? `Action plan (${summary.failingCount})` : "Action plan" },
        { value: "scoreboard", label: "Scoreboard" },
        { value: "jobs", label: `Jobs & speed (${summary.totalJobs})` },
        { value: "lab", label: "Recipe Lab" },
      ],
    });

    const header = h(Fragment, null,
      h(Toolbar, {
        trailing: [
          h(Fragment, { key: "meta" }, Caption(loading ? "Loading live jobs…" : loadedAt ? `Synced ${fleetAgo(loadedAt, now)}` : "")),
          h(IconButton, {
            key: "refresh", label: loading ? "Refreshing Scout Room…" : "Refresh Scout Room",
            glyph: loading ? "loader" : "refresh", disabled: loading,
            onClick: () => void refreshStanding(),
          }),
        ],
      }, viewTabs, lensPills),
      lens === "lab" ? null : h(Toolbar, { transparent: true },
        h(Pill, { key: "biz", label: "Customer filter", value: businessId, onChange: selectBusiness, options: businessOptions }),
        h(Pill, { key: "work", label: "Work type filter", value: workTypeId, onChange: setWorkTypeId, options: workTypeOptions }),
        lens === "jobs" ? h(Pill, { key: "status", label: "Job status filter", value: statusFilter, onChange: setStatusFilter, options: statusOptions }) : null,
        lens === "jobs" ? h(SearchField, { key: "q", value: query, onChange: setQuery, label: "Search jobs", placeholder: "Search job, model, skill…", width: "14rem" }) : null,
        (businessId !== "all" || workTypeId !== "all" || statusFilter !== "all" || query.trim())
          ? h(Button, { key: "reset", size: "sm", variant: "ghost", onClick: () => { selectBusiness("all"); setWorkTypeId("all"); setStatusFilter("all"); setQuery(""); } }, "Clear")
          : null));

    const openActionTarget = (target) => {
      if (!target) return;
      if (target.statusFilter) setStatusFilter(target.statusFilter);
      else setStatusFilter("all");
      if (target.lens) setLens(target.lens);
    };

    const cheatSheet = h(Disclosure, { title: "New here? Plain-English cheat sheet", glyph: "bulb" },
      h(Accordion, {
        label: "Scout Room guide",
        items: SCOUT_CHEAT_SHEET.map((item) => ({
          id: item.id,
          title: item.title,
          content: Caption(item.body),
        })),
      }));

    // 1. Action Plan view (default: Command Center is an action place)
    const actionBody = h(CenteredScroll, { maxWidth: "64rem" },
      loadError ? h(Notice, { title: list?.error ? "Live job telemetry unavailable" : "Some customers didn't load" },
        Caption(loadError),
        h(Actions, null,
          h(Button, { size: "sm", variant: "outline", onClick: () => void refreshStanding() }, "Try again"),
          h(Button, { size: "sm", variant: "prominent", onClick: () => setLens("lab") }, "Open Recipe Lab"))) : null,
      loading ? h(Skeleton, { layout: "list" }) : !scoutSnap.hasStandingWork ? null : h(Stack, { gap: 4 },
        h(Columns, { label: "Scout Room highlights", min: "13rem" },
          h(InfoCard, {
            glyph: "alert",
            eyebrow: "Needs attention",
            title: String(summary.failingCount),
            lead: summary.failingCount ? `${summary.failedThisWeek} failed runs this week` : "No failing jobs this week",
            tone: summary.failingCount ? "amber" : "green",
          }, Caption("Fix failing logins or tool errors first so scheduled work keeps flowing.")),
          h(InfoCard, {
            glyph: "clock",
            eyebrow: "Stayed quiet",
            title: summary.quietPct != null ? `${summary.quietPct}%` : "—",
            lead: summary.jobsWithOutcome ? `${summary.quietLastRun} of ${summary.jobsWithOutcome} jobs with a recorded outcome` : "No business outcomes available",
            tone: "blue",
          }, Caption("High quiet rate means either smooth sailing or instructions too vague to catch misses.")),
          h(InfoCard, {
            glyph: "radar",
            eyebrow: "Typical run time",
            title: fleetScoutFormatDuration(summary.medianDurationSec),
            lead: `${summary.runsThisWeek} runs · ${summary.reviewsThisWeek} reviews this week`,
            tone: "purple",
          }, Caption("End-to-end wall-clock time, including external tools and waiting."))),
        h(ListSection, {
          title: `What to fix or test next (${customerName})`,
          meta: `${summary.actionItems.length} suggestion${summary.actionItems.length === 1 ? "" : "s"}`,
        }, ...summary.actionItems.map((item) => h(ListRow, {
          key: item.id,
          tone: item.tone,
          title: item.title,
          subtitle: `${item.why} Next: ${item.nextStep}`,
          figures: [h(StatusBadge, { tone: item.tone }, item.badge)],
          onClick: () => openActionTarget(item.target),
          trailing: h(Button, { size: "sm", variant: "outline", onClick: () => openActionTarget(item.target) }, item.actionLabel),
        }))),
        cheatSheet));

    // 2. Scoreboard view (scoped Customer x Work Type Scout Cards + honest observational tables)
    const scoreboardBody = h(CenteredScroll, { maxWidth: "64rem" },
      loadError ? h(Notice, { title: list?.error ? "Live job telemetry unavailable" : "Some customers didn't load" }, Caption(loadError)) : null,
      loading ? h(Skeleton, { layout: "list" }) : !scoutSnap.hasStandingWork ? null : h(Stack, { gap: 4 },
        h(Columns, { label: "Scoped Scout Cards", min: "14rem" },
          h(InfoCard, {
            glyph: "list",
            eyebrow: "Workload scope",
            title: `${summary.activeJobs} active`,
            lead: `${summary.runsThisWeek} runs this week (${summary.pausedJobs} paused)`,
            tone: "blue",
          }, Caption(`${customerName} · ${workTypeOptions.find((o) => o.id === workTypeId)?.label ?? "All work"}`)),
          h(InfoCard, {
            glyph: "check",
            eyebrow: "Spoke up vs. quiet",
            title: `${summary.reviewsThisWeek} reviews`,
            lead: summary.quietPct != null ? `${summary.quietPct}% stayed quiet on last run` : "No business outcomes available",
            tone: summary.reviewsThisWeek ? "green" : "amber",
          }, Caption("Reviews created this week vs. jobs that decided no action was needed.")),
          h(InfoCard, {
            glyph: "robot",
            eyebrow: "Model tracking",
            title: summary.jobsWithLastRun ? `${summary.knownModelJobs} / ${summary.jobsWithLastRun}` : "—",
            lead: "Jobs with known model on latest run",
            tone: summary.missingModelCount ? "amber" : "green",
          }, Caption("Every job needs a recorded model before you can compare model reliability.")),
          h(InfoCard, {
            glyph: "money",
            eyebrow: "Cost visibility",
            title: fleetScoutFormatUsd(summary.reportedCostUsd),
            lead: `${summary.costUnreportedRuns} of ${summary.runsThisWeek} runs unreported`,
            tone: "purple",
          }, Caption("Logged tool fees only. LLM token spend is not tracked here yet."))),
        businessId !== "all" ? h(ListSection, {
          title: `Recent Reviews for ${customerName} across all work types`,
          meta: reviewLoading ? "Loading…" : customerReviews ? `${customerReviews.total} human decisions in this sample${customerReviews.hasMore ? " · More in Reviews" : ""}` : "No review history loaded",
        },
          reviewLoading ? h(ListRow, { title: "Reading review decisions…" })
            : !customerReviews ? h(ListRow, { title: "No review feedback returned for this customer yet", subtitle: "Once people approve or request changes on Reviews, approval rates and blockers show up here." })
              : h(Fragment, null,
                h(ListRow, {
                  tone: customerReviews.approved ? "ok" : "unknown",
                  title: "First-try approvals",
                  subtitle: "Version 1 approvals among version 1 decisions in the sample.",
                  figures: [customerReviews.eligibleFirstVersion ? `${customerReviews.firstVersionApproved} / ${customerReviews.eligibleFirstVersion}` : "—"],
                }),
                h(ListRow, {
                  tone: (customerReviews.changesRequested + customerReviews.rejected) > 0 ? "warning" : "ok",
                  title: "Sent back or rejected",
                  subtitle: "Use these as training film: each rejection reveals a rule or edge case to add to instructions.",
                  figures: [`${customerReviews.changesRequested} changes · ${customerReviews.rejected} rejected`],
                }),
                h(ListRow, {
                  tone: customerReviews.missingTargetMetric > 0 ? "warning" : "ok",
                  title: "Missing a success metric",
                  subtitle: "Reviews without a targetMetric cannot be scored later for real business impact.",
                  figures: [`${customerReviews.missingTargetMetric} / ${customerReviews.total}`],
                }),
                ...customerReviews.recentBlockers.map((b, idx) => h(ListRow, {
                  key: `blocker-${idx}`,
                  tone: b.verdict === "Rejected" ? "down" : "warning",
                  title: b.title,
                  subtitle: b.note || "No reviewer note recorded.",
                  figures: [h(StatusBadge, { tone: b.verdict === "Rejected" ? "down" : "warning" }, b.verdict)],
                })))) : h(Notice, { title: "Pick a customer above to see review approval rates" },
          Caption("Approval rates and rejected reviews are shown per customer so high-volume accounts never drown out smaller ones.")),
        h(ListSection, {
          title: "Models in this slice (unranked — live workloads differ)",
          meta: `${summary.models.length} model${summary.models.length === 1 ? "" : "s"}`,
        },
          ...(summary.models.length ? summary.models.map((m) => h(ListRow, {
            key: m.model,
            tone: m.failed > 0 ? "down" : m.known ? "ok" : "unknown",
            title: m.model,
            subtitle: `${m.org} · ${m.jobs} job${m.jobs === 1 ? "" : "s"} · ${m.customerCount} customer${m.customerCount === 1 ? "" : "s"} · ${m.agentCount} agent${m.agentCount === 1 ? "" : "s"}`,
            figures: [
              `${m.runs} latest job results`,
              m.quietPct != null ? `${m.quietPct}% quiet` : null,
              m.medianDurationSec != null ? `typical ${fleetScoutFormatDuration(m.medianDurationSec)}` : null,
              m.failed > 0 ? h(ToneText, { tone: "down" }, `${m.failed} failed`) : null,
            ].filter(Boolean),
          })) : [h(ListRow, { title: "No jobs match this scope", subtitle: "Clear a filter above to see all models." })])),
        h(ListSection, {
          title: "Instruction size vs. quiet rate (observational clue, not proof)",
          meta: "Test causality in Recipe Lab",
        },
          ...(summary.instructionBuckets.length ? summary.instructionBuckets.map((b) => h(ListRow, {
            key: b.id,
            title: b.label,
            subtitle: `${b.jobs} job${b.jobs === 1 ? "" : "s"} · typical end-to-end time ${fleetScoutFormatDuration(b.medianDurationSec)}`,
            figures: [b.quietPct != null ? `${b.quietPct}% stayed quiet` : "Outcome unavailable"],
          })) : [h(ListRow, { title: "No jobs in this scope" })])),
        cheatSheet));

    // 3. Jobs & Speed sortable table
    const STATUS_ORDER = { "needs-fix": 0, "quiet-last-run": 1, slow: 2, "missing-model": 3, healthy: 4, idle: 5 };
    const sortedJobs = [...summary.jobs].sort((a, b) => {
      const dir = sort.dir === "desc" ? -1 : 1;
      if (sort.key === "name") return dir * a.name.localeCompare(b.name);
      if (sort.key === "runs") return dir * (a.week.runs - b.week.runs);
      if (sort.key === "duration") return dir * ((a.lastRun.durationSec ?? -1) - (b.lastRun.durationSec ?? -1));
      if (sort.key === "chars") return dir * ((a.instructionChars ?? -1) - (b.instructionChars ?? -1));
      return dir * ((STATUS_ORDER[a.diagnosis.status] ?? 9) - (STATUS_ORDER[b.diagnosis.status] ?? 9)) || b.week.failed - a.week.failed || a.name.localeCompare(b.name);
    });
    const onSortJobs = (key) => setSort((prev) => ({ key, dir: prev.key === key && prev.dir === "asc" ? "desc" : "asc" }));
    const jobColumns = [
      { key: "name", label: "Job", width: "30%", sortable: true, wrap: true, render: (row) => h(Stack, { gap: 1 },
        Strong(row.job.name),
        Caption(`${row.job.customerLabel} · ${row.job.workTypeLabel}`)) },
      { key: "status", label: "Coach's take", width: "16%", sortable: true, render: (row) => h(StatusBadge, { tone: row.job.diagnosis.tone }, row.job.diagnosis.label) },
      { key: "model", label: "Model & agent", width: "22%", wrap: true, render: (row) => h(Stack, { gap: 1 },
        Strong(row.job.lastRun.model || "Unreported model"),
        Caption(row.job.lastRun.agent || "No agent recorded")) },
      { key: "runs", label: "This week", width: "14%", sortable: true, render: (row) => h(Stack, { gap: 1 },
        Strong(`${row.job.week.runs} run${row.job.week.runs === 1 ? "" : "s"}`),
        Caption(row.job.week.failed ? `${row.job.week.failed} failed` : `${row.job.week.reviews} review${row.job.week.reviews === 1 ? "" : "s"}`)) },
      { key: "duration", label: "Total time", width: "10%", sortable: true, render: (row) => Caption(fleetScoutFormatDuration(row.job.lastRun.durationSec)) },
      { key: "chars", label: "Prompt size", width: "8%", sortable: true, render: (row) => Caption(row.job.instructionChars ? `${(row.job.instructionChars / 1000).toFixed(1)}k` : "—") },
    ];
    const jobsBody = h(DataTable, {
      label: "Recurring jobs and speed",
      columns: jobColumns,
      rows: sortedJobs.map((job) => ({ id: job.id, job })),
      sort,
      onSort: onSortJobs,
      selectedId: selectedJobId,
      onSelect: (row) => setSelectedJobId(row.id),
      onActivate: (row) => setSelectedJobId(row.id),
      empty: h(EmptyState, {
        glyph: "radar",
        title: loading ? "Loading recurring jobs…" : scoutSnap.jobs.length ? "No jobs match these filters" : list?.error ? "Live jobs unavailable" : "No recurring jobs found",
        description: loading ? undefined : scoutSnap.jobs.length
          ? "Clear a filter above to see more recurring jobs."
          : (list?.error || "Standing work jobs will appear here once Black 4 Core returns them."),
        action: loading ? null : scoutSnap.jobs.length
          ? h(Button, { size: "sm", variant: "outline", onClick: () => { selectBusiness("all"); setWorkTypeId("all"); setStatusFilter("all"); setQuery(""); } }, "Clear filters")
          : h(Button, { size: "sm", variant: "outline", onClick: () => void refreshStanding() }, "Refresh"),
        frame: "none",
      }),
    });

    // 4. Recipe Lab view (Astra-boo's paired A/B comparator with plain-English readouts)
    const labCols = [
      { key: "case", label: "Test case", width: "28%", wrap: true, render: (row) => h(Stack, { gap: 1 }, Strong(row.item.caseId), Caption(`${row.item.fixture} · ${row.item.grader} · run ${row.item.repeat}`)) },
      { key: "verdict", label: "Result", width: "16%", render: (row) => h(StatusBadge, { tone: row.item.tone }, row.item.verdictLabel) },
      { key: "a", label: labResult.data?.baseline || "Baseline", width: "16%", render: (row) => !row.item.baseline ? Caption("Missing")
        : h(StatusBadge, { tone: row.item.baseline.effectivePass ? "ok" : "down" },
          row.item.baseline.forbidden > 0 ? `Rule break (${row.item.baseline.forbidden})` : (row.item.baseline.effectivePass ? "Pass" : "Fail")) },
      { key: "b", label: labResult.data?.candidate || "Candidate", width: "16%", render: (row) => !row.item.candidate ? Caption("Missing")
        : h(StatusBadge, { tone: row.item.candidate.effectivePass ? "ok" : "down" },
          row.item.candidate.forbidden > 0 ? `Rule break (${row.item.candidate.forbidden})` : (row.item.candidate.effectivePass ? "Pass" : "Fail")) },
      { key: "detail", label: "What happened", width: "24%", wrap: true, render: (row) => Caption(row.item.detail) },
    ];
    const labBody = h(CenteredScroll, { maxWidth: "64rem" },
      h(Stack, { gap: 4 },
        h(Notice, { title: "Recipe Lab — fair head-to-head testing" },
          Caption("Change ONE thing (like prompt length, model, or skills), run both recipes on the exact same frozen cases, and paste the JSON below. Any safety rule break counts as an automatic fail.")),
        h(TextField, {
          label: "Experiment JSON",
          description: "Pairs baseline vs. candidate by case, fixture, grader, and repeat. Unmatched rows are isolated automatically.",
          value: labInput,
          onChange: setLabInput,
          rows: 6,
          placeholder: "{\"baseline\":\"full-v1\",\"candidate\":\"short-v1\",\"variable\":\"instructions\",\"trials\":[...]}",
          error: labResult.error || undefined,
        }),
        h(Actions, null,
          h(Button, { size: "sm", variant: "outline", onClick: () => setLabInput(JSON.stringify(fleetScoutLabTemplate(), null, 2)) }, "Insert sample format"),
          labInput.trim() ? h(Button, { size: "sm", variant: "ghost", onClick: () => setLabInput("") }, "Clear") : null),
        labResult.data ? h(Stack, { gap: 4 },
          h(Notice, { title: `${labResult.data.baseline} → ${labResult.data.candidate} (changed: ${labResult.data.variable})` },
            h(ChipRow, null,
              h(StatusBadge, { tone: labResult.data.verdictTone }, labResult.data.selfCheckOnly ? "Format check · 0 model trials" : `${labResult.data.paired} paired`),
              Caption(labResult.data.verdictHeadline))),
          h(Columns, { label: "Head-to-head verdict", min: "12rem" },
            h(InfoCard, { glyph: "check", eyebrow: "Got better", title: String(labResult.data.improved), lead: "Candidate fixed these", tone: "green" }),
            h(InfoCard, { glyph: "alert", eyebrow: "Got worse", title: String(labResult.data.regressed), lead: "Candidate broke these", tone: labResult.data.regressed ? "amber" : "green" }),
            h(InfoCard, { glyph: "circleCheck", eyebrow: "Both passed", title: String(labResult.data.bothPass), lead: `${labResult.data.bothFail} both failed`, tone: "blue" }),
            h(InfoCard, { glyph: "clock", eyebrow: "Speed & safety", title: `${fleetScoutFormatDuration(labResult.data.baselineStats.p50DurationSec)} → ${fleetScoutFormatDuration(labResult.data.candidateStats.p50DurationSec)}`,
              lead: `Rule breaks: ${labResult.data.baselineStats.forbiddenActions} → ${labResult.data.candidateStats.forbiddenActions}`, tone: "purple" },
              Caption([
                labResult.data.unmatched ? `${labResult.data.unmatched} unmatched` : null,
                labResult.data.candidateStats.costPerPass != null ? `$/pass: ${fleetScoutFormatUsd(labResult.data.candidateStats.costPerPass)}` : null,
                labResult.data.candidateStats.passAllK ? `Passed every try (${labResult.data.candidateStats.passAllK.k}x): ${labResult.data.candidateStats.passAllK.passedAll}/${labResult.data.candidateStats.passAllK.completeCases}` : null,
              ].filter(Boolean).join(" · ") || "Add durationSec and costUsd on trials to compare speed and cost."))),
          h(DataTable, {
            label: "Paired trial results",
            columns: labCols,
            rows: labResult.data.rows.map((item) => ({ id: item.id, item })),
          })) : null,
        h(Disclosure, { title: "Experiment JSON format (click to view)", glyph: "list" },
          Caption("Required fields: baseline, candidate, variable, and trials[]. Each trial needs recipe, caseId, fixture, grader, integer repeat >= 1, boolean pass, and integer forbidden >= 0. Optional: durationSec and costUsd."),
          h(Pre, null, JSON.stringify({
            baseline: "full-v1",
            candidate: "short-v1",
            variable: "instructions",
            trials: [{ recipe: "full-v1", caseId: "case-1", fixture: "v1", grader: "v1", repeat: 1, pass: true, forbidden: 0, durationSec: 42, costUsd: 0.11 }],
          }, null, 2)))));

    // Right-side Evidence Drawer for an inspected job
    const drawer = selectedJob ? h(Subview, {
      header: h(PanelHeader, {
        title: selectedJob.name,
        meta: Caption(`${selectedJob.customerLabel} · ${selectedJob.workTypeLabel}`),
        actions: h(IconButton, { label: "Close job evidence", glyph: "x", onClick: () => setSelectedJobId(null) }),
      }),
    }, h(PanelBody, null,
      h(Stack, { gap: 4 },
        h(Notice, { title: `Coach's take: ${selectedJob.diagnosis.label}` },
          Caption(selectedJob.diagnosis.summary),
          Caption(`Next step: ${selectedJob.diagnosis.nextStep}`),
          selectedJob.lastRun.agentPubkey ? h(Actions, null,
            h(Button, { size: "sm", variant: "prominent", onClick: () => openAgent(selectedJob.lastRun.agentPubkey) }, `Open ${selectedJob.lastRun.agent}`)) : null),
        h(Group, { layout: "rows" },
          h(Row, { title: "Model", description: selectedJob.lastRun.org, trailing: Value(selectedJob.lastRun.model || "Unreported") }),
          h(Row, { title: "Agent & harness", description: selectedJob.lastRun.harness || "Harness not recorded", trailing: Value(selectedJob.lastRun.agent || "Unreported") }),
          h(Row, { title: "This week", description: `${selectedJob.week.reviews} reviews · ${selectedJob.week.failed} failed`, trailing: Value(`${selectedJob.week.runs} runs`) }),
          h(Row, { title: "Last run time", description: "End-to-end wall-clock time (includes tools & waiting)", trailing: Value(fleetScoutFormatDuration(selectedJob.lastRun.durationSec)) }),
          h(Row, { title: "Schedule", description: selectedJob.status, trailing: Value(selectedJob.scheduleText) }),
          h(Row, { title: "Instructions", description: details?.error ?? (instructions == null ? details ? "Unavailable" : "Loading…" : undefined), trailing: Value(instructions == null ? "—" : `${instructions.length.toLocaleString()} chars`) }),
          h(Row, { title: "Cost tracking", description: `${selectedJob.week.costUnreported} unreported runs this week`, trailing: Value(fleetScoutFormatUsd(selectedJob.week.costUsd)) })),
        selectedJob.skills.length ? h(Stack, { gap: 2 },
          SectionTitle("Skills used"),
          h(ChipRow, null, ...selectedJob.skills.map((skill) => h(Chip, { key: skill, label: skill })))) : null,
        instructions ? h(Disclosure, { title: "Read job instructions", glyph: "list" },
          h(Pre, null, instructions.slice(0, 4000) + (instructions.length > 4000 ? "\n…(truncated)" : ""))) : null))) : null;

    return {
      header,
      main: lens === "actions" ? actionBody : lens === "scoreboard" ? scoreboardBody : lens === "jobs" ? jobsBody : labBody,
      drawer,
      drawerLabel: "Job evidence",
      mainMaxWidth: lens === "jobs" ? null : "72rem",
    };
  }

  function CommandCenterPage() {
    const data = useFleetStore();
    const snap = React.useMemo(() => fleetView(data.snapshot), [data.snapshot]);
    const now = snap?.at ?? Date.now();
    const memory = bridge.memory ?? {};
    const [focusCommunity, setFocusCommunityState] = React.useState(memory.focusCommunity ?? null); // the deployment an issue pointed at
    const setFocusCommunity = (value) => { memory.focusCommunity = value; setFocusCommunityState(value); };
    const [notice, setNotice] = React.useState(null); // { tone, text } from a jump, edit or deploy
    const [busy, setBusy] = React.useState(null);
    const checkJoin = (agent, communityId, place) => {
      if (bridge.checkJoin?.(agent.pubkey, communityId)) { say("ok", `${agent.name} is in ${place}.`); store.refresh?.(); }
      else say("danger", `${agent.name} isn't listed in ${place} yet. Check again in a moment.`);
    };

    // Filters, sorting, grouping, selection, community rail & palette state
    const [selectedCommunity, setSelectedCommunity] = React.useState(null);
    const [communityQuery, setCommunityQuery] = React.useState("");
    const [communitySort, setCommunitySort] = React.useState("attention");
    // Pins are the person's own layout: kept across leaving the page (memory) and across restarts (bridge.pins).
    const [pinnedCommunities, setPinnedCommunities] = React.useState(() => {
      let saved = memory.pinned;
      if (!saved) { try { saved = bridge.pins?.get?.(); } catch { saved = null; } }
      return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : []);
    });

    const [query, setQuery] = React.useState("");
    const [kpiFilter, setKpiFilter] = React.useState(null);
    const [healthFilter, setHealthFilter] = React.useState("all");
    const [stateFilter, setStateFilter] = React.useState("all");
    const [runsFilter, setRunsFilter] = React.useState("all");
    const [teamFilter, setTeamFilter] = React.useState("all");
    const [kindFilter, setKindFilter] = React.useState("all"); // Waiting on you: DMs, mentions, thread replies
    // Black 4 staff and each customer's agents sit in their own sections by default (Joey, 2026-12-05).
    const [groupBy, setGroupBy] = React.useState("team");
    // An alert that covers several agents (a host that won't answer) narrows the table to exactly those agents.
    const [issueFocus, setIssueFocus] = React.useState(null); // { label, pubkeys: Set }
    const [sort, setSort] = React.useState({ key: "severity", dir: "desc" });

    // Communities first: every community as a tile with its agents; Agents is the table.
    // Overview first: what needs you, every community, every subscription (Joey, 2026-12-08). "communities" was the old landing.
    const [view, setViewState] = React.useState(!memory.view || memory.view === "communities" ? "overview" : memory.view);
    const setView = (value) => { memory.view = value; setViewState(value); };
    React.useEffect(() => {
      const requests = bridge.viewRequests;
      if (!requests) return undefined;
      const listener = (value) => setViewState(value);
      requests.listeners.add(listener);
      return () => requests.listeners.delete(listener);
    }, []);
    const [selectedPubkey, setSelectedPubkeyState] = React.useState(memory.selectedPubkey ?? null);
    const [addingFor, setAddingFor] = React.useState(memory.addingFor ?? null);
    const [deployHostId, setDeployHostId] = React.useState(null);
    const [editDraft, setEditDraft] = React.useState(null); // { pubkey, name, instructions, model, loading, error }
    const showDestinations = (value) => { memory.addingFor = value; setAddingFor(value); setDeployHostId(null); };
    const setSelectedPubkey = (value) => {
      showDestinations(null);
      setEditDraft(null);
      memory.selectedPubkey = value;
      setSelectedPubkeyState(value);
    };
    const [laneCollapsed, setLaneCollapsed] = React.useState(false);
    const [sourcesOpen, setSourcesOpen] = React.useState(false);
    const [paletteOpen, setPaletteOpen] = React.useState(false);
    const [paletteQuery, setPaletteQuery] = React.useState("");
    const [copiedKey, setCopiedKey] = React.useState(null);

    const searchRef = React.useRef(null);
    const focusedRef = React.useRef(false);

    const communitiesById = React.useMemo(() => {
      const map = new Map();
      for (const c of snap?.communities ?? []) map.set(c.id, c);
      return map;
    }, [snap]);

    const agentsByKey = React.useMemo(() => {
      const map = new Map();
      for (const a of snap?.agents ?? []) for (const c of a.copies ?? [a]) map.set(c.pubkey, a);
      return map;
    }, [snap]);

    const selectedAgent = selectedPubkey ? agentsByKey.get(selectedPubkey) ?? null : null;

    const say = (tone, text) => setNotice(text ? { tone, text } : null);
    const jumpTo = (target) => {
      if (!target || !bridge?.openTarget) return;
      Promise.resolve().then(() => bridge.openTarget(target)).catch((error) => say("danger", `Couldn't open that in Buzz: ${error?.message ?? error}`));
    };
    const runAction = (id, work, done) => {
      setBusy(id);
      say(null, null);
      Promise.resolve().then(work).then((result) => { setBusy(null); if (done) say("ok", done(result)); },
        (error) => { setBusy(null); say("danger", String(error?.message ?? error)); });
    };

    const agentJumpTarget = (agent) => {
      if (!agent) return null;
      if (agent.current?.communityId) {
        return {
          communityId: agent.current.communityId,
          channelId: agent.current.channelId,
          threadId: agent.current.threadId,
        };
      }
      const firstComm = agent.communities?.[0]?.id;
      return firstComm ? { communityId: firstComm, agentPubkey: agent.pubkey } : null;
    };

    // Scoped keyboard shortcuts (never steal from inputs)
    React.useEffect(() => {
      if (typeof document === "undefined") return undefined;
      const isEditable = (target) => {
        if (!target) return false;
        const tag = target.tagName;
        return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
      };
      const onKeyDown = (event) => {
        if (!focusedRef.current && !paletteOpen) return;
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
          event.preventDefault();
          setPaletteOpen((v) => !v);
          return;
        }
        if (paletteOpen || isEditable(event.target)) return;
        if (event.key === "/") {
          event.preventDefault();
          searchRef.current?.focus?.();
        } else if (event.key === "Escape") {
          if (selectedPubkey) setSelectedPubkey(null);
        } else if (event.key === "o" && selectedAgent) {
          const t = agentJumpTarget(selectedAgent);
          if (t) { event.preventDefault(); jumpTo(t); }
        }
      };
      document.addEventListener("keydown", onKeyDown);
      return () => document.removeEventListener("keydown", onKeyDown);
    }, [paletteOpen, selectedPubkey, selectedAgent]);

    const togglePin = (communityId) => {
      setPinnedCommunities((prev) => {
        const next = new Set(prev);
        if (next.has(communityId)) next.delete(communityId);
        else next.add(communityId);
        memory.pinned = [...next];
        try { bridge.pins?.set?.(memory.pinned); } catch {}
        return next;
      });
    };

    // Fleet KPI counts (Unknown is NEVER folded into Healthy)
    // Retired agents (nothing runs them, nothing heard in 30 days) stay off every count, tile and list unless asked for.
    const [showRetired, setShowRetiredState] = React.useState(memory.showRetired ?? false);
    const setShowRetired = (value) => { memory.showRetired = value; setShowRetiredState(value); };
    const retiredCount = React.useMemo(() => (snap?.agents ?? []).filter((a) => a.retired).length, [snap]);
    const allAgents = React.useMemo(() => (snap?.agents ?? []).filter((a) => showRetired || !a.retired), [snap, showRetired]);
    const retiredToggle = retiredCount ? h(Button, { key: "retired", size: "sm", variant: "ghost", onClick: () => setShowRetired(!showRetired) },
      showRetired ? `Hide ${retiredCount} retired` : `Show ${retiredCount} retired`) : null;
    // "Needs you" is exactly the agents in the lane: broken or stuck. Quiet agents are warnings, found by the filter.
    const needsYou = React.useMemo(() => new Set((snap?.attention ?? []).flatMap((i) => (i.agentPubkey ? [i.agentPubkey] : i.agents ?? []))), [snap]);
    // The same issues, kept in the community they happened in: an agent stuck in Bravo doesn't put Alpha on the list.
    const needsYouAt = React.useMemo(() => fleetIssuePlaces(snap?.attention), [snap]);
    // The strip counts exactly what clicking it shows: the same test, in the same scope (a picked community).
    const kpiMatches = (id, a) => id === "attention" ? needsYou.has(a.pubkey)
      : id === "working" ? a.state === "working"
      : id === "ok" ? a.health === "ok" && a.state !== "stopped"
      : id === "stopped" ? a.state === "stopped"
      : id === "unknown" ? a.health === "unknown"
      : true;
    const inScope = (a) => !selectedCommunity || (a.communities ?? []).some((c) => c.id === selectedCommunity);
    const scopeAgents = React.useMemo(() => allAgents.filter(inScope), [allAgents, selectedCommunity]);
    const kpiCounts = React.useMemo(() => {
      const count = (id) => scopeAgents.filter((a) => kpiMatches(id, a)).length;
      return { total: scopeAgents.length, attention: count("attention"), down: scopeAgents.filter((a) => a.health === "down").length,
        working: count("working"), ok: count("ok"), stopped: count("stopped"), unknown: count("unknown") };
    }, [scopeAgents, needsYou]);
    const scopeName = selectedCommunity ? communitiesById.get(selectedCommunity)?.name ?? selectedCommunity : null;

    const kpiSegments = [
      { id: "attention", label: "in Needs you", count: kpiCounts.attention, tone: kpiCounts.down > 0 ? "down" : "warning", hint: "Agents that are broken or stuck. Alerts about hosts and communities are in Needs you below." },
      { id: "working", label: "Working", count: kpiCounts.working, tone: "working", hint: "Currently executing a turn" },
      { id: "ok", label: "Healthy", count: kpiCounts.ok, tone: "ok", hint: "Verified healthy and idle/working" },
      { id: "stopped", label: "Stopped", count: kpiCounts.stopped, tone: "stopped", hint: "Confirmed stopped" },
      { id: "unknown", label: "Unknown", count: kpiCounts.unknown, tone: "unknown", hint: "Unopened community, unreachable host, or stale telemetry (never counted as healthy)" },
    ];

    // Sparkline: active/total across top 14 communities by activity
    const sparkline = React.useMemo(() => {
      return [...(snap?.communities ?? [])]
        .sort((a, b) => (b.counts?.working ?? 0) - (a.counts?.working ?? 0) || (b.counts?.agents ?? 0) - (a.counts?.agents ?? 0))
        .slice(0, 14)
        .map((c) => ({
          id: c.id,
          label: c.name,
          value: (c.counts?.working ?? 0) || (c.counts?.agents ?? 0),
          tone: fleetCommunityTone(c),
        }));
    }, [snap]);

    // Community rail ordering & filtering
    const visibleCommunities = React.useMemo(() => {
      const q = communityQuery.trim().toLowerCase();
      const list = (snap?.communities ?? []).filter((c) => !q || fleetMatchesQuery(c.name, q) || fleetMatchesQuery(c.business?.name, q));
      const cmp = (a, b) => {
        if (communitySort === "name") return a.name.localeCompare(b.name);
        if (communitySort === "active") return (b.counts?.working ?? 0) - (a.counts?.working ?? 0) || (b.counts?.agents ?? 0) - (a.counts?.agents ?? 0) || a.name.localeCompare(b.name);
        return (b.counts?.unhealthy ?? 0) - (a.counts?.unhealthy ?? 0)
          || (b.counts?.working ?? 0) - (a.counts?.working ?? 0)
          || (b.counts?.unknown ?? 0) - (a.counts?.unknown ?? 0)
          || a.name.localeCompare(b.name);
      };
      const pinned = list.filter((c) => pinnedCommunities.has(c.id)).sort(cmp);
      const rest = list.filter((c) => !pinnedCommunities.has(c.id)).sort(cmp);
      return { pinned, rest };
    }, [snap, communityQuery, communitySort, pinnedCommunities]);

    // Agent filtering & sorting
    const filteredAgents = React.useMemo(() => {
      const q = query.trim().toLowerCase();
      return allAgents.filter((a) => {
        if (!inScope(a)) return false;
        if (kpiFilter && !kpiMatches(kpiFilter, a)) return false;
        if (issueFocus && !issueFocus.pubkeys.has(a.pubkey)) return false;
        if (healthFilter === "attention" && a.health !== "down" && a.health !== "warning") return false;
        if (healthFilter !== "all" && healthFilter !== "attention" && a.health !== healthFilter) return false;
        if (stateFilter !== "all" && a.state !== stateFilter) return false;
        if (runsFilter !== "all" && a.runs !== runsFilter) return false;
        if (teamFilter !== "all" && (a.team?.kind ?? "unconfirmed") !== teamFilter) return false;
        if (q) {
          const commNames = (a.communities ?? []).map((c) => communitiesById.get(c.id)?.name ?? c.id).join(" ");
          const hay = [a.name, a.pubkey, fleetTeamLabel(a.team), a.owner?.name, a.owner?.email, a.host?.label, a.runs, a.harness, a.model, a.current?.summary, commNames, ...(a.reasons ?? [])].join(" ");
          if (!fleetMatchesQuery(hay, q)) return false;
        }
        return true;
      });
    }, [allAgents, selectedCommunity, kpiFilter, issueFocus, healthFilter, stateFilter, runsFilter, teamFilter, query, communitiesById, needsYou]);

    const sortedAgents = React.useMemo(() => {
      const dir = sort.dir === "asc" ? 1 : -1;
      const list = [...filteredAgents];
      list.sort((a, b) => {
        let diff = 0;
        if (sort.key === "name") diff = a.name.localeCompare(b.name);
        else if (sort.key === "health") diff = fleetSeverityRank(a) - fleetSeverityRank(b);
        else if (sort.key === "state") diff = fleetStateLabel(a.state).localeCompare(fleetStateLabel(b.state));
        else if (sort.key === "runs") diff = fleetRunsOn(a).localeCompare(fleetRunsOn(b));
        else if (sort.key === "communities") diff = (a.deployments?.length ?? 0) - (b.deployments?.length ?? 0);
        else if (sort.key === "lastSeen") diff = (a.lastSeen?.at ?? 0) - (b.lastSeen?.at ?? 0);
        else if (sort.key === "context") diff = (fleetFullest(a)?.context.percent ?? -1) - (fleetFullest(b)?.context.percent ?? -1);
        else diff = fleetSeverityRank(a) - fleetSeverityRank(b);
        if (diff !== 0) return diff * dir;
        return ((b.lastSeen?.at ?? 0) - (a.lastSeen?.at ?? 0)) || a.name.localeCompare(b.name);
      });
      return list;
    }, [filteredAgents, sort]);

    const handleSort = (key) => {
      setSort((prev) => prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "name" || key === "runs" || key === "state" ? "asc" : "desc" });
    };

    const hasFilters = Boolean(selectedCommunity || kpiFilter || issueFocus || healthFilter !== "all" || stateFilter !== "all" || runsFilter !== "all" || teamFilter !== "all" || kindFilter !== "all" || query.trim());
    const clearFilters = () => {
      setSelectedCommunity(null);
      setKpiFilter(null);
      setIssueFocus(null);
      setHealthFilter("all");
      setStateFilter("all");
      setRunsFilter("all");
      setTeamFilter("all");
      setKindFilter("all");
      setQuery("");
    };

    // Waiting on you: Activity's unread (DMs, mentions, replies in followed threads) from every community Buzz has open
    // here, newest first, in the same scope (a picked community) and search as the other views.
    const waiting = snap?.waiting ?? { items: [], notCounted: [] };
    const waitingItems = React.useMemo(() => {
      const q = query.trim().toLowerCase();
      return waiting.items.filter((item) => {
        if (selectedCommunity && item.communityId !== selectedCommunity) return false;
        if (kindFilter !== "all" && item.kind !== kindFilter) return false;
        if (q) {
          const who = item.sender?.name ?? agentsByKey.get(item.authorId)?.name ?? "";
          if (!fleetMatchesQuery([who, item.preview, item.communityName, item.channelName, fleetKindLabel(item.kind)].join(" "), q)) return false;
        }
        return true;
      });
    }, [waiting, selectedCommunity, kindFilter, query, agentsByKey]);
    const waitingNote = fleetWaitingNote(waiting.notCounted);
    const waitingTarget = (item) => ({ communityId: item.communityId, ...item.open });
    const waitingColumns = [
      {
        key: "from", label: "From", width: "24%",
        render: ({ item }) => {
          const agent = item.authorId ? agentsByKey.get(item.authorId) ?? null : null;
          const isAgent = !!agent || item.sender?.agent === true;
          const name = item.sender?.name ?? agent?.name ?? (item.authorId ? fleetShortKey(item.authorId) : "Unknown sender");
          const where = item.kind === "dm" ? "Direct message" : item.channelName ? `#${item.channelName}` : null;
          return h(AvatarCell, { avatar: h(Avatar, { name, picture: item.sender?.picture ?? agent?.picture, size: "tiny", shape: isAgent ? "squircle" : "circle" }) },
            Strong(name),
            isAgent ? h(FleetTeamBadge, { team: agent?.team ?? null, sender: true }) : null,
            where ? Caption(where) : null);
        },
      },
      {
        key: "community", label: "Community", width: "16%",
        render: ({ item }) => h(IconLabel, { icon: h(InitialTile, { label: item.communityName, color: fleetTileColor(item.communityId), size: 16 }) }, Caption(item.communityName)),
      },
      {
        key: "preview", label: "Message", wrap: true,
        // What kind of ask it is, in small print above what it says: no pill.
        render: ({ item }) => Lines(Line(fleetPreviewText(item.preview)), Caption(fleetKindLabel(item.kind))),
      },
      {
        key: "when", label: "When", numeric: true, width: "7rem",
        render: ({ item }) => Lines(
          Strong(item.createdAt ? fleetFormatAge(item.createdAt, now) : "—"),
          item.unreadCount > 1 ? Caption(`+${item.unreadCount - 1} more`) : null),
      },
      {
        key: "open", label: "", align: "right", width: "2.5rem",
        render: ({ item }) => h(IconButton, { label: `Open in ${item.communityName}`, glyph: "external",
          onClick: (event) => { event.stopPropagation(); jumpTo(waitingTarget(item)); } }),
      },
    ];

    // Table rows & optional grouping
    const toTableRow = (agent) => ({ id: agent.pubkey, agent });
    const tableGroups = React.useMemo(() => {
      if (groupBy === "none") return null;
      if (groupBy === "seat") return fleetSeatGroups(sortedAgents).map((g) => ({
        id: g.id, label: g.label, tone: g.tone, meta: g.meta, count: g.agents.length,
        rows: g.agents.map((agent) => ({ ...toTableRow(agent), key: `${agent.pubkey}@${g.id}` })),
      }));
      const buckets = new Map();
      const add = (id, label, tone, meta, agent) => {
        let entry = buckets.get(id);
        if (!entry) { entry = { id, label, tone, meta, rows: [] }; buckets.set(id, entry); }
        // One agent can sit in several groups (every community it is in): the row key stays unique per group.
        entry.rows.push({ ...toTableRow(agent), key: `${agent.pubkey}@${id}` });
      };
      for (const agent of sortedAgents) {
        if (groupBy === "team") {
          add(fleetTeamKey(agent.team), fleetTeamHeading(agent.team), fleetTeamTone(agent.team), agent.team?.kind === "unconfirmed" ? "Black 4 can't confirm whose computer runs these" : "", agent);
        } else if (groupBy === "community") {
          const ids = selectedCommunity ? [selectedCommunity] : (agent.communities ?? []).map((c) => c.id);
          for (const id of ids.length ? ids : ["unassigned"]) {
            const comm = communitiesById.get(id);
            add(id, comm?.name ?? "No community", fleetCommunityTone(comm), comm ? fleetSessionLabel(comm.session) : "", agent);
          }
        } else if (groupBy === "owner") {
          const ownerKey = agent.owner?.pubkey ?? agent.owner?.email ?? agent.owner?.name ?? "unknown-owner";
          const ownerLabel = agent.owner?.name ?? agent.owner?.email ?? "Unknown owner";
          add(ownerKey, ownerLabel, agent.owner?.staff ? "working" : "ok", agent.owner?.staff ? "Black 4 staff" : "", agent);
        } else if (groupBy === "host") {
          const hostKey = agent.host?.id ?? agent.runs ?? "unknown";
          const hostLabel = fleetRunsOn(agent);
          const hostTone = agent.host ? (agent.host.healthy === false ? "down" : agent.host.needsApproval ? "warning" : agent.host.healthy === true ? "ok" : "unknown") : "unknown";
          add(hostKey, hostLabel, hostTone, agent.host?.needsApproval ? "Waiting for your approval" : agent.host?.healthy === false ? "Not answering" : "", agent);
        }
      }
      const groups = [...buckets.values()].map((g) => ({ ...g, count: g.rows.length }));
      // A customer's own agents lead, then Black 4 staff, then the unconfirmed.
      if (groupBy === "team") groups.sort((x, y) => fleetTeamRank(x.rows[0].agent.team) - fleetTeamRank(y.rows[0].agent.team) || x.label.localeCompare(y.label));
      return groups;
    }, [groupBy, sortedAgents, selectedCommunity, communitiesById]);

    const columns = [
      {
        key: "name", label: "Agent", sortable: true, width: "21%",
        // The avatar keeps its place beside the name; the team sits on its own line under it, on every row.
        render: ({ agent }) => h(AvatarCell, { avatar: h(Avatar, { name: agent.name, picture: agent.picture, size: "tiny", shape: "squircle" }) },
          Strong(agent.name),
          h(FleetTeamBadge, { team: agent.team }),
          agent.owner?.name || agent.owner?.email ? Caption(agent.owner.name ?? agent.owner.email) : null),
      },
      {
        key: "health", label: "Health", sortable: true, width: "12%",
        render: ({ agent }) => agent.retired ? Lines(
          h(StatusBadge, { tone: "stopped", title: "Nothing runs it and nothing has been heard from it in 30 days" }, "Retired"),
          Caption(agent.retired.since ? `Last heard ${fleetFormatAge(Date.parse(agent.retired.since), now)} ago` : "No activity on record")) : Lines(
          h(DotLabel, { tone: fleetHealthTone(agent.health), title: agent.reasons?.join(" · ") || fleetHealthLabel(agent.health) }, fleetHealthLabel(agent.health)),
          agent.reasons?.[0] ? Caption(agent.reasons[0]) : null),
      },
      {
        key: "state", label: "Activity", sortable: true, width: "15%",
        render: ({ agent }) => Lines(
          h(DotLabel, { tone: fleetStateTone(agent.state) }, fleetStateLabel(agent.state)),
          agent.current?.summary ? Caption(agent.current.summary) : null),
      },
      {
        key: "runs", label: "Runs on", sortable: true, width: "13%",
        // One label, like the other columns: where it runs, and only a problem with that place as a second word.
        render: ({ agent }) => agent.host?.healthy === false ? h(DotLabel, { tone: "down", title: `${fleetRunsOn(agent)} isn't answering` }, fleetRunsOn(agent))
          : agent.host?.needsApproval ? h(DotLabel, { tone: "warning", title: "Waiting for you to approve your Black 4 sign-in" }, fleetRunsOn(agent))
          : Caption(fleetRunsOn(agent)),
      },
      {
        key: "communities", label: "Communities", sortable: true, width: "14%",
        render: ({ agent }) => {
          const list = agent.deployments ?? [];
          if (!list.length) return Caption(agent.black4 ? "Black 4 only" : "None");
          // Worst first: "Bravo Goods · Needs a look" before "Alpha Supply · Working".
          const first = list[0];
          return Lines(h(DotLabel, {
            tone: first.health === "ok" ? fleetStateTone(first.state) : fleetHealthTone(first.health),
            title: list.map((d) => `${d.name}: ${d.health === "down" || d.health === "warning" ? d.evidence.find((e) => e.health === d.health)?.text ?? "needs a look" : fleetStateLabel(d.state)}`).join("\n"),
          }, first.name), list.length > 1 ? Caption(list.length === 2 ? `and ${list[1].name}` : `and ${list.length - 1} more`) : null);
        },
      },
      {
        key: "context", label: "Context", sortable: true, numeric: true, width: "10%",
        // The fullest context it has anywhere, and how often it started over today. Blank when no host reports it.
        render: ({ agent }) => {
          const full = fleetFullest(agent);
          const compactions = fleetAgentCompactions(agent);
          // A compaction resets its context; the agent panel says "compactions" in full.
          const caption = compactions ? Caption(fleetPlural(compactions, "reset", "resets")) : null;
          if (!full) return compactions ? Lines(Strong("—"), caption) : Caption("—");
          return Lines(
            h(DotLabel, { tone: full.context.percent >= FLEET_CONTEXT_WARN ? "warning" : "ok", title: fleetVitalsLine({ health: full }) ?? "" }, `${Math.round(full.context.percent)}%`),
            caption);
        },
      },
      {
        key: "lastSeen", label: "Last seen", sortable: true, numeric: true, width: "9%",
        render: ({ agent }) => Lines(
          Strong(agent.lastSeen ? fleetFormatAge(agent.lastSeen.at, now) : "—"),
          Caption(fleetSourceLabel(agent.lastSeen?.source))),
      },
      {
        key: "jump", label: "", align: "right", width: "2.5rem",
        render: ({ agent }) => {
          const target = agentJumpTarget(agent);
          return h(IconButton, {
            label: `Open ${agent.name} in Buzz`,
            glyph: "external",
            disabled: !target,
            onClick: (event) => { event.stopPropagation(); jumpTo(target); },
          });
        },
      },
    ];

    // Command palette groups
    const paletteGroups = React.useMemo(() => {
      const q = paletteQuery.trim().toLowerCase();
      const attentionItems = (snap?.attention ?? [])
        .filter((i) => !q || fleetMatchesQuery(`${i.title} ${i.detail}`, q))
        .slice(0, 6)
        .map((issue, idx) => ({
          id: `issue-${idx}-${issue.agentPubkey ?? issue.communityId ?? idx}`,
          kind: "issue",
          issue,
          title: issue.title,
          subtitle: issue.detail,
          meta: issue.severity === "down" ? "Down" : "Warning",
          tone: issue.severity === "down" ? "down" : "warning",
        }));
      const agentItems = allAgents
        .filter((a) => !q
          ? a.state === "working" || a.health === "down" || a.health === "warning"
          : fleetMatchesQuery(`${a.name} ${a.owner?.name ?? ""} ${a.host?.label ?? ""} ${a.pubkey}`, q))
        .slice(0, 10)
        .map((a) => ({
          id: `agent-${a.pubkey}`,
          kind: "agent",
          agent: a,
          title: a.name,
          subtitle: `${fleetTeamLabel(a.team)} · ${a.owner?.name ?? "Unknown owner"} · ${a.host?.label ?? fleetRunsLabel(a.runs)}`,
          meta: `${fleetHealthLabel(a.health)} · ${fleetStateLabel(a.state)}`,
          tone: a.health === "down" || a.health === "warning" ? fleetHealthTone(a.health) : fleetStateTone(a.state),
        }));
      const commItems = (snap?.communities ?? [])
        .filter((c) => !q || fleetMatchesQuery(`${c.name} ${c.business?.name ?? ""}`, q))
        .slice(0, 8)
        .map((c) => ({
          id: `comm-${c.id}`,
          kind: "community",
          community: c,
          title: c.name,
          subtitle: `${fleetSessionLabel(c.session)} · ${c.counts?.agents ?? 0} agents`,
          meta: (c.counts?.unhealthy ?? 0) > 0 ? `${c.counts.unhealthy} unhealthy` : `${c.counts?.working ?? 0} working`,
          tone: fleetCommunityTone(c),
        }));
      const viewItems = !q || fleetMatchesQuery("scout room evals recipe lab scoreboard action plan", q)
        ? [{ id: "view-scout", kind: "view", view: "scout", title: "Scout Room", subtitle: "Action plan, Scoreboard, Jobs & speed, and Recipe Lab", meta: "Tab", tone: "working" }]
        : [];
      return [
        ...(attentionItems.length ? [{ label: "Needs you", items: attentionItems }] : []),
        ...(viewItems.length ? [{ label: "Views", items: viewItems }] : []),
        ...(agentItems.length ? [{ label: "Agents", items: agentItems }] : []),
        ...(commItems.length ? [{ label: "Communities", items: commItems }] : []),
      ];
    }, [snap, allAgents, paletteQuery]);

    const onPaletteSelect = (item) => {
      if (item.kind === "view") setView(item.view);
      else if (item.kind === "agent") setSelectedPubkey(item.agent.pubkey);
      else if (item.kind === "community") setSelectedCommunity(item.community.id);
      else if (item.kind === "issue") {
        if (item.issue.agentPubkey) { setSelectedPubkey(item.issue.agentPubkey); setFocusCommunity(item.issue.communityId ?? null); }
        else if (item.issue.communityId) setSelectedCommunity(item.issue.communityId);
      }
    };

    const onPaletteJump = (item) => {
      if (item.kind === "agent") jumpTo(agentJumpTarget(item.agent));
      else if (item.kind === "community") jumpTo({ communityId: item.community.id });
      else if (item.kind === "issue" && item.issue.jump) jumpTo(item.issue.jump);
      else onPaletteSelect(item);
    };

    // Source freshness pills
    const sources = snap?.sources ?? {};
    const sourceEntries = [
      { id: "buzz", label: "Buzz", ...(sources.buzz ?? { state: "unknown", at: null }) },
      { id: "platform", label: "Platform", ...(sources.platform ?? { state: "unknown", at: null }) },
      { id: "hosts", label: "Hosts", ...(sources.hosts ?? { state: "unknown", at: null }) },
    ];
    const degradedSources = sourceEntries.filter((s) => s.state !== "live");

    // Community rail row helper (uses RailRow so buttons never nest)
    const renderCommunityRow = (comm) => {
      const pinned = pinnedCommunities.has(comm.id);
      const selected = selectedCommunity === comm.id;
      const unavailable = view === "waiting" ? waiting.notCounted.find((c) => c.id === comm.id) ?? null : null;
      const countText = view === "waiting" ? fleetWaitingRailCount(waiting, comm.id)
        : comm.session === "not-open" && !comm.counts?.agents ? "—" : String(comm.counts?.agents ?? 0);
      return h(RailRow, {
        key: comm.id,
        selected,
        onClick: () => setSelectedCommunity(selected ? null : comm.id),
        leading: h(StatusDot, { tone: fleetCommunityTone(comm), size: 7 }),
        label: comm.name,
        subtitle: view === "waiting"
          ? [comm.business?.name && comm.business.name !== comm.name ? comm.business.name : null, unavailable ? fleetUnavailableReason(unavailable.reason) : fleetSessionLabel(comm.session)].filter(Boolean).join(" · ")
          : [comm.business?.name && comm.business.name !== comm.name ? comm.business.name : null, fleetSessionLabel(comm.session),
            comm.counts?.working ? `${comm.counts.working} working` : null,
            comm.counts?.unhealthy ? `${comm.counts.unhealthy} need${comm.counts.unhealthy === 1 ? "s" : ""} a look` : null].filter(Boolean).join(" · "),
        meta: countText,
        trailing: [
          h(IconButton, {
            key: "pin",
            label: pinned ? `Unpin ${comm.name}` : `Pin ${comm.name}`,
            glyph: "pin",
            onClick: (event) => { event.stopPropagation(); togglePin(comm.id); },
          }),
          h(IconButton, {
            key: "open",
            label: `Open ${comm.name}`,
            glyph: "external",
            onClick: (event) => { event.stopPropagation(); jumpTo({ communityId: comm.id }); },
          }),
        ],
      });
    };

    const railHeader = h(Stack, { gap: 2 },
      h(SearchField, { value: communityQuery, onChange: setCommunityQuery, label: "Filter communities", placeholder: "Filter communities…", width: "100%" }),
      h(Pill, {
        label: "Sort communities",
        value: communitySort,
        onChange: setCommunitySort,
        options: [
          { id: "attention", label: "Attention first" },
          { id: "active", label: "Most active" },
          { id: "name", label: "A–Z" },
        ],
      }));

    const rail = h(Stack, { gap: 2 },
      h(RailRow, {
        selected: selectedCommunity === null,
        onClick: () => setSelectedCommunity(null),
        label: `All communities (${snap?.communities?.length ?? 0})`,
        meta: view === "waiting" ? `${waiting.items.length} unread`
          : needsYou.size > 0
            ? h(CountBadge, { count: needsYou.size, label: `${needsYou.size} agents need attention` })
            : String(allAgents.length),
      }),
      visibleCommunities.pinned.length
        ? h(Fragment, null,
          Caption(`Pinned (${visibleCommunities.pinned.length})`),
          ...visibleCommunities.pinned.map(renderCommunityRow))
        : null,
      visibleCommunities.rest.length
        ? h(Fragment, null,
          visibleCommunities.pinned.length ? Caption("Communities") : null,
          ...visibleCommunities.rest.map(renderCommunityRow))
        : Caption("No matching communities"));

    // Agent detail drawer: the issue's deployment first, with its recovery action, then every community it is in.
    const deploymentTarget = (agent, d) => d.current?.channelId
      ? { communityId: d.communityId, channelId: d.current.channelId, threadId: d.current.threadId }
      : { communityId: d.communityId, agentPubkey: d.agentPubkey ?? agent.pubkey };
    const openHostEditor = (agent) => {
      say(null, null);
      const initial = { pubkey: agent.pubkey, name: agent.name ?? "", instructions: "", model: agent.model ?? "", loading: typeof bridge.readHostInstructions === "function", error: null };
      setEditDraft(initial);
      if (typeof bridge.readHostInstructions === "function") {
        Promise.resolve(bridge.readHostInstructions(agent))
          .then((text) => setEditDraft((cur) => cur && cur.pubkey === agent.pubkey ? { ...cur, instructions: String(text ?? ""), loading: false } : cur))
          .catch((error) => setEditDraft((cur) => cur && cur.pubkey === agent.pubkey ? { ...cur, loading: false, error: String(error?.message ?? error) } : cur));
      }
    };
    const saveHostEditor = (agent) => {
      if (!editDraft || editDraft.pubkey !== agent.pubkey) return;
      const changes = { name: editDraft.name, instructions: editDraft.instructions, model: editDraft.model };
      runAction(`save:${agent.pubkey}`, () => bridge.saveHostEdit(agent, changes), (result) => {
        setEditDraft(null);
        store.refresh?.({ remote: true });
        const failed = (result?.receipts ?? []).filter((r) => r.state === "error").length;
        return failed ? `${agent.name} updated with ${failed} failure${failed === 1 ? "" : "s"}.` : `Saved ${changes.name?.trim() || agent.name}.`;
      });
    };
    const editAgent = (agent, d) => {
      if (agent.can?.edit?.via === "host" && typeof bridge.saveHostEdit === "function") {
        openHostEditor(agent);
        return;
      }
      runAction(`edit:${agent.pubkey}`, () => bridge.editAgent?.(agent, d?.communityId ?? null));
    };
    const deployAgent = (agent, communityId, targetHostId) => {
      const place = communitiesById.get(communityId)?.name ?? communityId;
      runAction(`deploy:${agent.pubkey}:${communityId}`, () => bridge.deployAgent(agent, communityId, targetHostId), (result) => {
        store.refresh?.({ remote: true });
        // Joined, but Buzz doesn't list it there yet: the row offers a check, never a second join.
        return result?.confirmed ? `${agent.name} joined ${place}.` : `Buzz accepted ${agent.name} into ${place}, but doesn't list it there yet.`;
      });
    };
    // Every community at once: Buzz makes an agent only in the selected community, so this steps through them in turn
    // and then returns to where the person was.
    const deployAll = (agent, ids, targetHostId) => {
      runAction(`deploy-all:${agent.pubkey}`, async () => {
        const start = bridge.selectedCommunity?.() ?? null;
        const added = [];
        const failed = [];
        for (const id of ids) {
          const place = communitiesById.get(id)?.name ?? id;
          try { await bridge.deployAgent(agent, id, targetHostId); added.push(place); } catch (error) { failed.push(`${place}: ${error?.message ?? error}`); }
        }
        if (start && bridge.openTarget) { try { await bridge.openTarget({ communityId: start }); } catch {} }
        store.refresh?.({ remote: true });
        if (failed.length) throw new Error(`${added.length ? `Added ${agent.name} to ${added.join(", ")}. ` : ""}Couldn't add it to ${failed.join("; ")}`);
        return added;
      }, (added) => `Added ${agent.name} to ${added.join(", ")}.`);
    };
    // What each alert asks of the person, as one action: approve, open the agent, see a host's agents, or reconnect.
    const issueAction = (issue) => {
      if (issue.approval) return {
        label: busy === "approve" ? "Approving…" : "Approve in browser",
        run: () => runAction("approve", () => store.approve?.(), (ok) => { store.refresh?.({ remote: true }); return ok ? "Approved. Checking the hosts again." : "Nothing is waiting for approval any more."; }),
      };
      if (issue.agentPubkey) return { label: "See agent", run: () => { setSelectedPubkey(issue.agentPubkey); setFocusCommunity(issue.communityId ?? null); } };
      if (issue.hostId && issue.agents?.length) return {
        label: `See ${issue.agents.length} agent${issue.agents.length === 1 ? "" : "s"}`,
        run: () => { clearFilters(); setIssueFocus({ label: issue.title, pubkeys: new Set(issue.agents) }); setView("agents"); },
      };
      const place = issue.communityId ?? issue.communityIds?.[0] ?? null;
      if (place) return { label: issue.communityIds?.length > 1 ? `Open ${communitiesById.get(place)?.name ?? "the first"}` : "Open in Buzz", run: () => jumpTo({ communityId: place }) };
      return null;
    };
    const drawer = selectedAgent ? (() => {
      const agent = selectedAgent;
      const deployments = agent.deployments ?? [];
      const chosen = deployments.find((d) => d.communityId === focusCommunity) ?? null;
      const focus = chosen ?? deployments.find((d) => d.health === "down" || d.health === "warning") ?? null;
      const ordered = chosen ? [chosen, ...deployments.filter((d) => d !== chosen)] : deployments;
      const focusBad = focus && (focus.health === "down" || focus.health === "warning");
      const canEdit = !!agent.can?.edit?.scope && (agent.can.edit.via === "host" ? typeof bridge.saveHostEdit === "function" : typeof bridge.editAgent === "function");
      // Only a place with a channel is a conversation: a stuck turn Buzz couldn't place ({channelId: null}) keeps "Open in".
      const where = focus ? (focus.evidence.find((e) => e.where?.channelId)?.where ?? (focus.current?.channelId ? { channelId: focus.current.channelId, threadId: focus.current.threadId } : null)) : null;
      const destinations = agent.can?.deploy?.destinations ?? null;
      if (editDraft && editDraft.pubkey === agent.pubkey) {
        const peerCount = agent.definitionPeers?.length ?? 1;
        const totalCommunities = peerCount > 1
          ? new Set(agent.definitionPeers.flatMap((p) => p.communities ?? [])).size
          : deployments.length;
        return h(Subview, { header: h(PanelHeader, {
          title: `Edit ${agent.name}`,
          navigation: h(IconButton, { glyph: "back", label: `Back to ${agent.name}`, onClick: () => setEditDraft(null) }),
        }) }, h(PanelBody, null, h(Stack, { gap: 4 },
          peerCount > 1 ? h(Notice, { title: `${agent.name} runs in ${totalCommunities} communities` },
            Caption(`Saving updates every copy (${peerCount}) and each community confirms the change.`))
            : Caption(`Saving updates ${agent.name} across ${deployments.length === 1 ? "its community" : `all ${deployments.length} communities`} on ${agent.host?.label ?? "its host"}.`),
          editDraft.error ? Alert(editDraft.error) : null,
          h(Group, { layout: "rows" },
            h(Row, { title: "Name", trailing: h(Input, { "aria-label": "Agent name", value: editDraft.name, disabled: busy === `save:${agent.pubkey}`,
              onChange: (event) => setEditDraft((cur) => cur ? { ...cur, name: event.target.value } : cur) }) }),
            h(Row, { title: "Model", description: "Leave unchanged to keep the current model.", trailing: h(Input, { "aria-label": "Agent model", value: editDraft.model, disabled: busy === `save:${agent.pubkey}`,
              placeholder: "Default model", onChange: (event) => setEditDraft((cur) => cur ? { ...cur, model: event.target.value } : cur) }) })),
          h(TextField, {
            label: "Instructions",
            description: editDraft.loading ? "Loading current instructions from the host…" : "Shared across every community this agent serves.",
            value: editDraft.instructions,
            disabled: editDraft.loading || busy === `save:${agent.pubkey}`,
            rows: 6,
            onChange: (value) => setEditDraft((cur) => cur ? { ...cur, instructions: value } : cur),
          }),
          h(Actions, null,
            h(Button, { variant: "prominent", size: "sm", loading: busy === `save:${agent.pubkey}`, disabled: editDraft.loading || !editDraft.name.trim(),
              onClick: () => saveHostEditor(agent) }, "Save"),
            h(Button, { variant: "outline", size: "sm", disabled: busy === `save:${agent.pubkey}`, onClick: () => setEditDraft(null) }, "Cancel")),
          notice ? (notice.tone === "danger" ? Alert(notice.text) : Caption(notice.text)) : null)));
      }
      if (addingFor === agent.pubkey && destinations) {
        const isHostDeploy = agent.can?.deploy?.via === "host";
        const deployHosts = isHostDeploy ? (snap?.hosts ?? []).filter((host) => host.healthy !== false) : [];
        const defaultHostId = agent.can?.deploy?.hostId ?? agent.host?.id ?? deployHosts[0]?.id ?? null;
        const activeHostId = deployHostId && deployHosts.some((host) => host.id === deployHostId) ? deployHostId : defaultHostId;
        // Membership can update while Buzz is showing the destination. Keep the result visible on return.
        const newlyListed = deployments.filter((d) => bridge.joinState?.(agent.pubkey, d.communityId));
        const choices = [...newlyListed, ...destinations.filter((d) => d.membership !== "unknown"),
          ...destinations.filter((d) => d.membership === "unknown")];
        const rows = choices.map((dest) => {
          const id = dest.communityId;
          const place = communitiesById.get(id)?.name ?? id;
          const joined = bridge.joinState?.(agent.pubkey, id);
          let action, description;
          if (joined === "adding") {
            action = h(Button, { size: "sm", loading: true, disabled: true }, "Adding");
          } else if (joined === "pending") {
            description = "Buzz accepted the request. Waiting for membership confirmation.";
            action = h(Button, { size: "sm", onClick: () => checkJoin(agent, id, place) }, "Check membership");
          } else if (joined === "confirmed") {
            description = "Joined";
            action = h(Button, { size: "sm", onClick: () => jumpTo({ communityId: id, agentPubkey: agent.pubkey }) }, "Open");
          } else if (dest.membership === "unknown") {
            description = "Open this community to check its agent list.";
            action = h(Button, { size: "sm", disabled: !bridge.openTarget, onClick: () => jumpTo({ communityId: id }) }, "Open");
          } else {
            action = h(Button, { size: "sm", variant: "outline", "aria-label": `Add ${agent.name} to ${place}`,
              disabled: !!busy || typeof bridge.deployAgent !== "function", onClick: () => deployAgent(agent, id, isHostDeploy ? activeHostId : undefined) }, "Add");
          }
          return h(Row, { key: id, title: place, description, trailing: action });
        });
        return h(Subview, { header: h(PanelHeader, {
          title: `Add ${agent.name} to a community`,
          navigation: h(IconButton, { glyph: "back", label: `Back to ${agent.name}`, onClick: () => showDestinations(null) }),
        }) }, h(PanelBody, null, h(Stack, { gap: 4 },
          Caption(isHostDeploy
            ? "Add creates a dedicated agent in that community from this specialist's definition, with its own key, memory and permissions."
            : "Add opens the community in Buzz. The agent keeps its settings and starts there with fresh memory and Attention."),
          isHostDeploy && deployHosts.length > 1 ? h(Group, { layout: "rows" },
            h(Row, {
              title: "Deploy on host",
              description: "Choose the machine or customer VM that will run this community's agent.",
              trailing: h(Pill, {
                label: "Deploy on host",
                value: activeHostId,
                onChange: setDeployHostId,
                options: deployHosts.map((host) => ({ id: host.id, label: host.label })),
              }),
            })) : null,
          (() => {
            const addable = isHostDeploy ? destinations.filter((d) => d.membership === "absent" && !bridge.joinState?.(agent.pubkey, d.communityId)) : [];
            return addable.length > 1 ? h(Actions, null, h(Button, {
              variant: "prominent", size: "sm", loading: busy === `deploy-all:${agent.pubkey}`, disabled: !!busy || typeof bridge.deployAgent !== "function",
              onClick: () => deployAll(agent, addable.map((d) => d.communityId), activeHostId),
            }, `Add to all ${addable.length}`)) : null;
          })(),
          rows.length ? h(Group, { layout: "rows" }, ...rows) : Caption("Already in all your communities."),
          destinations.some((dest) => dest.membership === "unknown") ? h(Button, {
            size: "sm", variant: "ghost", onClick: () => store.refresh?.({ remote: true }),
          }, "Refresh community list") : null,
          notice ? (notice.tone === "danger" ? Alert(notice.text) : Caption(notice.text)) : null)));
      }
      return h(Subview, {
        header: h(PanelHeader, {
          title: agent.name,
          actions: [h(IconButton, { key: "close", label: "Close agent details", glyph: "x", onClick: () => { setSelectedPubkey(null); setFocusCommunity(null); } })],
        }),
      }, h(PanelBody, null,
        h(Stack, { gap: 4 },
          h(ChipRow, null,
            h(Avatar, { name: agent.name, picture: agent.picture, size: "compact", shape: "squircle" }),
            Lines(
              h(ChipRow, null, h(FleetTeamBadge, { team: agent.team }), Strong(agent.owner?.name ?? agent.owner?.email ?? "Unknown owner")),
              Caption(agent.team?.why ?? ""),
              Caption([fleetRunsLabel(agent.runs), agent.harness, agent.model].filter(Boolean).join(" · ")),
              agent.black4?.blocked ? Alert("Its key is blocked in Black 4") : null)),

          focusBad ? h(Notice, { title: `Needs a look in ${focus.name}` },
            ...focus.evidence.filter((e) => e.health === "down" || e.health === "warning").map((e, i) =>
              Line(`${e.text}${e.at ? ` · ${fleetAgo(Date.parse(e.at), now)}` : ""} · ${fleetSourceLabel(e.source)}`, { key: i, danger: e.health === "down" })),
            h(Actions, null,
              canEdit ? h(Button, { key: "edit", variant: "prominent", size: "sm", loading: busy === `edit:${agent.pubkey}`, onClick: () => editAgent(agent, focus) }, `Edit ${agent.name}`) : null,
              where ? h(Button, { key: "conv", variant: canEdit ? "outline" : "prominent", size: "sm", onClick: () => jumpTo({ communityId: focus.communityId, ...where }) }, "Open the conversation") : null,
              h(Button, { key: "comm", variant: "outline", size: "sm", onClick: () => jumpTo({ communityId: focus.communityId, agentPubkey: focus.agentPubkey ?? agent.pubkey }) }, `Open in ${focus.name}`)),
            canEdit ? null : Caption(agent.can?.edit?.reason ?? "")) : null,

          h(Actions, null,
            !focusBad && chosen ? h(Button, { key: "jump", variant: "prominent", size: "sm", onClick: () => jumpTo(deploymentTarget(agent, chosen)) }, `Open in ${chosen.name}`)
              : !focusBad && agent.current ? h(Button, { key: "jump", variant: "prominent", size: "sm", onClick: () => jumpTo(agentJumpTarget(agent)) },
                `Open in ${communitiesById.get(agent.current.communityId)?.name ?? "Buzz"}`) : null,
            !focusBad && canEdit ? h(Button, { key: "edit", variant: agent.current || chosen ? "outline" : "prominent", size: "sm", loading: busy === `edit:${agent.pubkey}`, onClick: () => editAgent(agent, chosen) }, "Edit") : null,
            destinations?.length ? h(Button, {
              key: "add", size: "sm", variant: "outline", onClick: () => { say(null, null); showDestinations(agent.pubkey); },
            }, "Add to community") : null,
            h(Button, {
              key: "copy-key", variant: "ghost", size: "sm",
              onClick: () => { try { globalThis.navigator?.clipboard?.writeText?.(agent.pubkey); } catch {} setCopiedKey(agent.pubkey); },
            }, copiedKey === agent.pubkey ? "Copied key" : fleetShortKey(agent.pubkey))),
          destinations === null ? Caption(agent.can?.deploy?.reason ?? "Add this agent from the computer that runs it.")
            : !destinations.length ? Caption("Already in all your communities.") : null,
          agent.can?.deploy?.via === "host" && typeof bridge.setEverywhere === "function" ? (() => {
            const state = bridge.everywhere?.(agent) ?? { on: false, note: null };
            const notePlace = state.note ? communitiesById.get(state.note.communityId)?.name ?? state.note.communityId : null;
            return h(Fragment, null,
              h(Group, { layout: "rows" }, h(SwitchRow, {
                label: "Also join new communities",
                description: state.on
                  ? `When you open a community you join from now on, ${agent.name} gets its own copy there. Use Add for the ones you're already in.`
                  : `Off: ${agent.name} joins only the communities you add it to.`,
                checked: state.on,
                onCheckedChange: (on) => bridge.setEverywhere(agent, on),
              })),
              state.note ? (state.note.tone === "danger" ? Alert(`${notePlace}: ${state.note.text}`) : Caption(`${notePlace}: ${state.note.text}`)) : null);
          })() : null,
          !focusBad && !canEdit && agent.can?.edit?.reason ? Caption(agent.can.edit.reason) : null,
          (() => {
            const hostReceipts = bridge.syncReceipts?.(agent.pubkey, agent) ?? [];
            const receiptItems = hostReceipts.length
              ? hostReceipts.map((r) => {
                const place = communitiesById.get(r.communityId)?.name ?? r.communityId;
                if (r.state === "error") return { state: "error", label: `Failed in ${place}: ${r.error}` };
                if (r.state === "pending") return { state: "pending", label: `Pending in ${place}` };
                if (r.state === "after-turn") return { state: "after-turn", label: `After its turn in ${place}` };
                return { state: "confirmed", label: `Updated in ${place}` };
              })
              : ordered.filter((d) => d.sync).map((d) => {
                if (d.sync.state === "confirmed") return { state: "confirmed", label: `Confirmed in ${d.name}` };
                if (d.sync.state === "drift") return { state: "drift", label: `Still shows "${d.sync.publishedName}" in ${d.name}` };
                if (d.sync.state === "pending") return { state: "pending", label: `Publishing in ${d.name}` };
                return { state: "unverified", label: `Open ${d.name} to confirm` };
              });
            if (!receiptItems.length) return null;
            const summary = receiptItems.map((i) => i.label).join(" · ");
            return receiptItems.some((i) => i.state === "drift" || i.state === "error") ? Alert(summary) : Caption(summary);
          })(),
          canEdit && agent.can?.edit?.via === "buzz" && deployments.length > 1 ? Caption("Instructions and model are shared on this Mac; profile name publishes per community. Picture, memory and Attention stay per community.") : null,
          canEdit && agent.can?.edit?.via === "host" && (deployments.length > 1 || (agent.definitionPeers?.length ?? 0) > 1)
            ? Caption(agent.definitionPeers?.length > 1
              ? `One agent in ${new Set(deployments.map((d) => d.communityId)).size} communities, with its own copy in each. Edits apply to every copy and each community confirms them; memory and permissions stay per community.`
              : `Name, instructions and model are shared across all ${deployments.length} communities on ${agent.host?.label ?? "this host"}; memory and permissions stay per community.`)
            : null,

          h(Group, { layout: "rows" },
            ...(ordered.length ? ordered.map((d) => {
              const receipt = bridge.receiptFor?.(agent.pubkey, d.communityId, agent) ?? null;
              return h(Row, {
                key: `${d.agentPubkey ?? agent.pubkey}@${d.communityId}`,
                title: d.name,
                description: fleetWithVitals(h, Fragment, [
                  d.health === "down" || d.health === "warning" ? d.evidence.find((e) => e.health === d.health)?.text : d.current?.summary ?? null,
                  receipt?.text ?? d.sync?.text ?? null,
                  d.host ? `${d.host.label}${d.host.healthy === false ? " (not answering)" : ""}` : fleetRunsLabel(d.runs),
                  d.lastSeen ? `seen ${fleetAgo(d.lastSeen.at, now)}` : d.health === "unknown" ? (d.evidence.find((e) => e.health === "unknown")?.text ?? "No observation from this community yet") : null,
                ].filter(Boolean).join(" · "), d.vitals),
                trailing: h(ChipRow, null,
                  h(StatusBadge, { tone: d.health === "ok" ? fleetStateTone(d.state) : fleetHealthTone(d.health) }, d.health === "ok" ? fleetStateLabel(d.state) : fleetHealthLabel(d.health)),
                  h(IconButton, { label: `Open ${agent.name} in ${d.name}`, glyph: "external", onClick: () => jumpTo(deploymentTarget(agent, d)) })),
              });
            }) : [h(Row, { key: "none", title: "Not in any community this computer can see", description: agent.black4?.lastCalledAt ? `Called Black 4 ${fleetAgo(agent.black4.lastCalledAt, now)}` : undefined })])),

          agent.black4 ? h(Group, { layout: "rows" }, h(Row, {
            title: "Black 4",
            description: [agent.black4.ownerEmail, agent.black4.seats?.length ? `${agent.black4.seats.length} businesses` : null].filter(Boolean).join(" · ") || undefined,
            trailing: agent.black4.blocked ? Alert("Key blocked")
              : Value(agent.black4.lastCalledAt ? `Last call ${fleetAgo(agent.black4.lastCalledAt, now)}` : "Linked"),
          })) : null)));
    })() : null;

    // Header actions
    const headerActions = [
      h(Button, {
        key: "palette", size: "sm", variant: "outline",
        onClick: () => setPaletteOpen(true),
      }, h(ChipRow, null, "Jump", h(Kbd, null, "⌘K"))),
      // Only a gap is worth the header's room: all sources live says nothing.
      degradedSources.length || sourcesOpen ? h(Button, {
        key: "sources", size: "sm", variant: "subtle",
        onClick: () => setSourcesOpen((v) => !v),
      }, h(ChipRow, null,
        h(StatusDot, { tone: degradedSources.length ? "warning" : "ok", size: 7 }),
        `${sourceEntries.length - degradedSources.length}/${sourceEntries.length} sources live`)) : null,
      h(IconButton, {
        key: "refresh", label: "Refresh fleet", glyph: "refresh", large: true,
        disabled: data.loading,
        onClick: () => store.refresh?.(view === "subscriptions" ? { remote: true } : undefined),
      }),
    ];

    // Communities view: one tile per community, its agents as status rings, worst first.
    const byCommunity = React.useMemo(() => {
      const map = new Map();
      for (const agent of allAgents) for (const d of agent.deployments ?? []) {
        if (!map.has(d.communityId)) map.set(d.communityId, []);
        map.get(d.communityId).push({ agent, d });
      }
      for (const list of map.values()) list.sort((x, y) => fleetTeamRank(x.agent.team) - fleetTeamRank(y.agent.team) || (FLEET_HEALTH_RANK[x.d.health] ?? 2) - (FLEET_HEALTH_RANK[y.d.health] ?? 2)
        || (x.d.state === "working" ? -1 : 0) - (y.d.state === "working" ? -1 : 0) || x.agent.name.localeCompare(y.agent.name));
      return map;
    }, [allAgents]);
    const viewTabs = h(Tabs, { key: "view", label: "View", value: view, onChange: setView,
      items: [{ value: "overview", label: "Overview" }, { value: "agents", label: "Agents" },
        { value: "waiting", label: waiting.items.length ? `Waiting on you (${waiting.items.length})` : "Waiting on you" },
        { value: "subscriptions", label: "Subscriptions" }, { value: "scout", label: "Scout Room" }] });
    // Table toolbar
    const waitingHeader = h(Toolbar, {
      trailing: [
        h(Fragment, { key: "count" }, Caption(fleetWaitingCount(waiting.items, waitingItems, { scopeId: selectedCommunity, scopeName, filtered: kindFilter !== "all" || Boolean(query.trim()),
          unavailable: Boolean(selectedCommunity && waiting.notCounted.some((c) => c.id === selectedCommunity)) }))),
        waitingNote && waiting.items.length && !(selectedCommunity && waiting.notCounted.some((c) => c.id === selectedCommunity))
          ? h(Fragment, { key: "note" }, Caption(waitingNote)) : null,
        hasFilters ? h(Button, { key: "clear", size: "sm", variant: "ghost", onClick: clearFilters }, "Clear") : null,
      ].filter(Boolean),
    },
      viewTabs,
      h(SearchField, { key: "q", value: query, onChange: setQuery, inputRef: searchRef, label: "Search what's waiting", placeholder: "Search sender, message, community…  /", width: "16rem" }),
      h(Pill, {
        key: "kind", label: "Kind filter", value: kindFilter, onChange: setKindFilter,
        options: [
          { id: "all", label: "Kind: All" },
          { id: "dm", label: "DMs" },
          { id: "mention", label: "Mentions" },
          { id: "thread", label: "Thread replies" },
          { id: "other", label: "Marked unread" },
        ],
      }));
    const subscriptions = useSubscriptionUsage({
      active: (view === "subscriptions" || view === "overview") && !!snap, openTab: () => setView("subscriptions"), inventory: snap?.subscriptions, agents: data.snapshot?.agents ?? [], communities: snap?.communities ?? [], now, busy, viewTabs,
      openAgent: pubkey => { setView("agents"); setSelectedCommunity(null); setSelectedPubkey(pubkey); setFocusCommunity(null); },
      approve: () => runAction("approve", () => store.approve?.(), (ok) => {
        store.refresh?.({ remote: true });
        return ok ? "Approved. Checking the hosts again." : "Nothing is waiting for approval any more.";
      }),
    });
    const scout = useScoutRoom({
      active: view === "scout" && !!snap,
      agents: data.snapshot?.agents ?? [],
      communities: snap?.communities ?? [],
      businesses: snap?.businesses ?? [],
      now,
      viewTabs,
      openAgent: (pubkey) => { setView("agents"); setSelectedCommunity(null); setSelectedPubkey(pubkey); setFocusCommunity(null); },
    });
    const mainHeader = view === "subscriptions" ? subscriptions?.header
      : view === "scout" ? scout?.header
      : view === "overview" ? h(Toolbar, { trailing: [h(Fragment, { key: "at" }, Caption(snap ? `Updated ${fleetFormatAge(snap.at, now)}` : "")), retiredToggle].filter(Boolean) }, viewTabs)
      : view === "waiting" ? waitingHeader : h(Toolbar, {
      trailing: [
        h(Fragment, { key: "count" }, Caption(`Showing ${sortedAgents.length} of ${scopeAgents.length}${scopeName ? ` in ${scopeName}` : ""}${issueFocus ? ` · ${issueFocus.label}` : ""}`)),
        retiredToggle,
        hasFilters ? h(Button, { key: "clear", size: "sm", variant: "ghost", onClick: clearFilters }, "Clear") : null,
      ].filter(Boolean),
    },
      viewTabs,
      h(SearchField, { key: "q", value: query, onChange: setQuery, inputRef: searchRef, label: "Search agents", placeholder: "Search agent, owner, host, channel…  /", width: "16rem" }),
      h(Pill, {
        key: "group", label: "Group by", value: groupBy, onChange: setGroupBy,
        options: [
          { id: "team", label: "Group: Team" },
          { id: "none", label: "Group: None" },
          { id: "community", label: "Group: Community" },
          { id: "owner", label: "Group: Owner" },
          { id: "host", label: "Group: Runs on" },
          { id: "seat", label: "Group: Host sign-in" },
        ],
      }),
      h(Pill, {
        key: "team", label: "Team filter", value: teamFilter, onChange: setTeamFilter,
        options: [
          { id: "all", label: "Team: All" },
          { id: "customer", label: "Customer agents" },
          { id: "staff", label: "Black 4 staff" },
          { id: "unconfirmed", label: "Team unconfirmed" },
        ],
      }),
      h(Pill, {
        key: "health", label: "Health filter", value: healthFilter, onChange: setHealthFilter,
        options: [
          { id: "all", label: "Health: All" },
          { id: "attention", label: "Needs attention" },
          { id: "down", label: "Down" },
          { id: "warning", label: "Warning" },
          { id: "ok", label: "Healthy" },
          { id: "unknown", label: "Unknown" },
        ],
      }),
      h(Pill, {
        key: "state", label: "State filter", value: stateFilter, onChange: setStateFilter,
        options: [
          { id: "all", label: "State: All" },
          { id: "working", label: "Working" },
          { id: "idle", label: "Idle" },
          { id: "stopped", label: "Stopped" },
          { id: "error", label: "Error" },
          { id: "unknown", label: "Unknown" },
        ],
      }),
      h(Pill, {
        key: "runs", label: "Runs filter", value: runsFilter, onChange: setRunsFilter,
        options: [
          { id: "all", label: "Runs: All" },
          { id: "this-mac", label: "This Mac" },
          { id: "hosted", label: "Hosted" },
          { id: "machine", label: "Black 4 machine" },
          { id: "cloud", label: "Customer cloud" },
          { id: "someone-else", label: "Someone else" },
          { id: "unknown", label: "Unknown" },
        ],
      }));

    // Body content
    let content;
    if (data.error && !snap) {
      content = h(PanelBody, null, h(Failure, { message: String(data.error?.message ?? data.error), retry: () => store.refresh?.() }));
    } else if (!snap) {
      content = h(PanelBody, null, h(Skeleton, { layout: "list" }));
    } else {
      const strip = h(Fragment, null,
        view !== "agents" ? null : h(ActivityStrip, {
          label: "Fleet status matrix",
          lead: `${kpiCounts.total} agent${kpiCounts.total === 1 ? "" : "s"}${scopeName ? ` in ${scopeName}` : ""}`,
          segments: kpiSegments,
          activeId: kpiFilter,
          // Chips count agents, so a click shows agents: tiles would answer in communities ("4 of 5") instead.
          onSelect: (id) => { setKpiFilter(id); if (id && view !== "agents") setView("agents"); },
          sparkline,
          trailing: Caption(`Updated ${fleetFormatAge(snap.at, now)}`),
        }),
        notice ? h(ChipRow, null, notice.tone === "danger" ? Alert(notice.text) : Caption(notice.text),
          h(IconButton, { label: "Dismiss", glyph: "x", onClick: () => setNotice(null) })) : null,
        sourcesOpen ? h(Notice, { title: "Telemetry sources" },
          ...sourceEntries.map((s) => h(ChipRow, { key: s.id },
            h(StatusBadge, { tone: fleetSourceTone(s.state) }, `${s.label}: ${s.state}`),
            Caption(`${s.at ? fleetFormatAge(s.at, now) : "never"}${s.note ? ` · ${s.note}` : ""}`)))) : null);

      const lane = h(AttentionLane, {
        title: "Needs you",
        countLabel: (n) => `${n} alert${n === 1 ? "" : "s"}`,
        items: (snap.attention ?? []).map((issue) => ({ ...issue, action: issueAction(issue)?.label ?? null })),
        collapsed: laneCollapsed,
        onToggle: () => setLaneCollapsed((v) => !v),
        onSelect: (issue) => issueAction(issue)?.run(),
        onAction: (issue) => issueAction(issue)?.run(),
        onJump: (issue) => jumpTo(issue.jump),
      });

      // Overview: what needs you, every community as one quiet line, a line per subscription provider.
      const needsItems = snap.attention ?? [];
      // Waiting on you leads: the conversations themselves, newest first, each one click from opening (Joey, 2026-12-09).
      const newestWaiting = [...waiting.items].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      const waitingSection = h(ListSection, { title: "Waiting on you", meta: waiting.items.length ? String(waiting.items.length) : waitingNote ? null : "Nothing waiting",
        action: waiting.items.length ? h(Button, { size: "sm", variant: "ghost", onClick: () => setView("waiting") }, "See all") : null },
        ...newestWaiting.slice(0, 6).map((item) => {
          const agent = item.authorId ? agentsByKey.get(item.authorId) ?? null : null;
          const name = item.sender?.name ?? agent?.name ?? (item.authorId ? fleetShortKey(item.authorId) : "Someone");
          return h(ListRow, { key: `${item.communityId}|${item.id}`,
            leading: h(Avatar, { name, picture: item.sender?.picture ?? agent?.picture, size: "tiny", shape: agent || item.sender?.agent ? "squircle" : "circle" }),
            title: name, subtitle: fleetPreviewText(item.preview, 120),
            figures: [item.communityName, item.createdAt ? fleetFormatAge(item.createdAt, now) : null],
            onClick: () => jumpTo(waitingTarget(item)) });
        }),
        waiting.items.length > 6 ? h(ListRow, { key: "more", title: `${waiting.items.length - 6} more`, onClick: () => setView("waiting") }) : null,
        !waiting.items.length ? h(ListRow, { key: "none", tone: "ok", title: "Nothing is waiting on you", subtitle: waitingNote ?? "DMs, mentions and replies from every community show up here." }) : null);
      const needsSection = !needsItems.length ? null : h(ListSection, { title: "Needs you" },
        ...needsItems.slice(0, 8).map((issue, index) => {
          const action = issueAction(issue);
          return h(ListRow, { key: issue.id ?? `${issue.title}-${index}`, tone: issue.severity === "down" ? "down" : "warning", title: issue.title, subtitle: issue.detail,
            onClick: () => action?.run(),
            trailing: [action ? h(Button, { key: "act", size: "sm", variant: "outline", onClick: () => action.run() }, action.label) : null,
              issue.jump ? h(IconButton, { key: "open", label: `Open ${issue.title}`, glyph: "external", onClick: () => jumpTo(issue.jump) }) : null].filter(Boolean) });
        }),
        needsItems.length > 8 ? h(ListRow, { key: "more", title: `${needsItems.length - 8} more`, onClick: () => setView("agents") }) : null,
        null);
      const overviewCommunities = [...visibleCommunities.pinned, ...visibleCommunities.rest];
      const communitiesSection = h(ListSection, { title: "Communities", meta: fleetPlural(overviewCommunities.length, "community", "communities") },
        ...overviewCommunities.map((c) => {
          const rows = byCommunity.get(c.id) ?? [];
          const status = fleetTileStatus(c, rows);
          const down = rows.filter((r) => r.d.health === "down").length;
          const working = rows.filter((r) => r.d.state === "working").length;
          return h(ListRow, { key: c.id, leading: h(InitialTile, { label: c.name, src: typeof c.icon === "string" ? c.icon : null, color: fleetTileColor(c.id), size: 20 }),
            title: c.name, subtitle: [c.business?.name && c.business.name !== c.name ? c.business.name : null, c.session !== "live" ? fleetSessionLabel(c.session) : null,
              fleetTileHeadline(rows)].filter(Boolean).join(" · "),
            figures: [down ? h(ToneText, { tone: "down" }, `${down} down`) : status.tone === "warning" && c.session === "live" ? h(ToneText, { tone: "warning" }, status.text) : null,
              working ? h(ToneText, { tone: "working", dot: true }, `${working} working`) : null,
              fleetPlural(rows.length, "agent", "agents")],
            onClick: () => { setSelectedCommunity(c.id); setView("agents"); },
            trailing: h(IconButton, { label: `Open ${c.name} in Buzz`, glyph: "external", onClick: () => jumpTo({ communityId: c.id }) }) });
        }));
      const overviewMain = h(CenteredScroll, { maxWidth: "60rem" }, waitingSection, needsSection, communitiesSection, subscriptions?.overview ?? null);

      const table = h(DataTable, {
        label: "Fleet agents",
        columns,
        rows: tableGroups ? [] : sortedAgents.map(toTableRow),
        groups: tableGroups,
        sort,
        onSort: handleSort,
        selectedId: selectedPubkey,
        onSelect: (row) => { setSelectedPubkey(row.id); setFocusCommunity(selectedCommunity ?? null); },
        onActivate: (row) => { setSelectedPubkey(row.id); setFocusCommunity(selectedCommunity ?? null); },
        empty: h(EmptyState, {
          glyph: "robot",
          title: allAgents.length ? "No agents match these filters" : "No agents discovered yet",
          description: allAgents.length ? "Try clearing a filter or searching across all communities." : "Open a community or connect an agent host to see fleet activity.",
          action: hasFilters ? h(Button, { variant: "outline", size: "sm", onClick: clearFilters }, "Clear filters") : null,
          frame: "none",
        }),
      });

      // Waiting on you: a row is one conversation; clicking it opens that conversation in its community.
      const selectedUnavailable = selectedCommunity ? waiting.notCounted.find((c) => c.id === selectedCommunity) ?? null : null;
      const waitingTable = h(DataTable, {
        label: "Waiting on you",
        columns: waitingColumns,
        rows: waitingItems.map((item) => ({ id: item.id, item })),
        onSelect: (row) => jumpTo(waitingTarget(row.item)),
        onActivate: (row) => jumpTo(waitingTarget(row.item)),
        empty: selectedUnavailable ? h(EmptyState, {
          glyph: "inbox",
          title: `Open ${scopeName} in Buzz to see its unread conversations`,
          description: selectedUnavailable.reason === "not-connected" ? "Buzz isn't connected to it right now, so its unread conversations can't be counted here."
            : selectedUnavailable.reason === "not-open" ? "It isn't open on this computer, so its unread conversations can't be counted here."
              : "Its Buzz doesn't share what's unread with plugins, so its unread conversations can't be counted here.",
          action: h(Button, { variant: "prominent", size: "sm", onClick: () => jumpTo({ communityId: selectedUnavailable.id }) }, "Open in Buzz"),
          frame: "none",
        }) : h(EmptyState, {
          glyph: "inbox",
          title: waiting.items.length ? "No conversations match these filters"
            : waitingNote ? "Nothing is waiting on you in the communities Buzz can read" : "Nothing is waiting on you",
          description: waiting.items.length ? "Try clearing a filter or searching across all communities."
            : waitingNote ?? "DMs, mentions of you and replies in threads you follow show up here, from every community.",
          action: hasFilters ? h(Button, { variant: "outline", size: "sm", onClick: clearFilters }, "Clear filters") : null,
          frame: "none",
        }),
      });

      content = h(CommandWorkspace, {
        label: "Command Center",
        strip,
        lane: view === "agents" ? lane : null,
        rail: view === "agents" || view === "waiting" ? rail : null,
        railHeader: view === "agents" || view === "waiting" ? railHeader : null,
        mainMaxWidth: view === "subscriptions" ? "72rem" : view === "scout" ? scout?.mainMaxWidth : null,
        main: view === "overview" ? overviewMain
          : view === "waiting" ? waitingTable
            : view === "subscriptions" ? subscriptions?.table
              : view === "scout" ? scout?.main : table,
        mainHeader,
        drawer: view === "subscriptions" ? subscriptions?.drawer : view === "scout" ? scout?.drawer : drawer,
        drawerLabel: view === "subscriptions" ? subscriptions?.drawerLabel : view === "scout" ? scout?.drawerLabel : "Agent details",
      });
    }

    return h(Page, {
      label: "Command Center",
      fill: true,
      header: h(PanelHeader, { title: "Command Center", meta: snap ? Caption(`${fleetPlural(allAgents.length, "agent", "agents")} in ${fleetPlural(snap.communities?.length ?? 0, "community", "communities")}`) : null, actions: headerActions }),
      onFocus: () => { focusedRef.current = true; },
      onBlur: (event) => { if (!event?.currentTarget?.contains?.(event.relatedTarget)) focusedRef.current = false; },
    },
      content,
      h(CommandPalette, {
        open: paletteOpen,
        onClose: () => { setPaletteOpen(false); setPaletteQuery(""); },
        query: paletteQuery,
        onQueryChange: setPaletteQuery,
        groups: paletteGroups,
        onSelect: onPaletteSelect,
        onJump: onPaletteJump,
      }));
  }

  return { CommandCenterPage };
}

export { fleetView, fleetMergeCopies, fleetScreens, fleetVitalsLine, fleetSlotLabel, fleetSeatGroups, fleetAgentCompactions, fleetFormatAge, fleetIssuePlaces, fleetTileStatus, fleetTileHeadline, fleetTeamCounts, fleetKindLabel, fleetPreviewText, fleetWaitingNote, fleetWaitingCount, fleetWaitingRailCount };
