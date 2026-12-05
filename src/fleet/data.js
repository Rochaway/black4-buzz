// ---- Command Center: live collectors -------------------------------------------
// Fills buildFleet's inputs from what this Buzz already holds and what Black 4
// answers, then publishes one FleetSnapshot. Three sources, each on its own clock
// and each failing on its own: Buzz (the communities this computer joined, their
// agent members, presence, typing, this computer's own agents and their turns),
// Platform Control (agent keys and owners, businesses) and the agent machines and
// cloud hosts (agentctl `list` on each).
//
// Nothing here selects a community or opens a relay: communityReader.retained
// answers only for sessions Buzz already keeps, and a community without one is
// reported as not open. Nothing runs while nobody subscribes.
//
//   const fleet = fleetCollector(ctx, { call, hosts, askMachine, viewerKey });
//   fleet.subscribe(render);      // the first subscriber starts the clocks
//   fleet.snapshot();             // FleetSnapshot, or null before the first read
//   fleet.refresh();              // read Buzz now; hosts and Black 4 too when stale
//   fleet.dispose();

/** Buzz is read again at most this often while mounted. */
const FLEET_FAST_MS = 5 * 1000;
/** Hosts and Black 4 are asked again this often while mounted. */
const FLEET_SLOW_MS = 30 * 1000;
/** Buzz presence follows at most this many subjects per session. */
const FLEET_PRESENCE_CAP = 256;
/** One host's `list` must answer within this. */
const FLEET_HOST_TIMEOUT_MS = 12 * 1000;
const FLEET_STAFF_DOMAIN = /@black4\.ai$/i;
const FLEET_KEY = /^[0-9a-f]{64}$/;

/** An MCP tools/call result's data (or data already unwrapped); throws its refusal. */
function fleetAnswer(result) {
  if (result && typeof result === "object" && !("content" in result) && !("structuredContent" in result) && !("isError" in result)) return result;
  const text = (result?.content ?? []).filter((part) => part?.type === "text").map((part) => part.text).join("\n");
  let body;
  try { body = text ? JSON.parse(text) : undefined; } catch { body = undefined; }
  if (result?.isError) {
    const error = result.structuredContent?.error ?? body?.error;
    throw Object.assign(new Error((typeof error === "string" ? error : error?.message) || text || "Black 4 refused the request."), { serverCode: typeof error === "object" ? error?.code : undefined });
  }
  return result?.structuredContent?.data ?? body;
}
/** A date string, or seconds or milliseconds since the epoch, as milliseconds; null otherwise. */
function fleetMs(value) {
  if (typeof value === "string") { const parsed = Date.parse(value); return Number.isFinite(parsed) ? parsed : null; }
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return value < 1e12 ? value * 1000 : value;
}
const fleetHost = (value) => { try { return new URL(String(value ?? "").replace(/^relay:/, "")).host.toLowerCase(); } catch { return ""; } };
/** A community's name as people say it. Buzz's own name wins (the person's rename, then the relay's published name),
 * unless it is only the address; then the one business that holds it, then the first part of the address
 * (a community at bravo-goods.… reads "Bravo Goods"). The full address stays on the community as `host`. */
