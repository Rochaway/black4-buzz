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

export { fleetOpenTarget, fleetOpen, fleetMatchesAskTarget, fleetCreateAskHandoff };
