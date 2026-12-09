// ---- Reviews: what it gives Buzz -----------------------------------------------
// The dock page (Activity's list and preview), the side panel, the message
// card, the Team sidebar's Decisions section, key commands and OS
// notifications. Started in its own scope (reviewsSlot), so a fault here is
// reported in Settings and never stops the MCP connection or the agent tools.

/** Services Reviews needs. The rest (navigation, shortcuts, notifications,
 * sidebarSections) it reads with ctx.reflect.get and uses when Buzz has them:
 * Buzz has no optional inject. */
const REVIEWS_INJECT = Object.freeze(["react", "pages", "panels", "conversation"]);
const REVIEWS_PAGE = "reviews";
/** Start inline chat review cards collapsed when a message carries this many or more review links. */
const INLINE_REVIEW_COLLAPSE_THRESHOLD = 3;
/** The page's route: { business?, asset?, item? } (a sidebar row, a notification). */
const REVIEWS_ROUTE = Object.freeze({ version: 1, validate: (params) => !!params && typeof params === "object" && !Array.isArray(params)
  && Object.entries(params).every(([key, value]) => ["business", "asset", "item"].includes(key) && typeof value === "string" && value.length <= 200) });
/** A link can open Reviews without presenting an inline card. */
function reviewCardLink(target) {
  const safe = reviewUrl(target);
  if (!safe) return null;
  const url = new URL(safe);
  return url.pathname.startsWith("/r/") && url.searchParams.get("card") === "1" ? safe : null;
}