function fleetCommunityName(membership, business) {
  const host = fleetHost(membership?.id);
  const isAddress = (value) => !value || value.toLowerCase() === host || value === membership?.id || /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/i.test(value);
  const named = [membership?.localName, membership?.publishedName, membership?.name].map((v) => typeof v === "string" ? v.trim() : "").find((v) => v && !isAddress(v));
  if (named) return named;
  if (business?.name) return business.name;
  const label = host.split(".")[0] ?? "";
  if (label) return label.split(/[-_]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  return host || String(membership?.id ?? "");
}
const fleetSignedOut = (error) => error?.code === "offline" || /sign in|signed out|not connected|reconnecting/i.test(String(error?.message ?? error));
const fleetText = (error) => String(error?.message ?? error ?? "").slice(0, 200);
const fleetIsoAt = (ms) => new Date(ms).toISOString();

/** How a retained session reads for the model: live, cached, offline or not-open. */
function fleetSessionState(snapshot) {
  if (!snapshot) return "not-open";
  if (snapshot.status === "ready") return snapshot.cached ? "cached" : "live";
  if (snapshot.cached || snapshot.restoring) return "cached";
  return "offline";
}

/** This computer's own agents' turns in one session, by agent: the newest signal and what it is doing.
 * Other owners' turns are encrypted to them, so this only ever names the viewer's agents. */
function fleetActivity(session, now) {
  const found = new Map();
  let snapshot;
  try { snapshot = session.agentActivity?.snapshot?.(); } catch { snapshot = undefined; }
  if (!snapshot) return found;
  const put = (agent, next) => {
    const prior = found.get(agent);
    if (!prior || (fleetMs(next.at) ?? 0) > (fleetMs(prior.at) ?? 0) || (next.running && !prior.running)) found.set(agent, next);
  };
  for (const work of snapshot.local ?? []) {
    if (!FLEET_KEY.test(work?.agent ?? "")) continue;
    const step = work.step ? [work.step.tool, work.step.target].filter(Boolean).join(" ") : undefined;
    put(work.agent, { at: fleetIsoAt(fleetMs(work.lastAction?.occurredAt ?? work.startedAt) ?? now), channelId: work.channelId, threadId: work.threadRootId,
      summary: step ?? (work.state === "error" ? work.error : undefined), running: work.state === "working" || work.state === "waiting" });
  }
  for (const turn of snapshot.turns ?? []) {
    if (!FLEET_KEY.test(turn?.agent ?? "")) continue;
    put(turn.agent, { at: fleetIsoAt(fleetMs(turn.timestamp) ?? now), channelId: turn.channelId ?? undefined, threadId: turn.threadRootId, running: turn.state === "working" });
  }
  return found;
}

/** Whether a channel is a named, verified shared, writable channel on Buzz's ChannelSummary. */
function fleetSharedWritableChannel(channel, pubkey, viewer) {
  if (!channel?.id || !Array.isArray(channel.members) || !channel.members.includes(pubkey)) return false;
  const name = typeof channel.name === "string" ? channel.name.trim() : "";
  if (!name) return false;
  if (viewer && !channel.members.includes(viewer) && channel.viewerMembership?.joined !== true) return false;
  if (channel.readOnly || channel.archived || channel.cached) return false;
  if (channel.viewerRole === "guest" || channel.type === "system") return false;
  return true;
}

/** Reads one retained community session: its agent members with owner, channel count, status line,
 * typing, presence and (for this computer's own agents) their turns. `follow` keeps the presence
 * subscriptions and typing clocks; `mounted` false reads without subscribing to anything. */
function fleetCommunityMembers(communityId, session, { now, follow, viewer, mounted = true }) {
  const profiles = session.profiles?.snapshot?.();
  if (!profiles?.forEach) return [];
  const roster = session.channels?.list?.()?.channels ?? [];
  const typing = new Map();
  for (const entry of session.typing?.snapshot?.() ?? []) if (entry?.pubkey && !typing.has(entry.pubkey)) typing.set(entry.pubkey, entry);
  const statuses = session.statuses?.snapshot?.();
  const activity = fleetActivity(session, now);
  const members = [];
  profiles.forEach((profile, pubkey) => {
    if (!profile?.isAgent || !FLEET_KEY.test(pubkey)) return;
    let ownerKey = null;
    try { ownerKey = session.profiles.owner?.(pubkey) ?? profile.ownerPubkey ?? null; } catch { ownerKey = profile.ownerPubkey ?? null; }
    const channels = roster
      .filter((channel) => Array.isArray(channel.members) && channel.members.includes(pubkey))
      .sort((a, b) => (fleetMs(b.lastActivityAt) ?? 0) - (fleetMs(a.lastActivityAt) ?? 0) || String(a.name ?? a.id ?? "").localeCompare(String(b.name ?? b.id ?? "")));
    const lastChannelActivity = channels.reduce((latest, channel) => Math.max(latest, fleetMs(channel.lastActivityAt) ?? 0), 0);
    const typed = typing.get(pubkey);
    const turn = activity.get(pubkey);
    if (!typed) follow.typingStopped(communityId, pubkey);
    const about = typeof profile.about === "string" && profile.about.trim() ? profile.about.trim() : undefined;
    const answerChannels = channels
      .filter((channel) => fleetSharedWritableChannel(channel, pubkey, viewer))
      .map((channel) => ({ id: channel.id, name: channel.name.trim() }));
    members.push({
      communityId, pubkey, bot: true,
      name: profile.nameIsFallback ? undefined : profile.name, picture: profile.picture,
      ...(about ? { about } : {}),
      owner: ownerKey ? { pubkey: ownerKey, name: profiles.get(ownerKey)?.name ?? (ownerKey === viewer ? "You" : undefined) } : undefined,
      channels: channels.length,
      ...(answerChannels.length ? { answerChannels } : {}),
      status: statuses?.get?.(pubkey)?.text || undefined,
      typing: typed ? { channelId: typed.channelId, threadId: typed.threadRootId, at: follow.typingSince(communityId, pubkey, now) } : undefined,
      activity: turn,
      // Most recently active first, for the presence window.
      recent: Math.max(typed ? now : 0, turn ? fleetMs(turn.at) ?? 0 : 0, lastChannelActivity),
    });
  });
  const presence = session.presence;
  if (presence?.status) {
    if (mounted && presence.subscribe) {
      const wanted = [...members].sort((a, b) => b.recent - a.recent).slice(0, FLEET_PRESENCE_CAP).map((m) => m.pubkey);
      follow.presence(communityId, presence, wanted);
    }
    for (const member of members) {
      let status;
      try { status = presence.status(member.pubkey); } catch { status = undefined; }
      if (status === "online" || status === "away" || status === "offline") member.presence = status;
    }
  }
  for (const member of members) delete member.recent;
  return members;
}

/** What kind of conversation waits, one word per row, in the order Activity's filters name them: a DM (the channel is
 * one, whatever else the message is), a mention of you, a reply in a thread you follow, else something marked unread. */
function fleetInboxKind(item, channel) {
  if (channel?.channelType === "dm") return "dm";
  if (item?.mentioned === true) return "mention";
  if (item?.thread === true) return "thread";
  return "other";
}

/** Where a row opens, the way Buzz's Activity opens it (InboxPage's tabTarget): a DM or a whole-channel row opens its
 * channel, unless only its thread shows the unread; a Solo chat's own messages open whole; anything else opens its
 * thread by root (or the message itself as root). */
function fleetWaitingTarget(item, channel) {
  const whole = ((item.target?.kind === "channel" || channel?.channelType === "dm") && item.threadOnly !== true)
    || (channel?.channelType === "solo" && item.thread !== true);
  return whole ? { channelId: item.channelId } : { channelId: item.channelId, threadId: item.rootId ?? item.messageId };
}

/** Whether a conversation counts as unread in Activity (inbox.ts hasUnread). */
const fleetHasUnread = (item) => (typeof item?.unreadCount === "number" && item.unreadCount > 0) || item?.manual === true;

/** One retained session's conversations that wait on the viewer, as Buzz's Activity counts them: every inbox row with
 * unread (or marked unread), muted channels showing only their mention projection (useActivityMutes). Returns
 * `readable: false` when this Buzz exposes no inbox for the session, so the community is reported, never counted as
 * zero. Mutes come from the session's sidebar preferences; a cached copy is ignored, as Buzz ignores it. */
function fleetCommunityWaiting(communityId, communityName, session) {
  const unread = session?.unread;
  if (typeof unread?.inbox !== "function") return { readable: false, items: [] };
  let inbox;
  try { inbox = unread.inbox(); } catch { inbox = undefined; }
  if (!Array.isArray(inbox?.items)) return { readable: false, items: [] };
  let muted = new Set();
  try {
    const prefs = session.sidebarPreferences?.snapshot?.();
    if (prefs && !prefs.cached && Array.isArray(prefs.data?.muted)) muted = new Set(prefs.data.muted);
  } catch { muted = new Set(); }
  const channels = new Map();
  try { for (const channel of session.channels?.list?.()?.channels ?? []) if (channel?.id) channels.set(channel.id, channel); } catch {}
  let profiles;
  try { profiles = session.profiles?.snapshot?.(); } catch { profiles = undefined; }
  const items = [];
  for (const row of inbox.items) {
    if (!row?.id || !row.channelId) continue;
    const item = row.target?.kind === "channel" || !muted.has(row.channelId) ? row : row.mention;
    if (!item || !fleetHasUnread(item)) continue;
    const channel = channels.get(item.channelId);
    const authorId = item.workflowOwnerId ?? item.authorId;
    const profile = typeof authorId === "string" ? profiles?.get?.(authorId) : undefined;
    const channelName = typeof channel?.name === "string" && channel.name.trim() ? channel.name.trim() : undefined;
    items.push({
      communityId, communityName, id: `${communityId}|${item.id}`, itemId: item.id, channelId: item.channelId,
      ...(item.rootId ? { rootId: item.rootId } : {}), ...(item.threadOnly ? { threadOnly: true } : {}),
      authorId: authorId ?? null,
      sender: profile ? { name: profile.nameIsFallback ? undefined : profile.name, picture: profile.picture, agent: profile.isAgent === true } : null,
      ...(channelName ? { channelName } : {}),
      kind: fleetInboxKind(item, channel),
      preview: typeof item.preview === "string" ? item.preview : "",
      createdAt: fleetMs(item.createdAt) ?? null,
      unreadCount: typeof item.unreadCount === "number" ? item.unreadCount : 0,
      open: fleetWaitingTarget(item, channel),
    });
  }
  return { readable: true, items };
}

/** Presence subscriptions and typing clocks across sessions, released together. */
function fleetFollowers(notify) {
  const presence = new Map(); // communityId -> Map(pubkey -> off)
  const typing = new Map(); // `${communityId}|${pubkey}` -> first seen ms
  return {
    typingSince(communityId, pubkey, now) {
      const key = `${communityId}|${pubkey}`;
      if (!typing.has(key)) typing.set(key, now);
      return fleetIsoAt(typing.get(key));
    },
    typingStopped(communityId, pubkey) { typing.delete(`${communityId}|${pubkey}`); },
    presence(communityId, source, wanted) {
      const held = presence.get(communityId) ?? new Map();
      presence.set(communityId, held);
      const keep = new Set(wanted);
      for (const [pubkey, off] of held) if (!keep.has(pubkey)) { held.delete(pubkey); try { off(); } catch {} }
      for (const pubkey of wanted) if (!held.has(pubkey)) {
        let off;
        try { off = source.subscribe(pubkey, notify); } catch { off = undefined; }
        held.set(pubkey, typeof off === "function" ? off : () => {});
      }
    },
    drop(communityId) {
      for (const off of presence.get(communityId)?.values() ?? []) { try { off(); } catch {} }
      presence.delete(communityId);
      for (const key of [...typing.keys()]) if (key.startsWith(`${communityId}|`)) typing.delete(key);
    },
    dispose() { for (const id of [...presence.keys()]) this.drop(id); typing.clear(); },
  };
}

/** This computer's own agents, as the model's `device` rows: one per identity, every community it is in. */
function fleetDevice(agents, viewer) {
  let snapshot;
  try { snapshot = agents?.snapshot?.(); } catch { snapshot = undefined; }
  if (!snapshot) return { device: [], state: "error", note: "Buzz's agents aren't readable here" };
  let joinable = new Set();
  try { joinable = new Set((agents.joinable?.() ?? []).map((agent) => agent.pubkey)); } catch {}
  const interrupted = new Set((snapshot.interrupted ?? []).map((agent) => agent.pubkey));
  const rows = new Map();
  for (const agent of snapshot.running ?? []) {
    if (!FLEET_KEY.test(agent?.pubkey ?? "")) continue;
    const row = rows.get(agent.pubkey) ?? {
      pubkey: agent.pubkey, name: agent.name, picture: agent.picture,
      owner: agent.owner ? { pubkey: agent.owner, name: agent.owner === viewer ? "You" : undefined } : undefined,
      harness: typeof agent.type === "string" ? agent.type.split("/").pop() : undefined,
      model: typeof agent.config?.model === "string" ? agent.config.model : undefined,
      place: agent.place ?? "here", relays: [],
      editable: !!viewer && agent.owner === viewer && agent.place !== "elsewhere", joinable: joinable.has(agent.pubkey),
      interrupted: interrupted.has(agent.pubkey),
    };
    if (agent.relay && !row.relays.includes(agent.relay)) row.relays.push(agent.relay);
    if (agent.configProblem && !row.configProblem) row.configProblem = agent.configProblem;
    if (agent.place === "here") row.place = "here";
    rows.set(agent.pubkey, row);
  }
  return { device: [...rows.values()], state: snapshot.status === "ready" ? "live" : snapshot.status === "error" ? "error" : "partial", note: snapshot.error };
}

/** list_agent_owner_keys as the model's `links`; staff is the owner's @black4.ai address. */
function fleetLinks(data) {
  return (data?.links ?? []).filter((link) => link && !link.revokedAt && typeof link.ownerKey === "string").map((link) => ({
    ownerEmail: typeof link.email === "string" ? link.email : null, ownerKey: link.ownerKey.toLowerCase(), linkId: link.linkId ?? null,
    staff: typeof link.email === "string" && FLEET_STAFF_DOMAIN.test(link.email.trim()),
    agents: (link.agents ?? []).filter((row) => FLEET_KEY.test(row?.agentKey ?? "")).map((row) => ({
      agentKey: row.agentKey.toLowerCase(), label: typeof row.agentLabel === "string" ? row.agentLabel : typeof row.label === "string" ? row.label : undefined,
      lastUsedAt: row.lastUsedAt ?? null, blocked: !!row.blocked })),
  }));
}
/** list_businesses as community host -> { id, name }, only where one business holds the community. */
function fleetBusinesses(data) {
  const byHost = new Map();
  for (const row of data?.businesses ?? []) {
    if (typeof row?.businessId !== "string" || row.status === "retired") continue;
    const host = fleetHost(row.buzzCommunity?.communityId ?? row.buzzCommunity?.host);
    if (!host) continue;
    byHost.set(host, byHost.has(host) ? null : { id: row.businessId, name: typeof row.name === "string" && row.name.trim() ? row.name.trim() : row.businessId });
  }
  for (const [host, business] of byHost) if (!business) byHost.delete(host);
  return byHost;
}
/** list_businesses as businessId -> name, to name a customer's agents. */
function fleetBusinessNames(data) {
  const names = new Map();
  for (const row of data?.businesses ?? []) {
    if (typeof row?.businessId !== "string") continue;
    names.set(row.businessId, typeof row.name === "string" && row.name.trim() ? row.name.trim() : row.businessId);
  }
  return names;
}
/** One agentctl `list` row as the model's host agent. `heartbeat` is minutes between wakes, never a
 * time: a last turn comes only from a field that is one. `respondTo` is an audience, not a relay. */
function fleetHostAgent(row) {
  const signin = row.signin && typeof row.signin === "object" ? row.signin : null;
  const error = row.keepsStopping ? "Keeps stopping" : signin?.required && !signin.renews ? "Needs its sign-in renewed" : typeof row.modelProblem === "string" && row.modelProblem ? row.modelProblem : undefined;
  const lastTurnAt = fleetMs(row.lastTurnAt ?? row.lastActiveAt ?? row.heartbeatAt ?? (typeof row.heartbeat === "string" ? row.heartbeat : null));
  const communities = Array.isArray(row.communities)
    ? row.communities
      .filter((c) => c && typeof c.community === "string" && c.community.trim())
      .map((c) => {
        const turn = fleetMs(c.lastTurnAt);
        return {
          community: c.community.trim(),
          running: c.running === true,
          ...(typeof c.respondTo === "string" && c.respondTo ? { respondTo: c.respondTo } : {}),
          ...(typeof c.businessId === "string" && c.businessId ? { businessId: c.businessId } : {}),
          ...(turn ? { lastTurnAt: fleetIsoAt(turn) } : {}),
          ...(typeof c.error === "string" && c.error ? { error: c.error } : {}),
        };
      })
    : [];
  const rawRelays = Array.isArray(row.relays) ? row.relays.filter((r) => typeof r === "string") : typeof row.community === "string" ? [row.community] : [];
  const relays = [...new Set([...communities.map((c) => c.community), ...rawRelays])];
  const rawDef = row.definition && typeof row.definition === "object" ? row.definition : null;
  const definition = rawDef && typeof rawDef.id === "string" && rawDef.id.trim()
    ? {
      id: rawDef.id.trim(),
      revision: Number.isInteger(rawDef.revision) ? rawDef.revision : null,
      appliedRevision: Number.isInteger(rawDef.appliedRevision) ? rawDef.appliedRevision : null,
      ...(rawDef.profilePending === true ? { profilePending: true } : {}),
    }
    : undefined;
  // The business it answers for: assigned to a customer, whichever machine runs it.
  const businessId = row.respondTo === "business" ? row.audience?.businessId ?? row.businessId : undefined;
  return {
    pubkey: row.pubkey.toLowerCase(), name: typeof row.name === "string" ? row.name : undefined, running: row.running === true,
    harness: typeof row.harness === "string" ? row.harness : undefined, model: typeof row.model === "string" && row.model ? row.model : undefined,
    ...(lastTurnAt ? { lastTurnAt: fleetIsoAt(lastTurnAt) } : {}),
    ...(error ? { error } : {}),
    ...(relays.length ? { relays } : {}),
    ...(communities.length ? { communities } : {}),
    ...(definition ? { definition } : {}),
    ...(typeof businessId === "string" && businessId ? { businessId } : {}),
  };
}
const fleetHostRow = (host) => ({ id: host.id, label: host.label ?? host.id, kind: host.kind === "hardware" ? "hardware" : "cloud",
  communityHost: host.communityHost ?? undefined, businessId: host.businessId ?? undefined });

/**
 * The collector. `call(name, args)` answers a raw MCP tools/call result (bridge.call); `hosts` is the
 * authorized host list, or a function giving it; `askMachine(host, request, { timeoutMs })` resolves one
 * host's agentctl reply (bind the plugin's askMachine with its `ask` and host list); `viewerKey()` is this
 * Buzz's pubkey. Clocks are injectable for tests.
 */
function fleetCollector(ctx, { call, hosts = [], askMachine, viewerKey, teams = null, now = () => Date.now(),
  setTimer = setTimeout, clearTimer = clearTimeout, setRepeat = setInterval, clearRepeat = clearInterval } = {}) {
  const listeners = new Set();
  let snapshot = null;
  let disposed = false;
  let mounted = false;
  let buildTimer = null;
  let buildDue = 0;
  let lastBuilt = 0;
  let tick = null;
  let readerOff = null;
  let agentsOff = null;
  let teamsOff = null;
  const sessionOffs = new Map(); // session -> () => void
  const leases = new Map(); // session -> release its agentActivity
  const follow = fleetFollowers(() => queue());
  const waiting = (note) => ({ state: "partial", at: null, note });
  let remote = { at: 0, inFlight: null, links: [], businesses: new Map(), businessNames: new Map(), hostRows: [],
    platform: waiting("Asking Black 4…"), hostsSource: waiting("Asking the hosts…") };

  // An optional service, read the way Buzz's guide says, never injected.
  const reader = () => { try { return ctx.reflect?.get?.("communityReader") ?? null; } catch { return null; } };
  const hostList = () => { try { const list = typeof hosts === "function" ? hosts() : hosts; return Array.isArray(list) ? list : []; } catch { return []; } };
  const publish = () => { for (const listener of [...listeners]) { try { listener(snapshot); } catch {} } };
  const noted = (source, note) => ({ ...source, state: source.state === "error" ? "error" : "partial", note: [source.note, note].filter(Boolean).join("; ") });

  /** Follows one session's changes while mounted, holding its agent-activity lease. */
  const watch = (session) => {
    if (!mounted || sessionOffs.has(session)) return;
    const offs = [];
    const on = (subscribe) => { try { const off = subscribe?.(() => queue()); if (typeof off === "function") offs.push(off); } catch {} };
    on(session.profiles?.subscribe);
    on(session.channels?.subscribeList);
    on(session.typing?.subscribe);
    on(session.statuses?.subscribe);
    on((fn) => session.agentActivity?.subscribe?.(fn));
    // What waits on the viewer there, and which channels they muted.
    on((fn) => session.unread?.subscribeInbox?.(fn));
    on((fn) => session.sidebarPreferences?.subscribe?.(fn));
    try { session.channels?.ensureList?.(); } catch {}
    try { const release = session.agentActivity?.activate?.(); if (typeof release === "function") leases.set(session, release); } catch {}
    sessionOffs.set(session, () => { for (const off of offs) { try { off(); } catch {} } });
  };
  const unwatch = (session) => {
    sessionOffs.get(session)?.(); sessionOffs.delete(session);
    try { leases.get(session)?.(); } catch {} leases.delete(session);
  };

  /** Reads Buzz now and publishes. */
  const build = () => {
    if (disposed) return;
    const at = now();
    lastBuilt = at;
    let viewer = null;
    try { viewer = viewerKey?.() ?? null; } catch { viewer = null; }
    const source = reader();
    let inventory;
    try { inventory = source?.snapshot?.(); } catch { inventory = undefined; }
    viewer ||= inventory?.viewer ?? null;
    let buzz = { state: "live", at: fleetIsoAt(at) };
    if (!source || !inventory) buzz = { state: "error", at: buzz.at, note: "Buzz's communities aren't readable here" };
    else if (inventory.status !== "ready") buzz = noted(buzz, inventory.status === "unavailable" ? (inventory.error || "Buzz has no relay here") : "Buzz is still loading its communities");
    const communities = [];
    const members = [];
    const owners = new Map();
    const seen = new Set();
    const notOpen = [];
    const offline = [];
    // Conversations waiting on the viewer, and the communities whose inbox couldn't be read (never counted as zero).
    const waiting = [];
    const notCounted = [];
    for (const membership of inventory?.memberships ?? []) {
      if (!membership?.id) continue;
      let retained;
      try { retained = inventory.viewer ? source.retained({ viewer: inventory.viewer, communityOrigin: membership.id }) : undefined; } catch { retained = undefined; }
      const session = fleetSessionState(retained);
      const business = remote.businesses.get(fleetHost(membership.id));
      const name = fleetCommunityName(membership, business);
      const community = { id: membership.id, name, host: fleetHost(membership.id) || membership.id, icon: membership.icon, session, roster: "unread", selected: inventory.selected === membership.id, ...(business ? { business } : {}) };
      communities.push(community);
      if (session === "not-open") notOpen.push(name);
      if (session === "offline") offline.push(name);
      if (session === "not-open" || session === "offline" || !retained?.session) {
        notCounted.push({ id: membership.id, name, reason: session === "offline" ? "not-connected" : "not-open" });
        follow.drop(membership.id);
        continue;
      }
      seen.add(retained.session);
      watch(retained.session);
      try {
        const read = fleetCommunityWaiting(membership.id, name, retained.session);
        if (read.readable) waiting.push(...read.items);
        else notCounted.push({ id: membership.id, name, reason: "unreadable" });
      } catch { notCounted.push({ id: membership.id, name, reason: "unreadable" }); }
      // Absence in a community is only known from a roster that was actually read.
      let readable = false;
      try { readable = typeof retained.session.profiles?.snapshot?.()?.forEach === "function"; } catch { readable = false; }
      try {
        const read = fleetCommunityMembers(membership.id, retained.session, { now: at, follow, viewer: inventory.viewer, mounted });
        members.push(...read);
        // Owners verified by signature (the team directory reads each agent's profile once), as Black 4 knows them.
        if (teams) for (const m of read) {
          const owner = teams.ownerOf(m.pubkey, retained.session);
          const known = owner ? teams.ownerTeam(owner) : null;
          if (known) owners.set(String(m.pubkey).toLowerCase(), known);
        }
        community.roster = readable ? "read" : "unread";
      }
      catch (error) { community.roster = "unread"; buzz = noted(buzz, `${name}: ${fleetText(error)}`); }
    }
    for (const session of [...sessionOffs.keys()]) if (!seen.has(session)) unwatch(session);
    if (notOpen.length) buzz = noted(buzz, `${notOpen.length} ${notOpen.length === 1 ? "community isn't" : "communities aren't"} open on this computer`);
    if (offline.length) buzz = noted(buzz, `${offline.join(", ")} ${offline.length === 1 ? "isn't" : "aren't"} connected`);
    const device = fleetDevice(ctx.agents, viewer);
    if (device.state !== "live") buzz = noted(buzz, device.note ?? "Buzz's agents are still loading");
    snapshot = buildFleet({
      now: at, viewer, communities, members, device: device.device, links: remote.links, seats: [], hosts: remote.hostRows, businessNames: remote.businessNames, owners,
      waiting: { items: waiting, notCounted },
      sources: { buzz, platform: remote.platform, hosts: remote.hostsSource },
    });
    publish();
  };

  /** Asks for a Buzz read soon: at once when the last one is old enough, else when it is. */
  const queue = () => {
    if (disposed || !mounted || buildTimer) return;
    const wait = Math.max(0, lastBuilt + FLEET_FAST_MS - now());
    buildDue = now() + wait;
    buildTimer = setTimer(() => { buildTimer = null; build(); }, wait);
  };

  /** Black 4's keys and businesses: one read, each failure in its source. */
  const readPlatform = async () => {
    if (typeof call !== "function") return { platform: { state: "signed-out", at: null, note: "Sign in to Black 4 to see its agent keys" } };
    const [linksRead, businessesRead] = await Promise.allSettled([call("list_agent_owner_keys", { everyone: true }), call("list_businesses", {})]);
    const at = fleetIsoAt(now());
    const failures = [];
    const parsed = (read, map) => { try { if (read.status === "rejected") throw read.reason; return map(fleetAnswer(read.value)); } catch (error) { failures.push(error); return undefined; } };
    const links = parsed(linksRead, fleetLinks);
    const businesses = parsed(businessesRead, fleetBusinesses);
    const businessNames = businesses ? fleetBusinessNames(fleetAnswer(businessesRead.value)) : undefined;
    if (!failures.length) return { links, businesses, businessNames, platform: { state: "live", at } };
    if (failures.every(fleetSignedOut)) return { links: [], businesses: new Map(), businessNames: new Map(), platform: { state: "signed-out", at, note: "Sign in to Black 4 to see its agent keys" } };
    return { ...(links ? { links } : {}), ...(businesses ? { businesses, businessNames } : {}),
      platform: { state: failures.length === 2 ? "error" : "partial", at, note: `Black 4 didn't answer: ${fleetText(failures[0])}` } };
  };
  /** Every authorized host's `list`, in parallel; a host that fails keeps its last agents and says so. */
  const readHosts = async () => {
    const list = hostList();
    const at = () => fleetIsoAt(now());
    if (!list.length) return { hostRows: [], hostsSource: { state: "live", at: at(), note: "No agent machines or cloud hosts are authorized" } };
    if (typeof askMachine !== "function") {
      return { hostRows: list.map((host) => ({ ...fleetHostRow(host), healthy: null, agents: [] })), hostsSource: { state: "signed-out", at: at(), note: "Sign in to Black 4 to reach its machines" } };
    }
    const rows = await Promise.all(list.map(async (host) => {
      const row = fleetHostRow(host);
      try {
        const reply = await askMachine(host, { op: "list" }, { timeoutMs: FLEET_HOST_TIMEOUT_MS });
        if (reply && reply.ok === false) throw new Error(reply.error || "The host refused the request.");
        const agents = (reply?.agents ?? []).filter((entry) => FLEET_KEY.test(entry?.pubkey ?? "")).map(fleetHostAgent);
        return { ...row, healthy: true, checkedAt: at(), agents };
      } catch (error) {
        const prior = remote.hostRows.find((p) => p.id === row.id)?.agents ?? [];
        // Black 4 wants the person to approve this sign-in before it asks any host: nothing is known about the host yet,
        // so it is never called down. The page offers Approve in browser instead.
        if (error?.code === "approval") return { ...row, healthy: null, needsApproval: true, checkedAt: at(), error: fleetText(error), agents: prior };
        return { ...row, healthy: false, checkedAt: at(), error: fleetText(error), agents: prior };
      }
    }));
    const down = rows.filter((row) => row.healthy === false).map((row) => row.label);
    const waiting = rows.filter((row) => row.needsApproval).map((row) => row.label);
    const notes = [down.length ? `${down.join(", ")} didn't answer` : null, waiting.length ? `${waiting.join(", ")} ${waiting.length === 1 ? "waits" : "wait"} for your approval` : null].filter(Boolean);
    const hostsSource = !notes.length ? { state: "live", at: at() }
      : { state: down.length === rows.length ? "error" : "partial", at: at(), note: notes.join("; ") };
    return { hostRows: rows, hostsSource };
  };
  const readRemote = () => {
    if (remote.inFlight) return remote.inFlight;
    const started = now();
    // An answer lands at once: these reads are already paced by the slow clock.
    remote.inFlight = Promise.all([readPlatform(), readHosts()]).then(([platform, machines]) => {
      remote = { ...remote, ...platform, ...machines, at: started, inFlight: null };
      if (mounted) build();
    }, (error) => {
      remote = { ...remote, at: started, inFlight: null, platform: { state: "error", at: fleetIsoAt(now()), note: fleetText(error) } };
      if (mounted) build();
    });
    return remote.inFlight;
  };

  const start = () => {
    if (disposed || mounted) return;
    mounted = true;
    try { readerOff = reader()?.subscribe?.(() => queue()) ?? null; } catch { readerOff = null; }
    try { agentsOff = ctx.agents?.subscribe?.(() => queue()) ?? null; } catch { agentsOff = null; }
    try { teamsOff = teams?.subscribe?.(() => queue()) ?? null; } catch { teamsOff = null; }
    // Retained readiness and presence can change without an event; hosts and Black 4 age on their own clock.
    tick = setRepeat(() => {
      if (now() - remote.at >= FLEET_SLOW_MS) void readRemote();
      if (now() - lastBuilt >= FLEET_FAST_MS) queue();
    }, FLEET_FAST_MS);
    void readRemote();
    build();
  };
  const stop = () => {
    mounted = false;
    if (tick !== null) { clearRepeat(tick); tick = null; }
    if (buildTimer) { clearTimer(buildTimer); buildTimer = null; }
    try { readerOff?.(); } catch {} readerOff = null;
    try { agentsOff?.(); } catch {} agentsOff = null;
    try { teamsOff?.(); } catch {} teamsOff = null;
    for (const session of [...sessionOffs.keys()]) unwatch(session);
    follow.dispose();
  };

  return {
    snapshot: () => snapshot,
    subscribe(listener) {
      if (disposed) return () => {};
      listeners.add(listener);
      if (listeners.size === 1) start();
      return () => { if (listeners.delete(listener) && !listeners.size) stop(); };
    },
    /** Reads Buzz now (within the fast throttle) and, once they are older than the slow one or with
     * `remote: true`, hosts and Black 4 too. Does nothing while nobody subscribes. */
    refresh({ remote: force = false } = {}) {
      if (disposed || !mounted) return Promise.resolve();
      const wait = force || now() - remote.at >= FLEET_SLOW_MS ? readRemote() : Promise.resolve();
      queue();
      return wait;
    },
    /** Approve in browser for the hosts Black 4 won't ask yet: one host asked with approval in place (the sign-in is
     * shared, so one approval covers all), then every host read again. False when none is waiting. */
    async approve() {
      if (disposed) return false;
      const waiting = remote.hostRows.find((row) => row.needsApproval);
      if (!waiting || typeof askMachine !== "function") return false;
      const host = hostList().find((candidate) => candidate.id === waiting.id) ?? waiting;
      await askMachine(host, { op: "list" }, { timeoutMs: FLEET_HOST_TIMEOUT_MS, approve: true });
      if (remote.inFlight) await remote.inFlight; // a read started before the approval would still say "waiting"
      await readRemote();
      return true;
    },
    /** When the next Buzz read is due, or null; for tests and an "Updated 3s ago" line. */
    due: () => (buildTimer ? buildDue : null),
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      listeners.clear();
    },
  };
}

export { fleetCollector, fleetCommunityName, fleetSessionState, fleetLinks, fleetBusinesses, fleetBusinessNames, fleetHostAgent, fleetActivity, fleetCommunityMembers, fleetCommunityWaiting, fleetInboxKind, fleetWaitingTarget, FLEET_FAST_MS, FLEET_SLOW_MS, FLEET_PRESENCE_CAP };
