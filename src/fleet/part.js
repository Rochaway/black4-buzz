// ---- Fleet Command Center: live collector + navigation + page wiring -------
// Connects `fleetCollector` (src/fleet/data.js) and `fleetScreens` (src/fleet/ui.js)
// into the unified `black4-agents` dock page ("Black 4 Agents"): customers land
// on the community scope ("Agents in [community]"), staff land on "Command Center"
// with a "This community | All communities" scope switch (defaulting to All).

/** Builds a Buzz host `parseOpenTarget`-compatible navigation target:
 * - thread: `{ version: 1, kind: "conversation", scope, channelId, messageId, threadRootId }`
 *   (uses threadRootId for both messageId and threadRootId when no specific messageId is given)
 * - channel: `{ version: 1, kind: "conversation", scope, channelId }`
 * - community roster: `{ version: 1, kind: "page", pluginId: "buzz.agents", pageId: "agents", scope }` */
function fleetBuildOpenTarget(ctx, target) {
  if (!target || typeof target !== "object") return null;
  let viewer;
  try { viewer = ctx?.relay?.snapshot?.()?.viewer; } catch { viewer = undefined; }
  const origin = target.communityId ?? target.communityOrigin;
  const scope = origin && viewer ? { viewer, communityOrigin: origin } : undefined;
  if (target.channelId) {
    const base = {
      version: 1,
      kind: "conversation",
      channelId: target.channelId,
      ...(scope ? { scope } : {}),
    };
    const rootId = target.threadRootId ?? target.threadId;
    if (rootId) {
      return { ...base, messageId: target.messageId ?? rootId, threadRootId: rootId };
    }
    return base;
  }
  if (origin) {
    const params = target.agentPubkey ? { agent: target.agentPubkey } : undefined;
    return {
      version: 1,
      kind: "page",
      pluginId: "buzz.agents",
      pageId: "agents",
      ...(scope ? { scope } : {}),
      ...(params ? { route: { version: 1, params } } : {}),
    };
  }
  return null;
}

async function fleetOpenNavigation(ctx, target) {
  const dest = fleetBuildOpenTarget(ctx, target);
  if (!dest) throw new Error("No valid Buzz destination to open.");
  let nav;
  try { nav = ctx.reflect?.get?.("navigation") ?? ctx.navigation; } catch { nav = undefined; }
  if (typeof nav?.open !== "function") throw new Error("Navigation is unavailable in this Buzz host.");
  const result = await Promise.resolve(nav.open(dest));
  if (result && (result.status === "failed" || result.status === "rejected" || result.status === "unsupported" || result.ok === false)) {
    throw new Error(result.reason ?? result.error ?? result.message ?? `Buzz could not open that destination (${result.status ?? "failed"}).`);
  }
  return { ok: true, target: dest, result };
}

async function fleetOpenBuzzAgents(ctx, pubkey, communityId) {
  let nav;
  try { nav = ctx.reflect?.get?.("navigation") ?? ctx.navigation; } catch { nav = undefined; }
  if (typeof nav?.open !== "function") throw new Error("Navigation is unavailable in this Buzz host.");
  let viewer;
  try { viewer = ctx.relay?.snapshot?.()?.viewer; } catch { viewer = undefined; }
  const scope = communityId && viewer ? { viewer, communityOrigin: communityId } : undefined;
  const params = pubkey ? { agent: pubkey } : {};
  const dest = {
    version: 1,
    kind: "page",
    pluginId: "buzz.agents",
    pageId: "agents",
    ...(scope ? { scope } : {}),
    route: { version: 1, params },
  };
  const result = await Promise.resolve(nav.open(dest));
  if (result && (result.status === "failed" || result.status === "rejected" || result.status === "unsupported" || result.ok === false)) {
    throw new Error(result.reason ?? result.error ?? result.message ?? `Buzz could not open agent settings (${result.status ?? "failed"}).`);
  }
  return { ok: true, target: dest, result };
}

