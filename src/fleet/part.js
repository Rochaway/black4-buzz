// ---- Command Center: page, live data, navigation, edit and deploy -----------
// Staff open "Black 4 Agents" in the dock and land here: every agent in every community, live. Data comes only from
// fleetCollector (src/fleet/data.js); fixtures never ship. Opens use Buzz's own navigation contract and report failure.

const FLEET_INJECT = Object.freeze(["react", "pages"]);
const FLEET_PAGE = "black4-command-center";
const FLEET_TITLE = "Black 4 Agents";
const FLEET_SWITCH_MS = 8000;

/** A Command Center target as a Buzz open target. Throws when it can't be expressed. */
function fleetOpenTarget(target, viewer) {
  if (!target?.communityId) throw new Error("No community to open");
  if (!viewer) throw new Error("Buzz hasn't said who is signed in yet");
  const scope = { viewer, communityOrigin: target.communityId };
  if (target.channelId) {
    // A thread opens by its root: Buzz wants the message to show and the root it belongs to.
    return target.threadId
      ? { version: 1, kind: "conversation", scope, channelId: target.channelId, messageId: target.threadId, threadRootId: target.threadId }
      : { version: 1, kind: "conversation", scope, channelId: target.channelId };
  }
  // No conversation: Buzz's agent roster in that community, on this agent when there is one.
  return { version: 1, kind: "page", pluginId: "buzz.agents", pageId: "agents", scope,
    ...(target.agentPubkey ? { route: { version: 1, params: { agent: target.agentPubkey } } } : {}) };
}

function fleetNavigation(ctx) {
  let nav;
  try { nav = ctx.reflect?.get?.("navigation") ?? ctx.navigation; } catch { nav = undefined; }
  if (typeof nav?.open !== "function") throw new Error("This Buzz can't open other communities from a plugin");
  return nav;
}

function fleetViewer(ctx, viewerKey) {
  let viewer = null;
  try { viewer = viewerKey?.() ?? null; } catch { viewer = null; }
  if (!viewer) { try { viewer = ctx.reflect?.get?.("communityReader")?.snapshot?.()?.viewer ?? null; } catch { viewer = null; } }
  return viewer;
}

const FLEET_OPEN_REASONS = Object.freeze({
  "invalid-target": "Buzz couldn't read that address", unavailable: "it isn't available right now", denied: "this account can't open it",
  "not-found": "it wasn't found", timeout: "Buzz took too long", "host-error": "Buzz hit an error",
});

/** Opens a Buzz target and resolves only when Buzz says it opened. Buzz resolves (not throws) failed, cancelled and
 * superseded visits; each becomes an error with Buzz's reason. A host that reports nothing (older Buzz) counts as
 * opened only for a plain Open; `strict` (before a change, like Deploy) needs Buzz's "opened". */
async function fleetOpen(ctx, target, { strict = false } = {}) {
  const result = await fleetNavigation(ctx).open(target);
  if (result?.status === "opened") return result;
  if (!result || typeof result !== "object" || result.status === undefined) {
    if (strict) throw new Error("This Buzz didn't confirm it opened that community, so nothing was added");
    return result;
  }
  if (result.status === "failed") throw Object.assign(new Error(`Buzz couldn't open it: ${FLEET_OPEN_REASONS[result.reason] ?? result.reason ?? "unknown reason"}`), { reason: result.reason });
  throw new Error(result.status === "cancelled" ? "Opening was cancelled, so nothing changed" : "Something else opened first, so nothing changed");
}

/** Joins this page asked for, by viewer, agent and destination, kept across remounts and navigation: "pending" until
 * Buzz lists the agent there, then "confirmed". A pending join is never repeated. */