/** Review links explicitly presented as cards, in message order, once each. */
function reviewCardLinksIn(text) {
  const out = [];
  for (const match of String(text ?? "").matchAll(/https:\/\/app\.black4\.ai\/r\/[A-Za-z0-9_-]+(?:\?[^\s<>()\[\]"'`]*)?/g)) {
    const url = reviewCardLink(match[0].replace(/[.,;:!?]+$/, ""));
    if (url && !out.includes(url) && out.length < 12) out.push(url);
  }
  return out;
}

/** Where the next and previous item are, in queue order, from `entry`. */
function reviewStep(order, entry, remembered = 0) {
  const at = order.findIndex((candidate) => candidate.assetId === entry?.assetId && (!entry?.itemKey || candidate.key === entry.itemKey)
    && (!entry?.businessId || candidate.businessId === entry.businessId));
  // A decided item leaves the queue: the item that followed it now sits in its place.
  const index = at >= 0 ? at : Math.min(remembered, order.length);
  return {
    index: at >= 0 ? at : index,
    found: at >= 0,
    next: at >= 0 ? order[at + 1] ?? null : order[index] ?? null,
    previous: at >= 0 ? order[at - 1] ?? null : order[index - 1] ?? null,
  };
}

/** New things worth an OS notification, against what was seen before.
 * When assignee metadata is present, skips items assigned to another teammate
 * and prioritizes reviews assigned to the current user ahead of unassigned ones. */
function reviewNews(queue, seen) {
  const waiting = reviewOrder(queue)
    .filter((entry) => !seen.waiting.has(entry.id) && reviewNotifyRelevant(entry))
    .sort((a, b) => Number(b.assignedToMe === true) - Number(a.assignedToMe === true));
  const blocked = (queue?.blocked ?? []).filter((entry) => !seen.blocked.has(entry.decisionId) && reviewNotifyRelevant(entry));
  return { waiting, blocked };
}

function reviewsPart(ctx, bridge, services = {}) {
  const React = ctx.react;
  const h = React.createElement;
  const ui = buzzUi(React);
  const store = reviewData(bridge.call, bridge.timing ?? {});
  // A decision saved here wakes the agent that posted the review (its own thread).
  const service = (name) => () => { try { return ctx[name]; } catch { return undefined; } };
  const waker = reviewWaker({ agents: services.agents ?? service("agents"), relay: services.relay ?? service("relay"), report: bridge.reportWake, ...(bridge.wakeTiming ?? {}) });
  const offDecided = store.onDecided((saved) => waker.decided(saved));
  /** A service Buzz may not have: undefined when it is missing. */
  const optional = (name) => { try { return ctx.reflect?.get?.(name) ?? undefined; } catch { return undefined; } };
  const pluginId = ctx.pluginOwner?.id ?? "ai.black4";
  const pageTarget = (params) => ({ version: 1, kind: "page", pluginId, pageId: REVIEWS_PAGE, ...(params && Object.keys(params).length ? { route: { version: 1, params } } : {}) });
  // Business names list_businesses gave, for a business with nothing waiting (the queue names only those with work).
  const businessNames = new Map();
  const screens = reviewScreens(React, store, { use: bridge.use, SignInPrompt: bridge.SignInPrompt, browser: bridge.browser, openThread: bridge.openThread, profile: bridge.profile,
    businessName: (id) => businessNames.get(id) });
  const { ReviewItem, InlineReviewCard, QueueList, QueueFilters, useStore, useConnection, NotConnected, decideTogether } = screens;
  const disposers = [];
  const own = (dispose) => { if (typeof dispose === "function") disposers.push(dispose); else if (dispose?.dispose) disposers.push(() => dispose.dispose()); };

  // ---- who is signed in, and Sign out, where Reviews shows ---------------------
  // Signing out lived only in Settings → Black 4 (Joey, 2026-11-28: "extremely hard to sign out of"):
  // every Reviews header names the account and carries Sign out. `wide`: the page, with room for the address.
  function accountActions(link, wide) {
    // Connected, or signed in but asked to approve again (idle): either way there is a sign-in to end.
    if (!bridge.signOut || (link.status !== "connected" && link.status !== "idle")) return [];
    const email = link.account?.email ?? "";
    return [
      wide && email ? h(React.Fragment, { key: "account" }, ui.Value(email)) : null,
      h(ui.Button, { key: "sign-out", size: "sm", variant: "outline", shape: "capsule", title: email ? `Sign out of Black 4 (${email})` : "Sign out of Black 4", onClick: () => bridge.signOut() }, "Sign out"),
    ].filter(Boolean);
  }

  // ---- what the page shows: shared with the sidebar and notifications ----------
  // `goals`: the goal chosen per business ("" for all of them), for the session.
  let view = { filter: null, entry: null, goals: {}, assignee: REVIEW_ASSIGNEE_ALL };
  const viewListeners = new Set();
  const setView = (patch) => { view = { ...view, ...patch }; for (const listener of [...viewListeners]) listener(); };
  /** What a person works through with this business filter (null: every
   * business): the Goal filter's choices, the goal in force and the order of
   * what it shows. Next, previous, bulk approve and the counts all use it. */
  // The server filters and counts (the queue is capped): one answer for the
  // business, one for the goal. Until the goal's answer arrives, what is loaded
  // is narrowed by each review's own goals; the counts are always the server's.
  const worked = (businessId, assignee = view.assignee) => {
    const base = businessId ? store.scopedQueue({ businessId }) : store.queue;
    const choices = reviewGoalChoices(base);
    const goal = reviewGoalNow(choices, view.goals[businessId ?? ""]);
    const exact = goal === REVIEW_ALL_GOALS ? base : store.scopedQueue({ businessId, goal });
    const queue = exact ?? base ?? (businessId ? store.queue : null);
    return { choices, goal, queue, exact: !!exact, order: reviewShown(queue, { businessId, goal, assignee }) };
  };
  /** Asks for the answers `worked` reads, while a surface shows them. */
  const useWorked = (businessId, connected, assignee = view.assignee) => {
    const work = worked(businessId, assignee);
    React.useEffect(() => {
      if (!connected) return;
      if (businessId && !store.scopedQueue({ businessId })) store.readScoped({ businessId }).catch(() => {});
      if (work.goal !== REVIEW_ALL_GOALS) store.readScoped({ businessId, goal: work.goal }).catch(() => {});
    }, [businessId ?? "", work.goal, connected]);
    return work;
  };
  const chooseGoal = (businessId, goal) => setView({ goals: { ...view.goals, [businessId ?? ""]: goal } });
  const useView = () => {
    const [, setTick] = React.useState(0);
    React.useEffect(() => { const listener = () => setTick((n) => n + 1); viewListeners.add(listener); return () => viewListeners.delete(listener); }, []);
    return view;
  };

  // ---- key commands: only while a Reviews surface is shown and focused ---------
  let commands = null; // the item on screen: { approve, undo }
  let surface = null; // { next, previous, changes } of the focused surface
  let surfaceFocused = false;
  const focusIn = () => { surfaceFocused = true; };
  const focusOut = (event) => { if (!event?.currentTarget?.contains?.(event.relatedTarget)) surfaceFocused = false; };
  const onCommand = (value) => { commands = value; return () => { if (commands === value) commands = null; }; };
  const typing = () => {
    const active = globalThis.document?.activeElement;
    return !!active && (/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) || active.isContentEditable);
  };

  /** Next, previous and the position for `entry`, in what the filters show. */
  function useStepping(entry, setEntry, businessId = null, assignee = view.assignee) {
    useStore();
    const { order } = worked(businessId, assignee);
    const remembered = React.useRef(0);
    const step = reviewStep(order, entry, remembered.current);
    if (step.found) remembered.current = step.index;
    const go = (target) => target ? () => setEntry({ businessId: target.businessId, assetId: target.assetId, itemKey: target.key }) : null;
    const upcoming = step.next ? { businessId: step.next.businessId, assetId: step.next.assetId, itemKey: step.next.key } : null;
    return { position: step.found ? step.index + 1 : 0, total: order.length, next: go(step.next), previous: go(step.previous), upcoming };
  }

  /** A queue read on demand, for surfaces opened before the badge's first read. */
  function useQueue() {
    useStore();
    const link = useConnection();
    const [error, setError] = React.useState(null);
    React.useEffect(() => {
      if (link.status !== "connected" || store.queue) return;
      store.readQueue().then(() => setError(null), (reason) => setError(reason));
    }, [link.status]);
    return { link, queue: link.status === "connected" ? store.queue : null, error, retry: () => store.readQueue().then(() => setError(null), setError) };
  }

  // ---- the dock page: the list beside the item, as Activity -------------------
  function ReviewsPage({ navigation: pageNavigation } = {}) {
    const { link, queue, error, retry } = useQueue();
    const current = useView();
    // Opened from a sidebar row or a notification: its business, or its item.
    const params = pageNavigation?.target?.route?.params;
    React.useEffect(() => {
      if (!params || typeof params !== "object") return;
      setView({ filter: params.business ?? null, entry: params.asset ? { businessId: params.business, assetId: params.asset, itemKey: params.item } : view.entry });
    }, [pageNavigation?.entryId]);
    const [picked, setPicked] = React.useState(() => new Set());
    // { ids, refused, preparing, verdict } for the last Approve N or Reject N: its countdown and what it couldn't do.
    const [bulk, setBulk] = React.useState(null);
    // Reject N asks why first: one reason, sent with each.
    const [bulkReject, setBulkReject] = React.useState(null); // null, or the reason typed so far
    const [feedbackOpen, setFeedbackOpen] = React.useState(false);
    const setEntry = (entry) => setView({ entry });
    // The first waiting item is open from the start: one less click per session.
    const work = useWorked(current.filter, link.status === "connected", current.assignee);
    const first = work.order[0];
    React.useEffect(() => {
      // Nothing open, or a customer chosen whose decisions aren't the one open.
      const elsewhere = view.filter && view.entry && view.entry.businessId && view.entry.businessId !== view.filter;
      if (first && (!view.entry || elsewhere)) setView({ entry: { businessId: first.businessId, assetId: first.assetId, itemKey: first.key } });
    }, [first?.id, current.filter]);
    const step = useStepping(current.entry, setEntry, current.filter, current.assignee);
    surface = { next: step.next, previous: step.previous };
    React.useEffect(() => () => { surface = null; surfaceFocused = false; }, []);
    const order = work.order;
    // A new goal: its first decision opens, and picks from the old one drop.
    const onGoal = (goal) => {
      chooseGoal(current.filter, goal);
      setPicked(new Set());
      const next = worked(current.filter, current.assignee).order[0];
      setView({ entry: next ? { businessId: next.businessId, assetId: next.assetId, itemKey: next.key } : null });
    };
    const onAssignee = (assignee) => {
      setPicked(new Set());
      setBulkReject(null);
      const next = worked(current.filter, assignee).order[0];
      setView({ assignee, entry: next ? { businessId: next.businessId, assetId: next.assetId, itemKey: next.key } : null });
    };
    const onFilter = (filter) => { setPicked(new Set()); setBulkReject(null); setView({ filter, entry: null }); };
    // Picks that left the queue (decided) drop out of the selection.
    const live = new Set([...picked].filter((id) => order.some((entry) => entry.id === id)));
    const pick = (id, value) => setPicked((now) => { const next = new Set(now); if (value) next.add(id); else next.delete(id); return next; });
    const pending = (bulk?.ids ?? []).map((id) => store.receipt(id)).filter((receipt) => receipt?.state === "pending");
    const [, tick] = React.useState(0);
    React.useEffect(() => {
      if (!pending.length) return undefined;
      const timer = setInterval(() => tick((n) => n + 1), 250);
      return () => clearInterval(timer);
    }, [pending.length > 0]);
    const decideAll = async (verdict, feedback = "") => {
      const ids = new Set(live);
      setBulk({ ids: [], refused: [], preparing: verdict, verdict });
      const { proposed, refused } = await decideTogether(ids, order, verdict, feedback);
      setPicked(new Set());
      setBulkReject(null);
      setBulk({ ids: proposed, refused, preparing: false, verdict });
    };
    const undoAll = () => { for (const receipt of pending) store.undo(receipt.id); };
    const words = bulk?.verdict === "rejected" ? { doing: "Rejecting", done: "rejected" } : { doing: "Approving", done: "approved" };
    const notes = new Map((bulk?.refused ?? []).map((id) => [id, `Can't be ${words.done} here: open it to see why`]));
    // Picked items take the one decision bar at the bottom, in place of the
    // open item's own: one Approve on screen, never two.
    let bulkBar = null;
    if (pending.length) {
      bulkBar = h(ui.DecisionBar, { status: ui.Status(`${words.doing} ${pending.length} in ${Math.max(1, Math.ceil((Math.min(...pending.map((receipt) => receipt.deadline)) - Date.now()) / 1000))} s`) },
        h(ui.Button, { key: "undo", variant: "outline", autoFocus: true, onClick: undoAll }, "Undo"));
    } else if (bulk?.refused?.length && !live.size) {
      bulkBar = h(ui.DecisionBar, { status: ui.Line(`${bulk.refused.length} couldn't be ${words.done} here.`) },
        h(ui.Button, { key: "dismiss", variant: "ghost", onClick: () => setBulk(null) }, "Dismiss"));
    } else if (live.size && bulkReject !== null) {
      const send = () => { if (bulkReject.trim()) void decideAll("rejected", bulkReject); };
      bulkBar = h(ui.DecisionBar, { stacked: true },
        h(ui.TextField, { key: "why", label: live.size === 1 ? "Why reject it?" : `Why reject these ${live.size}?`, value: bulkReject, onChange: setBulkReject, rows: 3, maxLength: 8000, autoFocus: true,
          onKeyDown: (event) => { if (event.key === "Escape") { event.stopPropagation(); setBulkReject(null); } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) send(); } }),
        h(ui.Actions, { key: "actions" },
          h(ui.Button, { key: "send", variant: "destructive", disabled: !bulkReject.trim(), loading: bulk?.preparing === "rejected", onClick: send }, `Reject ${live.size}`),
          h(ui.Button, { key: "cancel", variant: "outline", onClick: () => setBulkReject(null) }, "Cancel")));
    } else if (live.size) {
      bulkBar = h(ui.DecisionBar, { status: ui.Strong(`${live.size} selected`) },
        h(ui.Button, { key: "approve", variant: "prominent", shape: "capsule", loading: bulk?.preparing === "approved", onClick: () => void decideAll("approved") }, `Approve ${live.size}`),
        h(ui.Button, { key: "reject", variant: "outline", shape: "capsule", onClick: () => setBulkReject("") }, `Reject ${live.size}`),
        h(ui.Button, { key: "clear", variant: "ghost", shape: "capsule", onClick: () => { setPicked(new Set()); setBulkReject(null); } }, "Clear"));
    }
    let list;
    if (link.status !== "connected") list = h(NotConnected, { link });
    else if (error && !queue) list = h(ui.Failure, { message: plain(error.message, 300), retry, retryLabel: "Try again" });
    else if (!queue) list = h(ui.Skeleton, { layout: "list" });
    else list = h(QueueList, { queue: work.queue ?? queue, selectedId: current.entry ? order[reviewStep(order, current.entry).index]?.id : null, onOpen: setEntry,
      picked: live, onPick: pick, notes, filter: current.filter, onFilter, goal: work.goal, goals: work.choices, onGoal, assignee: current.assignee, onAssignee, filters: false });
    // The Assignee, Customer, and Goal menus stay above the list while it scrolls.
    const listHeader = link.status === "connected" && queue
      ? h(QueueFilters, { queue: work.queue ?? queue, filter: current.filter, onFilter, goal: work.goal, goals: work.choices, onGoal, assignee: current.assignee, onAssignee }) : null;
    const empty = h(ui.EmptyState, { glyph: "decisions", title: order.length ? "Choose a decision" : "Nothing to decide", frame: "none" });
    const detail = current.entry
      ? h(ReviewItem, { key: "item", entry: current.entry, step, onCommand, bar: bulkBar })
      : link.status === "connected" && queue ? (bulkBar ? h(ui.Subview, { header: null, footer: bulkBar }, h(ui.PanelBody, null, empty)) : empty) : null;
    const feedbackAvailable = Boolean(bridge.feedback?.available?.() && link.status === "connected");
    const waitingCount = current.assignee === REVIEW_ASSIGNEE_ALL && work.exact ? (work.queue?.total ?? order.length) : order.length;
    const headerBadge = link.status === "connected" && queue
      ? (waitingCount > 0
        ? h(ui.Chip, { label: `${waitingCount} waiting`, tone: "blue" })
        : h(ui.Badge, { tone: "success" }, "All caught up"))
      : null;
    const listFooter = link.status === "connected" && order.length
      ? ui.Caption("J / K step · A approve · C changes")
      : null;
    return h(ui.Page, { label: "Reviews", fill: true, aurora: true, header: h(ui.PanelHeader, { title: "Reviews", glyph: "decisions", transparent: true, meta: headerBadge, actions: [
      ...(feedbackAvailable ? [h(ui.Button, { key: "feedback", size: "sm", variant: "subtle", shape: "capsule", onClick: () => setFeedbackOpen(true) }, "Send to Black 4")] : []),
      ...accountActions(link, true),
      h(ui.IconButton, { key: "refresh", label: "Refresh", glyph: "refresh", large: true, onClick: () => bridge.queue.refresh() }),
    ] }),
      onFocus: focusIn, onBlur: focusOut },
      h(ui.Split, { key: "split", label: "Decisions waiting", list, listHeader, listFooter, detail }),
      feedbackOpen && bridge.feedback?.Dialog ? h(bridge.feedback.Dialog, { key: "feedback-dialog", close: () => setFeedbackOpen(false) }) : null);
  }

  // ---- the side panel: one item, stepping through the queue -------------------
  function ReviewPanel({ target }) {
    const locator = reviewLocator(target);
    const [entry, setEntry] = React.useState(locator?.kind === "review" ? locator : null);
    // The queue opens where Reviews is (the open community's business), unless the link names one.
    const [filter, setFilter] = React.useState(locator?.kind === "queue" && locator.businessId ? locator.businessId : view.filter);
    const [assignee, setAssignee] = React.useState(view.assignee);
    React.useEffect(() => {
      const next = reviewLocator(target);
      setEntry(next?.kind === "review" ? next : null);
      if (next?.kind === "queue") setFilter(next.businessId ?? view.filter);
    }, [target]);
    const current = useView();
    // Opening another community moves the panel's queue with it.
    // Only a community the panel saw change: on mount, the link's business or the page's choice stands.
    const seenHost = React.useRef(current.community?.host);
    React.useEffect(() => {
      if (!current.community || current.community.host === seenHost.current) return;
      seenHost.current = current.community.host;
      setFilter(current.community.filter);
    }, [current.community?.host]);
    const step = useStepping(entry, setEntry, filter, assignee);
    const { link, queue, error, retry } = useQueue();
    const work = useWorked(filter, link.status === "connected", assignee);
    let body;
    if (entry) body = h(ReviewItem, { entry, step, onBack: () => setEntry(null), onCommand, accountActions: accountActions(link, false) });
    else {
      let list;
      if (link.status !== "connected") list = h(NotConnected, { link });
      else if (error && !queue) list = h(ui.Failure, { message: plain(error.message, 300), retry, retryLabel: "Try again" });
      else if (!queue) list = h(ui.Skeleton, { layout: "list" });
      else list = h(QueueList, { queue: work.queue ?? queue, onOpen: setEntry, filter, onFilter: setFilter, goal: work.goal, goals: work.choices, onGoal: (goal) => chooseGoal(filter, goal), assignee, onAssignee: setAssignee });
      // The whole queue's total, else the server's total for what is shown.
      const waiting = assignee === REVIEW_ASSIGNEE_ALL && work.exact ? work.queue?.total : work.order.length;
      body = h(ui.Subview, { header: h(ui.PanelHeader, { title: "Reviews",
        meta: waiting ? h(ui.Chip, { label: `${waiting} waiting`, tone: "blue" }) : null,
        actions: [...accountActions(link, false), h(ui.IconButton, { key: "refresh", label: "Refresh", glyph: "refresh", large: true, onClick: () => bridge.queue.refresh() })] }) }, h(ui.PanelBody, null, list));
    }
    surface = { next: step.next, previous: step.previous };
    React.useEffect(() => () => { surface = null; surfaceFocused = false; }, []);
    return h(ui.Surface, { label: "Black 4 Reviews", onFocus: focusIn, onBlur: focusOut }, body);
  }

  // ---- the dock badge ---------------------------------------------------------
  function ReviewsBadge() {
    const current = useConnection();
    if (current.status === "idle") return ui.Dot({ label: "Approve your Black 4 sign-in in your browser" });
    if (current.status === "signed-out") return ui.Dot({ label: current.detail ? `Sign in to Black 4. ${current.detail}` : "Sign in to Black 4" });
    if (current.status !== "connected" || !current.waiting) return null;
    return ui.CountBadge({ count: current.waiting, label: `${current.waiting} decisions waiting for the connected Black 4 account` });
  }

  ctx.pages.register({ id: REVIEWS_PAGE, title: "Reviews", primary: true, placement: "dock", layout: "workspace", route: REVIEWS_ROUTE, badge: ReviewsBadge, component: ReviewsPage });
  ctx.panels.register({
    id: "reviews", title: "Black 4 Reviews", order: 0,
    matches: (target) => Boolean(reviewUrl(target)),
    component: ReviewPanel,
    channelPlacement: "side",
    channelLauncher: function ReviewsLauncher({ available, toggle, pressed }) {
      if (!available()) return null;
      return ui.IconButton({ label: "Open your Black 4 review queue", glyph: "decisions", "aria-expanded": pressed, "data-channel-panel-toggle": "",
        onClick: (event) => { event?.currentTarget?.focus?.(); toggle(REVIEWS_HOME); } });
    },
  });

  // ---- in the conversation ----------------------------------------------------
  // The host owns the anchor and its click; the chip draws no control of its own.
  ctx.conversation.registerLink?.({
    id: "review-link", title: "Black 4 review", order: 0,
    matches: (url) => Boolean(reviewUrl(url)),
    component: function ReviewLink() { return h(ui.LinkChip, { label: "Black 4 review" }); },
  });
  // Review links already have a chip. Claim their preview slot ahead of the
  // generic web renderer. Buzz excludes checking previews from its fold count.
  ctx.conversation.registerLinkPreview?.({
    id: "review-reference", title: "Black 4 review", order: 0,
    matches: (url) => Boolean(reviewUrl(url)),
    status: () => "checking",
    subscribe: () => () => {},
    settings: "connection",
    component: () => null,
  });
  /** Opens the full Reviews dock page focused on this review, falling back to
   * Buzz's side panel when navigation isn't available or declines the open. */
  const openFullView = (url, fallback, review = null, item = null) => {
    const locator = reviewLocator(url);
    const param = (value) => (typeof value === "string" && value.length > 0 && value.length <= 200 ? value : undefined);
    const business = param(review?.businessId ?? locator?.businessId);
    const asset = param(review?.assetId ?? locator?.assetId);
    const itemKey = param(item?.key ?? locator?.itemKey);
    const nav = optional("navigation");
    if (typeof nav?.open === "function" && asset) {
      const params = {
        ...(business ? { business } : {}),
        asset,
        ...(itemKey ? { item: itemKey } : {}),
      };
      setView({ filter: business ?? null, entry: { businessId: business, assetId: asset, itemKey } });
      try {
        Promise.resolve(nav.open(pageTarget(params))).then(
          (result) => {
            if (result && typeof result === "object" && result.status && result.status !== "opened") fallback?.();
          },
          () => { fallback?.(); },
        );
      } catch {
        fallback?.();
      }
      return;
    }
    fallback?.();
  };
  function ReviewPreview({ url, open }) {
    const link = useConnection();
    if (link.status !== "connected") return h(ui.MessageCard, { label: "Black 4 review" }, h(NotConnected, { link, compact: true }));
    return h(InlineReviewCard, {
      url,
      defaultCollapsed: false,
      open: () => open?.(url),
      openFullView: (review, item) => openFullView(url, () => open?.(url), review, item),
    });
  }
  /** Buzz-native decision cards for links presented as cards: 1–2 pending
   * cards start expanded, 3+ (and already-decided cards) start collapsed with
   * inline Expand/Collapse and Full view → Reviews dock page. */
  function ReviewMessageCard({ message, open }) {
    const link = useConnection();
    const urls = reviewCardLinksIn(message?.content);
    // Where each review was posted, so deciding it wakes the agent that posted it.
    React.useEffect(() => {
      for (const url of urls) waker.note(reviewLocator(url)?.assetId, message);
    }, [message?.id, message?.content, message?.authorId, message?.channelId, message?.threadRootId]);
    if (!urls.length) return null;
    const label = urls.length === 1 ? "Black 4 decision" : `${urls.length} Black 4 decisions`;
    if (link.status !== "connected") return h(ui.MessageCard, { label }, h(NotConnected, { link, compact: true }));
    const defaultCollapsed = urls.length >= INLINE_REVIEW_COLLAPSE_THRESHOLD;
    return h(ui.Stack, { gap: 2 }, ...urls.map((url) => h(InlineReviewCard, {
      key: url,
      url,
      defaultCollapsed,
      open: () => open?.(url),
      openFullView: (review, item) => openFullView(url, () => open?.(url), review, item),
    })));
  }
  if (typeof ctx.conversation.registerAccessory === "function") {
    ctx.conversation.registerAccessory({ id: "review-decisions", title: "Black 4 decisions", order: -10, placement: "message", component: ReviewMessageCard });
  } else {
    // An older Buzz: one compact card per link.
    ctx.conversation.registerLinkPreview?.({
      id: "review-preview", title: "Black 4 decision", order: -10,
      matches: (url) => Boolean(reviewCardLink(url)),
      component: ReviewPreview,
    });
  }

  // ---- the Team sidebar: Decisions, one row per business --------------------------
  let sidebarRows = [];
  let sidebarRevision = -1;
  const rowsNow = () => {
    if (sidebarRevision !== store.revision) {
      sidebarRevision = store.revision;
      // The server's counts for every business, not what the capped list holds.
      const next = reviewBusinessCounts(store.queue).map((business) => ({ id: business.businessId, label: business.businessName, count: business.count }));
      if (JSON.stringify(next) !== JSON.stringify(sidebarRows)) sidebarRows = next;
    }
    return sidebarRows;
  };
  try {
    optional("sidebarSections")?.register?.({
      version: 1, id: "decisions", title: "Decisions", icon: h(ui.Glyph, { name: "decisions" }),
      rows: { snapshot: rowsNow, subscribe: (listener) => store.subscribe(listener) },
      select: (row) => pageTarget({ business: row.id }),
    });
  } catch (error) { bridge.report?.(error); }

  // ---- key commands: J/K or arrows to move, A approve, C ask for changes ----------
  const navigationService = optional("navigation");
  const onReviewsPage = () => {
    try { const target = navigationService?.snapshot?.()?.entry?.target; return target?.kind === "page" && target.pluginId === pluginId && target.pageId === REVIEWS_PAGE; } catch { return false; }
  };
  const live = () => (surfaceFocused || onReviewsPage()) && !typing();
  const keys = optional("shortcuts");
  const shortcut = (id, title, binding, run, ready = () => true) => {
    try { keys?.register?.({ id: `reviews.${id}`, title, binding, run, when: () => live() && ready() }); } catch (error) { bridge.report?.(error); }
  };
  shortcut("next", "Next decision", [{ key: "j" }, { key: "ArrowDown" }], () => surface?.next?.(), () => !!surface?.next);
  shortcut("previous", "Previous decision", [{ key: "k" }, { key: "ArrowUp" }], () => surface?.previous?.(), () => !!surface?.previous);
  shortcut("approve", "Approve this decision", { key: "a" }, () => commands?.approve?.(), () => !!commands?.approve);
  shortcut("changes", "Ask for changes", { key: "c" }, () => commands?.changes?.(), () => !!commands?.changes);
  shortcut("reject", "Reject", { key: "r" }, () => commands?.reject?.(), () => !!commands?.reject);
  shortcut("undo", "Undo the decision", { key: "z", mod: true }, () => commands?.undo?.(), () => !!commands?.undo);

  // ---- the queue the badge already polls: notifications --------------------------
  const seen = { started: false, waiting: new Set(), blocked: new Set() };
  const notify = (queue) => {
    const news = reviewNews(queue, seen);
    for (const entry of reviewOrder(queue)) seen.waiting.add(entry.id);
    for (const entry of queue?.blocked ?? []) seen.blocked.add(entry.decisionId);
    if (!seen.started) { seen.started = true; return; } // the first read is what was already there
    const post = (category, input) => { try { Promise.resolve(category?.submit?.(input)).catch(() => {}); } catch {} };
    if (news.waiting.length) {
      const first = news.waiting[0];
      post(waitingNotes, { sourceKey: `waiting:${news.waiting.map((entry) => entry.id).join(",")}`.slice(0, 1024),
        title: news.waiting.length === 1 ? "A decision is waiting" : `${news.waiting.length} decisions are waiting`,
        body: news.waiting.length === 1 ? `${first.businessName}: ${first.question || first.title}` : [...new Set(news.waiting.map((entry) => entry.businessName))].join(", "),
        target: pageTarget(news.waiting.length === 1 ? { business: first.businessId, asset: first.assetId, item: first.key } : {}) });
    }
    for (const entry of news.blocked.slice(0, 3)) {
      post(blockedNotes, { sourceKey: `blocked:${entry.decisionId}`, title: "Approved work is blocked",
        body: `${entry.businessName}: ${entry.title}${entry.note ? `. ${plain(entry.note, 160)}` : ""}`,
        target: pageTarget({ business: entry.businessId, asset: entry.assetId, item: entry.key }) });
    }
  };
  // Two switches in Settings → Notifications, driven by the badge's own poll.
  let waitingNotes = null;
  let blockedNotes = null;
  try {
    const notifications = optional("notifications");
    waitingNotes = notifications?.register?.({ id: "decisions", label: "Black 4 decisions waiting" }) ?? null;
    blockedNotes = notifications?.register?.({ id: "decisions-blocked", label: "Black 4 approved work blocked" }) ?? null;
  } catch (error) { bridge.report?.(error); }
  own(bridge.queue.subscribe((queue) => { store.noteQueue(queue); notify(queue); }));
  // ---- the open community: its one business is what Reviews shows first ------
  // The plugin adapts to the community it is used in (Joey, 2026-11-27): in a
  // community recorded for exactly one business, Reviews opens on that
  // business; the Customer menu still shows the rest. Elsewhere (Black 4's own
  // community, or one several businesses share) nothing is narrowed. Opening
  // another community follows it; within one, the person's choice stays.
  let lastStatus = null;
  let placed = { host: null, filter: null };
  let placing = 0;
  const placeCommunity = async () => {
    const host = bridge.community?.host?.() ?? "";
    if (lastStatus !== "connected" || host === placed.host) return;
    const ticket = ++placing;
    // What the person or a link chose while the answer was on its way wins over it.
    const before = { filter: view.filter, entry: view.entry };
    let business = null;
    if (host) {
      let answer;
      try { answer = await bridge.call("list_businesses", {}); } catch { return; }
      if (answer?.isError) return; // tried again on the next change, as a thrown error is
      for (const row of readAnswer(answer)?.data?.businesses ?? readAnswer(answer)?.businesses ?? []) {
        if (typeof row?.businessId === "string" && typeof row.name === "string") businessNames.set(row.businessId, row.name);
      }
      business = reviewCommunityBusiness(answer, host);
    }
    if (ticket !== placing || lastStatus !== "connected") return;
    placed = { host, filter: business?.id ?? null };
    if (view.filter !== before.filter || view.entry !== before.entry) return;
    setView({ community: { host, filter: placed.filter }, ...(view.filter !== placed.filter ? { filter: placed.filter, entry: null } : {}) });
  };
  own(bridge.community?.subscribe?.(() => { void placeCommunity(); }));

  // Signed out, reconnecting or another account: nothing of the last one stays.
  own(bridge.status?.subscribe?.((status) => {
    if (status !== "connected" && lastStatus === "connected") {
      store.reset();
      seen.started = false; seen.waiting.clear(); seen.blocked.clear();
      setView({ entry: null, filter: null, community: null, assignee: REVIEW_ASSIGNEE_ALL });
      placed = { host: null, filter: null };
      businessNames.clear();
    }
    lastStatus = status;
    if (status === "connected") void placeCommunity();
  }));

  return {
    store,
    waker,
    dispose() {
      for (const dispose of disposers.splice(0)) { try { dispose(); } catch {} }
      offDecided();
      waker.dispose();
      store.dispose();
      viewListeners.clear();
    },
    // For tests and the Settings card: what is on screen and the commands.
    get commands() { return commands; },
    get surface() { return surface; },
    get live() { return live(); },
    setView,
  };
}

/** Starts Reviews in its own child scope. Whatever it throws goes to
 * `bridge.report`, never up to the plugin. */
function reviewsSlot(ctx, bridge) {
  let scope = null;
  let part = null;
  const start = (child) => {
    // The plugin's own agents and relay (the child scope injects neither), as member mentions use them.
    const services = { agents: () => { try { return ctx.agents; } catch { return undefined; } }, relay: () => { try { return ctx.relay; } catch { return undefined; } } };
    try { part = reviewsPart(child, bridge, services); } catch (error) { bridge.report?.(error); }
  };
  try {
    if (typeof ctx.plugin === "function") {
      scope = ctx.plugin({
        name: "black4-reviews",
        inject: REVIEWS_INJECT,
        apply: (child) => {
          start(child);
          child.effect?.(() => () => { try { part?.dispose(); } catch {} part = null; });
        },
      });
    } else start(ctx); // an older host, and the tests
  } catch (error) {
    bridge.report?.(error);
  }
  return {
    get part() { return part; },
    dispose() {
      try { part?.dispose(); } catch {}
      part = null;
      const current = scope;
      scope = null;
      try { Promise.resolve(current?.dispose?.()).catch(() => {}); } catch {}
    },
  };
}
