const FLEET_KEY = /^[0-9a-f]{64}$/;
/** Buzz presence follows at most this many subjects per session. */
const FLEET_PRESENCE_CAP = 256;
function fleetMs(value) {
  if (typeof value === "string") { const parsed = Date.parse(value); return Number.isFinite(parsed) ? parsed : null; }
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return value < 1e12 ? value * 1000 : value;
}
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
export { fleetCommunityName, fleetSessionState, fleetActivity, fleetCommunityMembers, FLEET_PRESENCE_CAP };
