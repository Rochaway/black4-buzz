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
  try { viewer = ctx?.relay?.snapshot?.()?.viewer ?? ctx?.reflect?.get?.("communityReader")?.snapshot?.()?.viewer; } catch { viewer = undefined; }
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
  try { viewer = ctx.relay?.snapshot?.()?.viewer ?? ctx.reflect?.get?.("communityReader")?.snapshot?.()?.viewer; } catch { viewer = undefined; }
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

/** Reads `store.snapshot()` and confirms whether `pubkey` is present in `communityId`. */
function fleetHasMembership(store, pubkey, communityId) {
  if (!store?.snapshot || !pubkey || !communityId) return false;
  const raw = store.snapshot();
  const snap = raw && typeof raw === "object" && "snapshot" in raw ? raw.snapshot : raw;
  const agent = (snap?.agents ?? []).find((a) => a.pubkey === pubkey);
  if (!agent) return false;
  if (Array.isArray(agent.deployments) && agent.deployments.some((d) => d.communityId === communityId)) return true;
  if (Array.isArray(agent.communities) && agent.communities.some((c) => c.id === communityId)) return true;
  return false;
}

/** Waits briefly for Buzz's selected relay origin to match `communityId` after switching. */
async function fleetWaitForOrigin(ctx, communityId, timeoutMs = 2000) {
  const readOrigin = () => { try { return ctx.relay?.snapshot?.()?.origin ?? null; } catch { return null; } };
  if (readOrigin() === communityId) return communityId;
  if (typeof ctx.relay?.subscribe !== "function") return readOrigin();
  return new Promise((resolve) => {
    let done = false;
    let off = () => {};
    const finish = (val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { off(); } catch {}
      resolve(val);
    };
    const timer = setTimeout(() => finish(readOrigin()), timeoutMs);
    off = ctx.relay.subscribe(() => {
      const nowOrigin = readOrigin();
      if (nowOrigin === communityId) finish(nowOrigin);
    }) ?? (() => {});
    const immediate = readOrigin();
    if (immediate === communityId) finish(immediate);
  });
}

/** Safe 4-step deploy: await switch to destination B, require selected origin === B,
 * resolve eligible entry's Buzz join key on B immediately before join, join with that key,
 * re-read membership, and confirm the exact (communityId, pubkey) pair. */
async function fleetDeployToCommunity(ctx, store, { pubkey, communityId, communityName }) {
  let agentsSvc;
  try { agentsSvc = ctx.reflect?.get?.("agents") ?? ctx.agents; } catch { agentsSvc = undefined; }
  if (typeof agentsSvc?.join === "function") {
    await fleetOpenNavigation(ctx, { communityId });
    const currentOrigin = await fleetWaitForOrigin(ctx, communityId);
    if (!currentOrigin || currentOrigin !== communityId) {
      throw new Error(`Could not confirm Buzz switched to ${communityName} before joining${currentOrigin ? ` (selected origin is ${currentOrigin})` : " (selected origin unavailable)"}.`);
    }
    let joinKey = pubkey;
    if (typeof agentsSvc.joinable === "function") {
      const eligible = await Promise.resolve(agentsSvc.joinable());
      const list = Array.isArray(eligible) ? eligible : [];
      const match = list.find((entry) => {
        if (typeof entry === "string") return entry === pubkey;
        return entry?.pubkey === pubkey || entry?.key === pubkey || entry?.agentKey === pubkey;
      });
      if (!match) {
        throw new Error(`This agent cannot be added to ${communityName} from this device.`);
      }
      joinKey = typeof match === "string" ? match : (match.key ?? match.agentKey ?? match.id ?? match.pubkey);
    }
    await Promise.resolve(agentsSvc.join(joinKey));
    await Promise.resolve(store.refresh?.({ remote: true }));
    const verified = fleetHasMembership(store, pubkey, communityId);
    return { communityId, communityName, verified };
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
    openBuzzAgents: (pubkey, communityId) => {
      if (typeof bridge.openBuzzAgents === "function") return bridge.openBuzzAgents(pubkey, communityId);
      return fleetOpenBuzzAgents(ctx, pubkey, communityId);
    },
    openNewHardwareAgent: () => {
      if (typeof bridge.openNewHardwareAgent === "function") return bridge.openNewHardwareAgent();
      return fleetOpenBuzzAgents(ctx);
    },
    deployAgent: async (req) => {
      if (typeof bridge.deployAgent === "function") return bridge.deployAgent(req);
      return fleetDeployToCommunity(ctx, store, req);
    },
    checkMembership: async ({ pubkey, communityId }) => {
      if (typeof bridge.checkMembership === "function") return bridge.checkMembership({ pubkey, communityId });
      await Promise.resolve(store.refresh?.({ remote: true }));
      return fleetHasMembership(store, pubkey, communityId);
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

export { fleetCommandCenter, fleetBuildOpenTarget, fleetOpenNavigation, fleetOpenBuzzAgents, fleetDeployToCommunity, fleetHasMembership };