/** Safe 4-step deploy: switch Buzz to destination B, verify selected origin is B,
 * resolve joinable() on B immediately before join, join, and re-read membership. */
async function fleetDeployToCommunity(ctx, store, { pubkey, communityId, communityName }) {
  let agentsSvc;
  try { agentsSvc = ctx.reflect?.get?.("agents") ?? ctx.agents; } catch { agentsSvc = undefined; }
  if (typeof agentsSvc?.join === "function") {
    await fleetOpenNavigation(ctx, { communityId });
    const currentOrigin = ctx.relay?.snapshot?.()?.origin;
    if (currentOrigin && currentOrigin !== communityId) {
      throw new Error(`Switch Buzz to ${communityName} before joining (selected origin is still ${currentOrigin}).`);
    }
    if (typeof agentsSvc.joinable === "function") {
      const eligible = await Promise.resolve(agentsSvc.joinable());
      const list = Array.isArray(eligible) ? eligible : [];
      const ok = list.some((entry) => (typeof entry === "string" ? entry : entry?.pubkey) === pubkey);
      if (!ok) {
        throw new Error(`This agent is not joinable in ${communityName} from this device.`);
      }
    }
    await Promise.resolve(agentsSvc.join(pubkey));
    await Promise.resolve(store.refresh?.({ remote: true }));
    return { communityId, communityName, verified: true };
  }
  if (typeof store.deployAgent === "function") {
    return store.deployAgent({ pubkey, communityId, communityName });
  }
  throw new Error("Deploy is not supported in this Buzz host yet.");
}

/** Builds the live Command Center store, page component, and dock badge. */
function fleetCommandCenter(ctx, bridge = {}) {
  const React = ctx.react;
  const ui = buzzUi(React);
  const store = bridge.store ?? fleetCollector(ctx, {
    call: bridge.call,
    hosts: bridge.hosts,
    askMachine: bridge.askMachine,
    viewerKey: bridge.viewerKey,
  });
  const screens = fleetScreens(React, store, {
    ...bridge,
    currentCommunityId: bridge.currentCommunityId ?? (() => {
      try { return ctx.relay?.snapshot?.()?.origin ?? null; } catch { return null; }
    }),
    openTarget: (target) => {
      if (typeof bridge.openTarget === "function") return bridge.openTarget(target);
      return fleetOpenNavigation(ctx, target);
    },
    openBuzzAgents: (pubkey) => {
      if (typeof bridge.openBuzzAgents === "function") return bridge.openBuzzAgents(pubkey);
      return fleetOpenBuzzAgents(ctx, pubkey);
    },
    openNewHardwareAgent: () => {
      if (typeof bridge.openNewHardwareAgent === "function") return bridge.openNewHardwareAgent();
      return fleetOpenBuzzAgents(ctx);
    },
    deployAgent: async (req) => {
      if (typeof bridge.deployAgent === "function") return bridge.deployAgent(req);
      return fleetDeployToCommunity(ctx, store, req);
    },
    retryCommunityMembership: async (communityId) => {
      if (typeof bridge.retryCommunityMembership === "function") return bridge.retryCommunityMembership(communityId);
      return store.refresh?.({ remote: true });
    },
  });
  const { CommandCenterPage } = screens;

  function FleetBadge() {
    const [, setTick] = React.useState(0);
    React.useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
    const raw = store.snapshot();
    const snap = raw && typeof raw === "object" && "snapshot" in raw ? raw.snapshot : raw;
    const count = snap?.attention?.length ?? 0;
    if (!count) return null;
    return ui.CountBadge({ count, label: `${count} fleet issues need attention` });
  }

  return {
    store,
    CommandCenterPage,
    FleetBadge,
    dispose() {
      try { store.dispose?.(); } catch {}
    },
  };
}

export { fleetCommandCenter, fleetBuildOpenTarget, fleetOpenNavigation, fleetOpenBuzzAgents, fleetDeployToCommunity };
