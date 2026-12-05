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
  if (result && (result.status === "failed" || result.status === "rejected" || result.status === "cancelled" || result.status === "canceled" || result.status === "unsupported" || result.ok === false)) {
    throw new Error(result.reason ?? result.error ?? result.message ?? `Buzz could not open that destination (${result.status ?? "failed"}).`);
  }
  return { ok: true, target: dest, result };
}

/** Pure matcher for the one-time composer mention handoff.
 * Fails closed unless the open succeeded, the request is unexpired and unconsumed,
 * and viewer, community, channel, and thread all match. */
function fleetMatchesAskTarget(pending, composerProps, relaySnap, now = Date.now()) {
  if (!pending || !pending.opened || pending.consumed) return false;
  if (now > pending.expiresAt) return false;
  if (!composerProps || composerProps.disabled) return false;
  if (composerProps.scope === "disconnected") return false;
  if (!composerProps.channelId || composerProps.channelId !== pending.channelId) return false;
  if ((composerProps.threadRootId ?? null) !== (pending.threadRootId ?? null)) return false;

  const activeViewer = composerProps.viewer ?? relaySnap?.viewer ?? null;
  const activeOrigin = composerProps.communityOrigin ?? relaySnap?.origin ?? null;
  const scopeStr = typeof composerProps.scope === "string" ? composerProps.scope : "";

  if (pending.viewer) {
    if (activeViewer) {
      if (activeViewer !== pending.viewer) return false;
    } else if (!scopeStr || !scopeStr.includes(pending.viewer)) {
      return false;
    }
  }
  if (pending.communityOrigin) {
    if (activeOrigin) {
      if (activeOrigin !== pending.communityOrigin) return false;
    } else if (!scopeStr || !scopeStr.includes(pending.communityOrigin)) {
      return false;
    }
  }
  return true;
}

/** Plugin-side one-time mention handoff via `ctx.conversation.registerTool`.
 * Opens a scoped `kind: "conversation"` target and only arms the composer
 * insertion after `nav.open` succeeds. Keeps any existing draft, inserts the
 * actual `{ pubkey, name }` recipient once, focuses the composer, and leaves
 * Send to the customer. */
function fleetCreateAskHandoff(ctx, { ttlMs = 15_000, now = () => Date.now() } = {}) {
  const React = ctx?.react;
  let pending = null;
  let seq = 0;
  const listeners = new Set();
  const notify = () => {
    for (const fn of [...listeners]) {
      try { fn(); } catch {}
    }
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

    const recipient = pending.recipient;
    const recipients = Array.isArray(composerProps.recipients) ? composerProps.recipients : [];
    const alreadyMentioned = recipients.some((r) => r?.pubkey === recipient.pubkey);
    if (alreadyMentioned) {
      pending.consumed = true;
      pending = null;
      try { composerProps.focus?.(); } catch {}
      return true;
    }
    if (typeof composerProps.insertMention !== "function") return false;
    const inserted = composerProps.insertMention({ pubkey: recipient.pubkey, name: recipient.name });
    if (inserted === false) return false;
    pending.consumed = true;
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
    let readerSnap = null;
    try { readerSnap = ctx?.reflect?.get?.("communityReader")?.snapshot?.() ?? null; } catch { readerSnap = null; }
    const viewer = target.viewer ?? relaySnap?.viewer ?? readerSnap?.viewer ?? null;
    const communityOrigin = target.communityId ?? target.communityOrigin ?? relaySnap?.origin ?? null;
    const profile = relaySnap?.session?.profiles?.snapshot?.()?.get?.(agent.pubkey);
    const name = String(agent.name || profile?.displayName || profile?.name || profile?.username || agent.pubkey.slice(0, 8)).trim();
    const requestId = ++seq;
    const entry = {
      id: requestId,
      viewer,
      communityOrigin,
      channelId: target.channelId,
      threadRootId: target.threadRootId ?? target.threadId ?? null,
      recipient: { pubkey: agent.pubkey, name },
      opened: false,
      consumed: false,
      expiresAt: now() + ttlMs,
    };
    // Any new request supersedes an older pending one, but stays unarmed until nav.open succeeds.
    pending = entry;
    try {
      const opened = await fleetOpenNavigation(ctx, {
        communityId: communityOrigin,
        channelId: target.channelId,
        threadRootId: entry.threadRootId ?? undefined,
        messageId: target.messageId,
      });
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
        target: opened.target,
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
    peek: () => (pending ? { ...pending, recipient: { ...pending.recipient } } : null),
    clear: () => { pending = null; },
    dispose: () => {
      pending = null;
      listeners.clear();
      try { unregister?.(); } catch {}
      unregister = null;
    },
  };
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
  const ownsAskHandoff = !bridge.askHandoff;
  const askHandoff = bridge.askHandoff ?? fleetCreateAskHandoff(ctx);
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
    askAgentInChannel: ({ agent, target }) => {
      if (typeof bridge.askAgentInChannel === "function") return bridge.askAgentInChannel({ agent, target });
      if (target?.channelId && agent?.pubkey) return askHandoff.ask({ agent, target });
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
    askHandoff,
    CommandCenterPage,
    FleetBadge,
    dispose() {
      try { store.dispose?.(); } catch {}
      if (ownsAskHandoff) {
        try { askHandoff.dispose?.(); } catch {}
      }
    },
  };
}

export {
  fleetCommandCenter,
  fleetBuildOpenTarget,
  fleetOpenNavigation,
  fleetOpenBuzzAgents,
  fleetDeployToCommunity,
  fleetHasMembership,
  fleetCreateAskHandoff,
  fleetMatchesAskTarget,
};
