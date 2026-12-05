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

export { fleetOpenTarget, fleetOpen, fleetJoins, fleetDeploy, fleetMember, fleetEdit, fleetStore, fleetPart, fleetSlot, FLEET_PAGE, FLEET_TITLE };
