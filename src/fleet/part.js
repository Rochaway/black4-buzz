// ---- Command Center: page, live data, navigation, edit and deploy -----------
// Staff open "Black 4 Agents" in the dock and land here: every agent in every community, live. Data comes only from
// fleetCollector (src/fleet/data.js); fixtures never ship. Opens use Buzz's own navigation contract and report failure.

const FLEET_INJECT = Object.freeze(["react", "pages"]);
const FLEET_PAGE = "black4-command-center";
const FLEET_TITLE = "Command Center";
const FLEET_SWITCH_MS = 8000;

/** A Command Center target as a Buzz open target. Throws when it can't be expressed. */
function fleetOpenTarget(target, viewer) {
  if (target?.reviews) {
    return {
      version: 1,
      kind: "page",
      pluginId: "ai.black4",
      pageId: "reviews",
      ...(target.businessId ? { route: { version: 1, params: { businessId: target.businessId } } } : {}),
    };
  }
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

/** The collector as the screens read it: the last real fleet, never a sample. */
function fleetStore(collector, joins) {
  return {
    snapshot: () => ({ snapshot: collector.snapshot(), loading: !collector.snapshot(), error: null }),
    subscribe: (fn) => {
      const off = collector.subscribe(() => fn());
      const offJoins = joins?.subscribe?.(fn);
      return () => { off(); offJoins?.(); };
    },
    refresh: (options) => collector.refresh(options),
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
  const store = fleetStore(collector, joins);
  const viewer = () => fleetViewer(ctx, bridge.viewerKey);
  // What the page had open, so leaving for Buzz and coming back lands on the same agent.
  const memory = bridge.memory ?? { selectedPubkey: null, focusCommunity: null };
  const screens = fleetScreens(React, store, {
    memory,
    pins: bridge.pins ?? fleetPins(viewer),
    openTarget: (target) => fleetOpen(ctx, fleetOpenTarget(target, viewer())),
    editAgent: (agent, communityId) => fleetEdit(ctx, bridge, agent, communityId),
    deployAgent: (agent, communityId) => fleetDeploy(ctx, { ...bridge, joins }, agent, communityId),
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
  const memory = { selectedPubkey: null, focusCommunity: null };
  const start = (child) => {
    try { part = fleetPart(child, { ...bridge, ctx, joins, memory }); } catch (error) { bridge.report?.(error); }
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

export { fleetOpenTarget, fleetOpen, fleetJoins, fleetPins, fleetDeploy, fleetMember, fleetEdit, fleetStore, fleetPart, fleetSlot, fleetMatchesAskTarget, fleetCreateAskHandoff, FLEET_PAGE, FLEET_TITLE };
