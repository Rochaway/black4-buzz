// ---- Fleet Command Center: page registration & staff gate ------------------
// Registers the staff-only Command Center page in ai.black4, pinned in the
// dock and gated on staff + connected (same gate as Black 4 hardware).
// Wires to `fleetData` when src/fleet/data.js is present, falling back to
// `fleetFixtureSnapshot` so the UI runs end-to-end immediately.

const FLEET_INJECT = Object.freeze(["react", "pages"]);
const FLEET_PAGE = "command-center";

function fleetFixtureStore() {
  let state = { snapshot: fleetFixtureSnapshot(), loading: false, error: null };
  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch {} } };
  return {
    snapshot: () => state,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    refresh: () => {
      state = { snapshot: fleetFixtureSnapshot(Date.now()), loading: false, error: null };
      emit();
    },
    dispose: () => { listeners.clear(); },
  };
}

function fleetOpenNavigation(ctx, target) {
  if (!target) return false;
  let nav;
  try { nav = ctx.reflect?.get?.("navigation") ?? ctx.navigation; } catch { nav = undefined; }
  if (typeof nav?.open !== "function") return false;
  let viewer;
  try { viewer = ctx.relay?.snapshot?.()?.viewer; } catch { viewer = undefined; }
  const scope = target.communityId && viewer ? { viewer, communityOrigin: target.communityId } : undefined;
  let dest = null;
  if (target.threadId && target.channelId) {
    dest = { version: 1, kind: "thread", channelId: target.channelId, threadRootId: target.threadId, ...(scope ? { scope } : {}) };
  } else if (target.channelId) {
    dest = { version: 1, kind: "channel", channelId: target.channelId, ...(scope ? { scope } : {}) };
  } else if (target.communityId) {
    dest = { version: 1, kind: "community", communityOrigin: target.communityId, ...(scope ? { scope } : {}) };
  }
  if (!dest) return false;
  try {
    void Promise.resolve(nav.open(dest)).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

function fleetPart(ctx, bridge = {}) {
  const React = ctx.react;
  const ui = buzzUi(React);
  const store = typeof fleetData === "function" ? fleetData(ctx, bridge) : fleetFixtureStore();
  const screens = fleetScreens(React, store, {
    ...bridge,
    openTarget: (target) => {
      if (typeof bridge.openTarget === "function") return bridge.openTarget(target);
      return fleetOpenNavigation(ctx, target);
    },
  });
  const { CommandCenterPage } = screens;

  function FleetBadge() {
    const [, setTick] = React.useState(0);
    React.useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
    const count = store.snapshot()?.snapshot?.attention?.length ?? 0;
    if (!count) return null;
    return ui.CountBadge({ count, label: `${count} fleet issues need attention` });
  }

  const disposers = [];
  const reg = ctx.pages?.register?.({
    id: FLEET_PAGE,
    title: "Command Center",
    icon: ui.glyphImage("radar"),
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
      try { store.dispose?.(); } catch {}
    },
  };
}

/** Staff-gated slot for Command Center: offered only while staff + connected. */
function fleetSlot(ctx, bridge = {}) {
  let scope = null;
  let part = null;
  let offered = false;
  const start = (child) => {
    try { part = fleetPart(child, bridge); } catch (error) { bridge.report?.(error); }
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