function fleetJoins() {
  const joins = new Map();
  const listeners = new Set();
  const key = (viewer, pubkey, communityId) => `${viewer ?? ""}|${pubkey}|${communityId}`;
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch {} } };
  return {
    get: (viewer, pubkey, communityId) => joins.get(key(viewer, pubkey, communityId)) ?? null,
    set: (viewer, pubkey, communityId, state) => {
      if (state) joins.set(key(viewer, pubkey, communityId), state); else joins.delete(key(viewer, pubkey, communityId));
      emit();
    },
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

const fleetSelected = (ctx) => { try { return ctx.reflect?.get?.("communityReader")?.snapshot?.()?.selected ?? null; } catch { return null; } };

/** Resolves once Buzz's selected community is `origin`, or throws after `ms`. */
function fleetAwaitSelected(ctx, origin, { ms = FLEET_SWITCH_MS, wait = (n) => new Promise((r) => setTimeout(r, n)) } = {}) {
  const deadline = Date.now() + ms;
  const step = async () => {
    if (fleetSelected(ctx) === origin) return true;
    if (Date.now() > deadline) throw new Error("Buzz didn't switch to that community, so nothing was added");
    await wait(150);
    return step();
  };
  return step();
}

/** Adds one of this computer's agents to another community, the way Buzz's Agents page does, and proves it.
 * 1. switch Buzz to the destination and wait until it is selected; 2. ask Buzz there whether it can join, and use
 * the key Buzz returns; 3. join once; 4. confirm (community, agent) membership. A join that succeeded without a
 * confirmation reports `confirmed: false`, so the screen offers Check membership instead of joining again. */
async function fleetDeploy(ctx, { viewerKey, wait, switchMs, joins } = {}, agent, communityId) {
  const agents = ctx.agents;
  if (typeof agents?.join !== "function" || typeof agents?.joinable !== "function") throw new Error("This Buzz can't add agents to communities from a plugin");
  const viewer = fleetViewer(ctx, viewerKey);
  const prior = joins?.get(viewer, agent.pubkey, communityId);
  if (prior === "adding") throw new Error(`${agent.name} is already being added there`);
  if (prior) throw new Error(`${agent.name} was already added there: check its membership instead`);
  // Reserved before the first wait, so a second Add (another click, or a remounted page) can't reach Buzz.
  joins?.set(viewer, agent.pubkey, communityId, "adding");
  let joined = false;
  try {
    if (fleetSelected(ctx) !== communityId) {
      await fleetOpen(ctx, fleetOpenTarget({ communityId, agentPubkey: agent.pubkey }, viewer), { strict: true });
      await fleetAwaitSelected(ctx, communityId, { wait, ...(switchMs ? { ms: switchMs } : {}) });
    }
    const entry = (agents.joinable() ?? []).find((candidate) => candidate.pubkey === agent.pubkey);
    if (!entry) throw new Error(`Buzz won't add ${agent.name} here: it may already be in it, or belong to another account`);
    if (fleetSelected(ctx) !== communityId) throw new Error("Buzz switched away before joining, so nothing was added");
    joined = true;
    await agents.join(entry.key);
  } catch (error) {
    // Before Buzz was asked, nothing changed: release. After, Buzz may have joined and thrown anyway ("added but isn't
    // shown yet"): listed there is confirmed; Add comes back only when Buzz, still in that community, offers the agent
    // as joinable again (a refusal); anything else stays on Check membership.
    let next = null;
    if (joined) {
      let eligible = false;
      try { eligible = fleetSelected(ctx) === communityId && (agents.joinable() ?? []).some((c) => c.pubkey === agent.pubkey); } catch { eligible = false; }
      // Buzz saying it added the agent outranks an eligibility list that may be stale after a failed refresh.
      const added = /\bwas added\b/i.test(String(error?.message ?? ""));
      next = fleetMember(ctx, agent.pubkey, communityId) ? "confirmed" : eligible && !added ? null : "pending";
    }
    joins?.set(viewer, agent.pubkey, communityId, next);
    throw error;
  }
  const confirmed = fleetMember(ctx, agent.pubkey, communityId);
  joins?.set(viewer, agent.pubkey, communityId, confirmed ? "confirmed" : "pending");
  return { agent: agent.pubkey, communityId, confirmed };
}

/** Whether Buzz lists this agent as running in that community now. */
function fleetMember(ctx, pubkey, communityId) {
  try {
    const running = ctx.agents?.snapshot?.()?.running ?? [];
    const host = (value) => { const text = String(value ?? "").replace(/^relay:/, ""); try { return new URL(text.includes("://") ? text : `wss://${text}`).host.toLowerCase(); } catch { return null; } };
    const want = host(communityId);
    return !!want && running.some((row) => row.pubkey === pubkey && host(row.relay) === want);
  } catch { return false; }
}

/** Opens Buzz's own agent editor for this agent (name, instructions, model, workspace), in the community picked. */
function fleetEdit(ctx, { viewerKey } = {}, agent, communityId) {
  const viewer = fleetViewer(ctx, viewerKey);
  const where = communityId ?? agent.deployments?.[0]?.communityId ?? null;
  const target = where
    ? fleetOpenTarget({ communityId: where, agentPubkey: agent.pubkey }, viewer)
    : { version: 1, kind: "page", pluginId: "buzz.agents", pageId: "agents", route: { version: 1, params: { agent: agent.pubkey } } };
  return fleetOpen(ctx, target);
}

/** Per-community edit receipts from Black 4 hosts, kept across remounts so the drawer confirms every community. */
function fleetReceipts() {
  const byAgent = new Map(); // pubkey -> Map(communityKey -> receipt)
  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch {} } };
  const norm = (value) => {
    const text = String(value ?? "").replace(/^relay:/, "").trim();
    if (!text) return "";
    try { return new URL(text.includes("://") ? text : `wss://${text}`).host.toLowerCase(); } catch { return text.toLowerCase(); }
  };
  return {
    get: (pubkey) => {
      const map = byAgent.get(String(pubkey ?? "").toLowerCase());
      return map ? [...map.values()] : [];
    },
    forCommunity: (pubkey, communityId) => {
      const map = byAgent.get(String(pubkey ?? "").toLowerCase());
      if (!map) return null;
      return map.get(norm(communityId)) ?? null;
    },
    record: (pubkey, entries) => {
      const key = String(pubkey ?? "").toLowerCase();
      const map = new Map();
      for (const entry of entries ?? []) {
        const ck = norm(entry.communityId ?? entry.community);
        if (!ck) continue;
        map.set(ck, entry);
      }
      byAgent.set(key, map);
      emit();
    },
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

function fleetResolveHost(hosts, hostId) {
  const list = typeof hosts === "function" ? hosts() : hosts;
  return Array.isArray(list) ? list.find((h) => h && h.id === hostId) ?? null : null;
}

/** Adds a machine or cloud agent to another community through its Black 4 host (`agentctl community.add`). */
async function fleetDeployHost(ctx, { hosts, askMachine, viewerKey, joins } = {}, agent, communityId) {
  if (typeof askMachine !== "function") throw new Error("This Buzz can't reach Black 4 hosts from the plugin");
  const hostId = agent.can?.deploy?.hostId ?? agent.host?.id;
  const host = fleetResolveHost(hosts, hostId);
  if (!host) throw new Error(`Can't find host ${hostId ?? "for this agent"} right now`);
  const viewer = fleetViewer(ctx, viewerKey);
  const prior = joins?.get(viewer, agent.pubkey, communityId);
  if (prior === "adding") throw new Error(`${agent.name} is already being added there`);
  joins?.set(viewer, agent.pubkey, communityId, "adding");
  try {
    const dest = (agent.can?.deploy?.destinations ?? []).find((d) => d.communityId === communityId);
    const req = { op: "community.add", pubkey: agent.pubkey, community: communityId,
      ...(dest?.businessId ? { respondTo: "business", businessId: dest.businessId } : {}) };
    const res = await askMachine(host, req);
    if (res?.ok === false) throw new Error(res.error || `${host.label ?? host.id} refused to add ${agent.name} there`);
    const confirmed = res?.started !== false;
    joins?.set(viewer, agent.pubkey, communityId, confirmed ? "confirmed" : "pending");
    return { agent: agent.pubkey, communityId, confirmed };
  } catch (error) {
    joins?.set(viewer, agent.pubkey, communityId, null);
    throw error;
  }
}

/** Reads a machine or cloud agent's current instructions from its Black 4 host. */
async function fleetReadHostInstructions({ hosts, askMachine } = {}, agent) {
  if (typeof askMachine !== "function") throw new Error("This Buzz can't reach Black 4 hosts from the plugin");
  const hostId = agent.can?.edit?.hostId ?? agent.host?.id;
  const host = fleetResolveHost(hosts, hostId);
  if (!host) throw new Error(`Can't find host ${hostId ?? "for this agent"} right now`);
  const res = await askMachine(host, { op: "instructions.get", pubkey: agent.pubkey });
  if (res?.ok === false) throw new Error(res.error || "Couldn't read this agent's instructions");
  return String(res?.instructions ?? "");
}

function fleetNormalizeReceipt(raw, target, host) {
  const communityId = raw.community ?? target.deployments?.[0]?.communityId ?? "";
  if (raw.error) {
    return { communityId, hostLabel: host.label ?? host.id, state: "error", error: String(raw.error), text: `Failed: ${raw.error}` };
  }
  if (raw.applied === "after-turn") {
    return { communityId, hostLabel: host.label ?? host.id, state: "after-turn", applied: "after-turn", restarted: !!raw.restarted, text: "Applies after its current turn" };
  }
  return { communityId, hostLabel: host.label ?? host.id, state: "confirmed", applied: "now", restarted: raw.restarted !== false, text: "Updated" };
}

/** Durable desired edits per viewer, persisted in localStorage so offline VMs show as pending across Buzz reopens
 * and automatically catch up when they come back online without re-entering the edit. */
function fleetDesiredEdits(viewer, storage = () => globalThis.localStorage) {
  const key = () => { const who = typeof viewer === "function" ? viewer() : viewer; return who ? `black4.fleet.edits.v1:${who}` : null; };
  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch {} } };
  const readAll = () => {
    const k = key(); if (!k) return {};
    try { const raw = JSON.parse(storage()?.getItem(k) ?? "{}"); return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}; } catch { return {}; }
  };
  const writeAll = (map) => {
    const k = key(); if (!k) return;
    try {
      if (Object.keys(map).length) storage()?.setItem(k, JSON.stringify(map));
      else storage()?.removeItem(k);
    } catch {}
    emit();
  };
  const scopeOf = (agent) => agent?.templateId ? `template:${agent.templateId}` : agent?.pubkey ? `agent:${String(agent.pubkey).toLowerCase()}` : null;
  return {
    scopeOf,
    get: (agent) => { const s = scopeOf(agent); return s ? readAll()[s] ?? null : null; },
    all: () => Object.values(readAll()),
    put: (record) => {
      if (!record?.scopeKey) return;
      const map = readAll();
      map[record.scopeKey] = record;
      writeAll(map);
    },
    clear: (scopeKey) => {
      const map = readAll();
      if (!(scopeKey in map)) return;
      delete map[scopeKey];
      writeAll(map);
    },
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

function fleetMakeRevision(changes, now = Date.now()) {
  const payload = JSON.stringify({ n: changes?.name ?? "", i: changes?.instructions ?? "", m: changes?.model ?? "" });
  let h = 2166136261;
  for (let i = 0; i < payload.length; i += 1) { h ^= payload.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `rev-${now.toString(36)}-${(h >>> 0).toString(36)}`;
}

/** Compares a persisted desired edit against each target's live `appliedRevision` from `list`, so reopening Buzz
 * immediately proves which communities applied the edit and which are still pending. */
function fleetRevisionReceipts(desiredEdits, snapshot, agent) {
  const desired = desiredEdits?.get?.(agent);
  if (!desired?.revision || !Array.isArray(desired.targets)) return [];
  const byPubkey = new Map((snapshot?.agents ?? []).map((a) => [a.pubkey, a]));
  const out = [];
  for (const target of desired.targets) {
    const live = byPubkey.get(target.pubkey);
    const ids = target.communityIds?.length ? target.communityIds : (live?.deployments ?? []).map((d) => d.communityId);
    for (const communityId of ids) {
      const dep = (live?.deployments ?? []).find((d) => d.communityId === communityId);
      const applied = dep?.appliedRevision ?? live?.templateRevision ?? null;
      if (applied === desired.revision) {
        out.push({ communityId, hostLabel: target.hostLabel ?? target.hostId, state: "confirmed", applied: "now", text: "Updated" });
      } else {
        out.push({ communityId, hostLabel: target.hostLabel ?? target.hostId, state: "pending", text: live?.host?.healthy === false ? "Pending — host offline" : "Pending update" });
      }
    }
  }
  return out;
}

/** Edits a machine or cloud agent's name, instructions and/or model through its Black 4 host.
 * Retains the intended destinations and revision in `desiredEdits` so offline hosts show as pending across Buzz
 * reopens and automatically catch up when they reconnect. */
async function fleetSaveHostEdit({ hosts, askMachine, receipts, desiredEdits, snapshot, revision: forcedRevision, onlyPubkeys } = {}, agent, changes = {}) {
  if (typeof askMachine !== "function") throw new Error("This Buzz can't reach Black 4 hosts from the plugin");
  const snap = typeof snapshot === "function" ? snapshot() : snapshot;
  const peers = agent.templateId && Array.isArray(snap?.agents)
    ? snap.agents.filter((a) => a.templateId === agent.templateId && (a.can?.edit?.hostId ?? a.host?.id))
    : [];
  const allTargets = peers.length ? peers : [agent];
  const revision = forcedRevision ?? fleetMakeRevision(changes);
  const scopeKey = desiredEdits?.scopeOf?.(agent) ?? null;
  if (desiredEdits && scopeKey && !onlyPubkeys) {
    desiredEdits.put({
      scopeKey,
      revision,
      changes: {
        ...(typeof changes.name === "string" ? { name: changes.name } : {}),
        ...(typeof changes.instructions === "string" ? { instructions: changes.instructions } : {}),
        ...(typeof changes.model === "string" ? { model: changes.model } : {}),
      },
      targets: allTargets.map((t) => ({
        pubkey: t.pubkey,
        hostId: t.can?.edit?.hostId ?? t.host?.id ?? null,
        hostLabel: t.host?.label ?? null,
        communityIds: (t.deployments ?? []).map((d) => d.communityId),
      })),
      savedAt: Date.now(),
    });
  }
  const targets = onlyPubkeys ? allTargets.filter((t) => onlyPubkeys.has(t.pubkey)) : allTargets;
  const allReceipts = [];

  for (const target of targets) {
    const hostId = target.can?.edit?.hostId ?? target.host?.id;
    const host = fleetResolveHost(hosts, hostId);
    const offline = !host || target.host?.healthy === false;
    if (offline) {
      const pending = (target.deployments ?? []).map((d) => ({
        communityId: d.communityId, hostLabel: target.host?.label ?? hostId ?? "host",
        state: "pending", text: "Pending — host offline, will catch up automatically",
      }));
      receipts?.record(target.pubkey, pending);
      allReceipts.push(...pending);
      continue;
    }
    const perCommunity = new Map();
    const mergeReply = (reply) => {
      const list = Array.isArray(reply?.receipts) && reply.receipts.length
        ? reply.receipts
        : (target.deployments ?? []).map((d) => ({
          community: d.communityId,
          applied: reply?.applies === "after this turn" ? "after-turn" : "now",
          restarted: reply?.restarted !== false,
          ...(reply?.ok === false ? { error: reply.error || "Update failed" } : {}),
        }));
      for (const item of list) {
        const norm = fleetNormalizeReceipt(item, target, host);
        const prev = perCommunity.get(norm.communityId);
        // Keep the worst state across ops for the same community: error > after-turn > confirmed.
        if (!prev || norm.state === "error" || (norm.state === "after-turn" && prev.state === "confirmed")) perCommunity.set(norm.communityId, norm);
      }
    };
    const ops = [];
    const nextName = typeof changes.name === "string" ? changes.name.trim() : "";
    if (nextName && nextName !== target.name) ops.push({ op: "profile", pubkey: target.pubkey, name: nextName, templateRevision: revision });
    if (typeof changes.instructions === "string") ops.push({ op: "instructions.set", pubkey: target.pubkey, instructions: changes.instructions, templateRevision: revision });
    const nextModel = typeof changes.model === "string" ? changes.model.trim() : undefined;
    if (nextModel !== undefined && nextModel !== (target.model ?? "")) ops.push({ op: "settings.set", pubkey: target.pubkey, model: nextModel, templateRevision: revision });
    if (!ops.length) continue;
    for (const req of ops) {
      try {
        const res = await askMachine(host, req);
        mergeReply(res);
      } catch (error) {
        const msg = String(error?.message ?? error ?? "Host request failed");
        const unreachable = /unreachable|offline|timeout|econn|fetch|answer/i.test(msg);
        if (unreachable) {
          for (const d of target.deployments ?? []) {
            perCommunity.set(d.communityId, { communityId: d.communityId, hostLabel: host.label ?? host.id, state: "pending", text: "Pending — host offline, will catch up automatically" });
          }
        } else {
          mergeReply({ ok: false, error: msg });
        }
      }
    }
    const list = [...perCommunity.values()];
    receipts?.record(target.pubkey, list);
    allReceipts.push(...list);
  }
  if (targets.length > 1 && !onlyPubkeys) receipts?.record(agent.pubkey, allReceipts);
  return { revision, receipts: allReceipts, targetCount: targets.length };
}

/** Automatically replays any pending desired edit onto a host that has come back healthy with a lagging revision. */
async function fleetReconcilePendingEdits({ hosts, askMachine, receipts, desiredEdits, snapshot, inFlight = new Set(), onReconciled } = {}) {
  if (!desiredEdits || typeof askMachine !== "function" || !snapshot?.agents?.length) return [];
  const byPubkey = new Map(snapshot.agents.map((a) => [a.pubkey, a]));
  const caughtUp = [];
  for (const desired of desiredEdits.all()) {
    if (!desired?.revision || !Array.isArray(desired.targets)) continue;
    const lagging = new Set();
    let sampleAgent = null;
    for (const target of desired.targets) {
      const live = byPubkey.get(target.pubkey);
      if (!live) continue;
      sampleAgent ??= live;
      if (live.host?.healthy === false) continue;
      const deps = live.deployments ?? [];
      const behind = deps.length
        ? deps.some((d) => (d.appliedRevision ?? live.templateRevision ?? null) !== desired.revision)
        : (live.templateRevision ?? null) !== desired.revision;
      if (!behind) continue;
      const key = `${desired.revision}|${target.pubkey}`;
      if (inFlight.has(key)) continue;
      inFlight.add(key);
      lagging.add(target.pubkey);
    }
    if (!lagging.size || !sampleAgent) continue;
    try {
      const res = await fleetSaveHostEdit({ hosts, askMachine, receipts, desiredEdits, snapshot, revision: desired.revision, onlyPubkeys: lagging }, sampleAgent, desired.changes);
      caughtUp.push({ scopeKey: desired.scopeKey, revision: desired.revision, receipts: res.receipts });
      onReconciled?.();
    } finally {
      for (const pk of lagging) inFlight.delete(`${desired.revision}|${pk}`);
    }
  }
  return caughtUp;
}

/** The collector as the screens read it: the last real fleet, never a sample. */
function fleetStore(collector, joins, receipts) {
  return {
    snapshot: () => ({ snapshot: collector.snapshot(), loading: !collector.snapshot(), error: null }),
    subscribe: (fn) => {
      const off = collector.subscribe(() => fn());
      const offJoins = joins?.subscribe?.(fn);
      const offReceipts = receipts?.subscribe?.(fn);
      return () => { off(); offJoins?.(); offReceipts?.(); };
    },
    refresh: (options) => collector.refresh(options),
    approve: () => collector.approve?.() ?? Promise.resolve(false),
    dispose: () => collector.dispose(),
  };
}

/** Pinned communities on this computer, per Buzz identity: the device's localStorage, quietly absent when blocked. */
function fleetPins(viewer, storage = () => globalThis.localStorage) {
  const key = () => { const who = viewer(); return who ? `black4.fleet.pins.v1:${who}` : null; };
  return {
    get() {
      const k = key(); if (!k) return [];
      try { const list = JSON.parse(storage()?.getItem(k) ?? "[]"); return Array.isArray(list) ? list.filter((id) => typeof id === "string") : []; } catch { return []; }
    },
    set(ids) {
      const k = key(); if (!k) return;
      try { if (ids.length) storage()?.setItem(k, JSON.stringify(ids)); else storage()?.removeItem(k); } catch {}
    },
  };
}

function fleetPart(child, bridge = {}) {
  const ctx = bridge.ctx ?? child; // data and navigation from the plugin; only the page lives in the child scope
  const React = child.react;
  const ui = buzzUi(React);
  const collector = fleetCollector(ctx, { call: bridge.call, hosts: bridge.hosts ?? [], askMachine: bridge.askMachine, viewerKey: bridge.viewerKey });
  const joins = bridge.joins ?? fleetJoins();
  const receipts = bridge.receipts ?? fleetReceipts();
  const viewer = () => fleetViewer(ctx, bridge.viewerKey);
  const desiredEdits = bridge.desiredEdits ?? fleetDesiredEdits(viewer);
  const store = fleetStore(collector, joins, receipts);
  const reconcileInFlight = new Set();
  const offReconcile = collector.subscribe((nextSnap) => {
    void fleetReconcilePendingEdits({
      hosts: bridge.hosts, askMachine: bridge.askMachine, receipts, desiredEdits,
      snapshot: nextSnap, inFlight: reconcileInFlight, onReconciled: () => collector.refresh({ remote: true }),
    });
  });
  // What the page had open, so leaving for Buzz and coming back lands on the same agent.
  const memory = bridge.memory ?? { selectedPubkey: null, focusCommunity: null };
  const screens = fleetScreens(React, store, {
    memory,
    pins: bridge.pins ?? fleetPins(viewer),
    openTarget: (target) => fleetOpen(ctx, fleetOpenTarget(target, viewer())),
    editAgent: (agent, communityId) => fleetEdit(ctx, bridge, agent, communityId),
    readHostInstructions: (agent) => fleetReadHostInstructions(bridge, agent),
    saveHostEdit: (agent, changes) => fleetSaveHostEdit({ ...bridge, receipts, desiredEdits, snapshot: () => collector.snapshot() }, agent, changes),
    syncReceipts: (pubkey, agent) => {
      const live = receipts.get(pubkey);
      if (live.length) return live;
      return agent ? fleetRevisionReceipts(desiredEdits, collector.snapshot(), agent) : [];
    },
    receiptFor: (pubkey, communityId, agent) => {
      const live = receipts.forCommunity(pubkey, communityId);
      if (live) return live;
      if (!agent) return null;
      return fleetRevisionReceipts(desiredEdits, collector.snapshot(), agent).find((r) => r.communityId === communityId) ?? null;
    },
    deployAgent: (agent, communityId) => agent.can?.deploy?.via === "host"
      ? fleetDeployHost(ctx, { ...bridge, joins }, agent, communityId)
      : fleetDeploy(ctx, { ...bridge, joins }, agent, communityId),
    joinState: (pubkey, communityId) => joins.get(viewer(), pubkey, communityId),
    checkJoin: (pubkey, communityId) => {
      const member = fleetMember(ctx, pubkey, communityId);
      if (member) joins.set(viewer(), pubkey, communityId, "confirmed");
      return member;
    },
  });
  const { CommandCenterPage } = screens;

  function FleetBadge() {
    const [, setTick] = React.useState(0);
    React.useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
    const count = (store.snapshot()?.snapshot?.attention ?? []).filter((i) => i.severity === "down").length;
    return count ? ui.CountBadge({ count, label: `${count} agents are down` }) : null;
  }

  const disposers = [];
  const reg = child.pages?.register?.({
    id: FLEET_PAGE,
    title: FLEET_TITLE,
    primary: true,
    icon: bridge.icon ?? ui.glyphImage("radar"),
    placement: "dock",
    layout: "workspace",
    badge: FleetBadge,
    component: CommandCenterPage,
  });
  if (typeof reg === "function") disposers.push(reg);
  else if (reg?.dispose) disposers.push(() => reg.dispose());

  return {
    store,
    CommandCenterPage,
    dispose() {
      try { offReconcile?.(); } catch {}
      for (const fn of disposers.splice(0)) { try { fn(); } catch {} }
      try { store.dispose(); } catch {}
    },
  };
}

/** Staff-gated slot for the Command Center: offered only while staff + connected. */
function fleetSlot(ctx, bridge = {}) {
  let scope = null;
  let part = null;
  let offered = false;
  // Outlive the page and the scope: a join asked for stays pending until Buzz lists it, whatever remounts between.
  const joins = fleetJoins();
  const receipts = fleetReceipts();
  const memory = { selectedPubkey: null, focusCommunity: null };
  const start = (child) => {
    try { part = fleetPart(child, { ...bridge, ctx, joins, receipts, memory }); } catch (error) { bridge.report?.(error); }
  };
  const withdraw = () => {
    if (!offered && !scope && !part) return;
    offered = false;
    try { part?.dispose?.(); } catch {}
    part = null;
    const current = scope;
    scope = null;
    try { Promise.resolve(current?.dispose?.()).catch(() => {}); } catch {}
  };
  const offer = () => {
    if (offered) return;
    offered = true;
    try {
      if (typeof ctx.plugin === "function") {
        scope = ctx.plugin({
          name: "black4-command-center",
          inject: FLEET_INJECT,
          apply: (child) => {
            start(child);
            child.effect?.(() => () => { try { part?.dispose?.(); } catch {} part = null; });
          },
        });
      } else {
        start(ctx);
      }
    } catch (error) {
      offered = false;
      bridge.report?.(error);
    }
  };
  return {
    offer,
    withdraw,
    dispose: withdraw,
    get offered() { return offered; },
    get part() { return part; },
  };
}

/** Exact match against Buzz's real ComposerToolProps `scope` (`${relayUrl}:${viewer}`),
 * never substring matching; falls back to relay snapshot only when `scope` is absent. */
function fleetScopeMatches(expectedOrigin, expectedViewer, composerProps, relaySnap) {
  const scopeStr = typeof composerProps?.scope === "string" ? composerProps.scope : "";
  if (scopeStr === "disconnected") return false;
  if (scopeStr) {
    if (!expectedOrigin || !expectedViewer) return false;
    return scopeStr === `${expectedOrigin}:${expectedViewer}`;
  }
  const activeViewer = relaySnap?.viewer ?? null;
  const activeOrigin = relaySnap?.origin ?? null;
  if (expectedViewer && activeViewer !== expectedViewer) return false;
  if (expectedOrigin && activeOrigin !== expectedOrigin) return false;
  return true;
}

/** Pure matcher for the one-time "Ask in #channel" composer mention handoff.
 * Fails closed unless the conversation open succeeded, the request is unexpired
 * and unconsumed, and scope (origin + viewer), channel, and thread all match. */
function fleetMatchesAskTarget(pending, composerProps, relaySnap, now = Date.now()) {
  if (!pending || !pending.opened || pending.consumed) return false;
  if (now > pending.expiresAt) return false;
  if (!composerProps || composerProps.disabled) return false;
  if (!composerProps.channelId || composerProps.channelId !== pending.channelId) return false;
  if ((composerProps.threadRootId ?? null) !== (pending.threadRootId ?? null)) return false;
  return fleetScopeMatches(pending.communityOrigin, pending.viewer, composerProps, relaySnap);
}

function fleetInsertAccepted(result) {
  if (result === false) return false;
  if (result && typeof result === "object") {
    if (result.ok === false || result.inserted === false) return false;
    if (result.status === "failed" || result.status === "rejected" || result.status === "cancelled") return false;
  }
  return true;
}

/** One-time composer mention handoff for "Ask in #channel" via `ctx.conversation.registerTool`.
 * 1. Opens the scoped conversation via `fleetOpen`.
 * 2. Arms only after opening succeeds; failed/cancelled opens clear the pending slot.
 * 3. Matches an existing recipient by pubkey (skipping duplicate insertMention).
 * 4. Checks what `insertMention({ pubkey, name })` returns before focusing, and never sends. */
function fleetCreateAskHandoff(ctx, { ttlMs = 15_000, now = () => Date.now(), viewerKey, react, onNotice } = {}) {
  const React = react ?? ctx?.react;
  const ui = React ? buzzUi(React) : null;
  let pending = null;
  let activeNotice = null;
  let seq = 0;
  const listeners = new Set();
  const noticeListeners = new Set();
  if (typeof onNotice === "function") noticeListeners.add(onNotice);
  const notify = () => {
    for (const fn of [...listeners]) {
      try { fn(); } catch {}
    }
  };
  const emitNotice = (notice) => {
    for (const fn of [...noticeListeners]) {
      try { fn(notice); } catch {}
    }
  };
  const noticeMatchesComposer = (notice, composerProps, relaySnap, ts) => {
    if (!notice || ts > notice.expiresAt || !composerProps) return false;
    if (!composerProps.channelId || composerProps.channelId !== notice.channelId) return false;
    if ((composerProps.threadRootId ?? null) !== (notice.threadRootId ?? null)) return false;
    if (!fleetScopeMatches(notice.communityOrigin, notice.viewer, composerProps, relaySnap)) return false;
    const recipients = Array.isArray(composerProps.recipients) ? composerProps.recipients : [];
    if (recipients.some((r) => String(r?.pubkey ?? "").toLowerCase() === notice.recipientPubkey)) return false;
    return true;
  };

  const tryConsume = (composerProps) => {
    if (!pending) return false;
    const ts = now();
    if (ts > pending.expiresAt) {
      pending = null;
      return false;
    }
    let relaySnap = null;
    try { relaySnap = ctx?.relay?.snapshot?.() ?? null; } catch { relaySnap = null; }
    if (!fleetMatchesAskTarget(pending, composerProps, relaySnap, ts)) return false;

    const current = pending;
    const recipient = current.recipient;
    const wantKey = String(recipient.pubkey).toLowerCase();
    const recipients = Array.isArray(composerProps.recipients) ? composerProps.recipients : [];
    const alreadyMentioned = recipients.some((r) => String(r?.pubkey ?? "").toLowerCase() === wantKey);
    if (alreadyMentioned) {
      current.consumed = true;
      pending = null;
      try { composerProps.focus?.(); } catch {}
      return true;
    }
    const failManual = () => {
      current.consumed = true;
      pending = null;
      const message = `Channel opened. Mention ${recipient.name} to ask.`;
      activeNotice = {
        channelId: current.channelId,
        threadRootId: current.threadRootId ?? null,
        viewer: current.viewer ?? null,
        communityOrigin: current.communityOrigin ?? null,
        recipientPubkey: wantKey,
        message,
        expiresAt: now() + ttlMs,
      };
      emitNotice({
        status: "manual-mention",
        channelId: current.channelId,
        channelName: current.channelName,
        agentName: recipient.name,
        message,
      });
      notify();
      return false;
    };
    if (typeof composerProps.insertMention !== "function") return failManual();
    let inserted;
    try {
      inserted = composerProps.insertMention({ pubkey: recipient.pubkey, name: recipient.name });
    } catch {
      return failManual();
    }
    if (!fleetInsertAccepted(inserted)) return failManual();
    current.consumed = true;
    pending = null;
    try { composerProps.focus?.(); } catch {}
    return true;
  };

  let unregister = null;
  const hasComposerTool = Boolean(React && typeof ctx?.conversation?.registerTool === "function");
  if (hasComposerTool) {
    function AskAgentComposerTool(composerProps) {
      const [, setTick] = React.useState(0);
      React.useEffect(() => {
        const wake = () => setTick((n) => n + 1);
        listeners.add(wake);
        return () => { listeners.delete(wake); };
      }, []);
      React.useEffect(() => {
        tryConsume(composerProps);
      });
      let relaySnap = null;
      try { relaySnap = ctx?.relay?.snapshot?.() ?? null; } catch { relaySnap = null; }
      const ts = now();
      if (activeNotice && ts > activeNotice.expiresAt) activeNotice = null;
      if (activeNotice && noticeMatchesComposer(activeNotice, composerProps, relaySnap, ts)) {
        return ui ? ui.Caption(activeNotice.message) : null;
      }
      return null;
    }
    try {
      const reg = ctx.conversation.registerTool({
        id: "black4-ask-agent",
        title: "Black 4 Ask",
        order: 99,
        component: AskAgentComposerTool,
      });
      if (typeof reg === "function") unregister = reg;
      else if (typeof reg?.dispose === "function") unregister = () => reg.dispose();
    } catch {
      unregister = null;
    }
  }

  async function ask({ agent, target }) {
    if (!agent?.pubkey || !target?.channelId) {
      throw new Error("A verified channel and agent are required to ask in a channel.");
    }
    let relaySnap = null;
    try { relaySnap = ctx?.relay?.snapshot?.() ?? null; } catch { relaySnap = null; }
    const viewer = target.viewer ?? fleetViewer(ctx, viewerKey) ?? relaySnap?.viewer ?? null;
    const communityOrigin = target.communityId ?? target.communityOrigin ?? relaySnap?.origin ?? null;
    const profile = relaySnap?.session?.profiles?.snapshot?.()?.get?.(agent.pubkey);
    const name = String(agent.name || profile?.displayName || profile?.name || profile?.username || agent.pubkey.slice(0, 8)).trim();
    const requestId = ++seq;
    const channelName = target.channelName ? String(target.channelName).replace(/^#/, "").trim() : undefined;
    const entry = {
      id: requestId,
      viewer,
      communityOrigin,
      channelId: target.channelId,
      channelName,
      threadRootId: target.threadRootId ?? target.threadId ?? null,
      recipient: { pubkey: agent.pubkey, name },
      opened: false,
      consumed: false,
      expiresAt: now() + ttlMs,
    };
    pending = entry;
    activeNotice = null;
    try {
      const openTarget = fleetOpenTarget({
        communityId: communityOrigin,
        channelId: target.channelId,
        threadId: entry.threadRootId ?? undefined,
      }, viewer);
      const openedResult = await fleetOpen(ctx, openTarget, { strict: true });
      if (openedResult?.status !== "opened") {
        throw new Error("Buzz didn't confirm the channel opened.");
      }
      if (pending && pending.id === requestId) {
        entry.opened = true;
        entry.expiresAt = now() + ttlMs;
        notify();
      }
      return {
        ok: true,
        via: hasComposerTool ? "composer-tool" : "navigation",
        channelId: target.channelId,
        channelName: target.channelName ? String(target.channelName).replace(/^#/, "") : undefined,
        mention: `@${name}`,
        target: openTarget,
      };
    } catch (error) {
      if (pending && pending.id === requestId) pending = null;
      throw error;
    }
  }

  return {
    hasComposerTool,
    ask,
    tryConsume,
    subscribeNotice: (fn) => {
      if (typeof fn !== "function") return () => {};
      noticeListeners.add(fn);
      return () => { noticeListeners.delete(fn); };
    },
    peek: () => (pending ? { ...pending, recipient: { ...pending.recipient } } : null),
    clear: () => { pending = null; activeNotice = null; },
    dispose: () => {
      pending = null;
      activeNotice = null;
      listeners.clear();
      noticeListeners.clear();
      try { unregister?.(); } catch {}
      unregister = null;
    },
  };
}

export { fleetOpenTarget, fleetOpen, fleetJoins, fleetReceipts, fleetDesiredEdits, fleetRevisionReceipts, fleetReconcilePendingEdits, fleetPins, fleetDeploy, fleetDeployHost, fleetReadHostInstructions, fleetSaveHostEdit, fleetMember, fleetEdit, fleetStore, fleetPart, fleetSlot, fleetMatchesAskTarget, fleetCreateAskHandoff, FLEET_PAGE, FLEET_TITLE };
