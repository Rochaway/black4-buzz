// Waiting on you: Activity's unread (DMs, mentions, replies in followed threads) from every community Buzz has open
// here, in one list. A fake Buzz with two connected communities, one that lost its connection, one never opened and
// one whose Buzz shares no inbox with plugins. Fictional names only.
import assert from "node:assert/strict";
import test from "node:test";
import { fleetCollector, fleetCommunityWaiting, fleetInboxKind, fleetWaitingTarget, fleetWaiting, buildFleet, fleetView, fleetScreens, fleetPart,
  fleetKindLabel, fleetPreviewText, fleetWaitingNote, fleetWaitingCount, fleetWaitingRailCount, fleetSenderTeamLabel, fleetTeam, FLEET_FAST_MS } from "../plugins/staff/plugin.js";

const key = (c) => c.repeat(64);
const VIEWER = key("1"), OTHER = key("2"), SCOUT = key("a"), PAT = key("d"), MESSAGE = (c) => c.repeat(64);
const A = "wss://alpha.communities.example.org", B = "wss://bravo.communities.example.org", C = "wss://charlie.communities.example.org",
  D = "wss://delta.communities.example.org", E = "wss://echo.communities.example.org";
const START = Date.parse("2026-12-05T09:00:00Z");
const seconds = (minutesAgo) => Math.floor((START - minutesAgo * 60000) / 1000);
const tick = () => new Promise((resolve) => setImmediate(resolve));
const settle = async (n = 12) => { for (let i = 0; i < n; i += 1) await tick(); };

function clock() {
  let at = START;
  const timers = new Map();
  let serial = 0;
  return {
    now: () => at,
    setTimer: (fn, ms) => { const id = ++serial; timers.set(id, { fn, due: at + ms }); return id; },
    clearTimer: (id) => timers.delete(id),
    setRepeat: (fn, ms) => { const id = ++serial; timers.set(id, { fn, due: at + ms, every: ms }); return id; },
    clearRepeat: (id) => timers.delete(id),
    async advance(ms) {
      const until = at + ms;
      for (;;) {
        const next = [...timers.entries()].filter(([, t]) => t.due <= until).sort((x, y) => x[1].due - y[1].due)[0];
        if (!next) break;
        const [id, timer] = next;
        at = Math.max(at, timer.due);
        if (timer.every) timer.due = at + timer.every; else timers.delete(id);
        timer.fn();
        await settle();
      }
      at = until;
      await settle();
    },
  };
}

/** A retained Buzz session: profiles, channels (with their kind), an Activity inbox and the sidebar's mutes. */
function session({ agents = [], humans = [], channels = [], items = [], muted = [], mutesCached = false, inbox = true } = {}) {
  const profiles = new Map();
  for (const [pubkey, name, ownerPubkey] of agents) profiles.set(pubkey, { name, isAgent: true, ownerPubkey, picture: `data:image/png;base64,${name}` });
  for (const [pubkey, name] of humans) profiles.set(pubkey, { name });
  const inboxListeners = new Set();
  const self = {
    items, inboxListeners,
    profiles: { snapshot: () => profiles, owner: (pubkey) => profiles.get(pubkey)?.ownerPubkey, subscribe: () => () => {} },
    channels: { list: () => ({ status: "ready", channels }), subscribeList: () => () => {}, ensureList: () => {} },
    typing: { snapshot: () => [], subscribe: () => () => {} },
    statuses: { snapshot: () => new Map(), subscribe: () => () => {} },
    presence: { status: () => "unknown", subscribe: () => () => {} },
    agentActivity: { snapshot: () => ({ status: "listening", turns: [], local: [], typing: [] }), subscribe: () => () => {}, activate: () => () => {} },
    sidebarPreferences: { snapshot: () => ({ status: "ready", ...(mutesCached ? { cached: true } : {}), data: { muted } }), subscribe: () => () => {} },
  };
  if (inbox) self.unread = {
    inbox: () => ({ items: self.items }),
    subscribeInbox: (fn) => { inboxListeners.add(fn); return () => inboxListeners.delete(fn); },
  };
  return self;
}

/** One Activity row, as Buzz's InboxItem spells it (createdAt in seconds). */
const row = (id, { channelId, messageId = MESSAGE("f"), rootId, threadOnly, authorId, preview, at, unreadCount = 1, manual = false, mentioned = false, thread = false, target, mention }) => ({
  id, channelId, messageId, latestMessageId: messageId, messageIds: [messageId], ...(rootId ? { rootId } : {}), ...(threadOnly ? { threadOnly: true } : {}),
  authorId, preview, previewMentions: [], createdAt: at, mentioned, thread, unreadCount, manual, messages: [], readThrough: [],
  target: target ?? (rootId ? { kind: "thread", channelId, rootId } : { kind: "message", channelId, messageId }), ...(mention ? { mention } : {}),
});

function fixture() {
  const alpha = session({
    agents: [[SCOUT, "Scout", VIEWER]], humans: [[VIEWER, "Joey"], [PAT, "Pat"]],
    channels: [{ id: "ch-a1", name: "general", channelType: "stream", members: [SCOUT, PAT] }, { id: "ch-a2", name: "ops", channelType: "stream", members: [SCOUT] }, { id: "ch-a3", name: "noise", channelType: "stream", members: [PAT] }],
    muted: ["ch-a3"],
    items: [
      row("a-mention", { channelId: "ch-a1", messageId: MESSAGE("3"), authorId: PAT, preview: "@Joey can you approve the Northwind launch copy before 3?", at: seconds(10), mentioned: true }),
      row("a-thread", { channelId: "ch-a2", messageId: MESSAGE("4"), rootId: MESSAGE("5"), authorId: SCOUT, preview: "Done: the weekly report is in the thread.", at: seconds(2), unreadCount: 3, thread: true }),
      row("a-read", { channelId: "ch-a1", messageId: MESSAGE("6"), authorId: PAT, preview: "Already read this", at: seconds(1), unreadCount: 0 }),
      row("a-muted-quiet", { channelId: "ch-a3", messageId: MESSAGE("7"), rootId: MESSAGE("8"), authorId: PAT, preview: "Chatter in a muted channel", at: seconds(0.5), thread: true }),
      row("a-muted-mention", { channelId: "ch-a3", messageId: MESSAGE("9"), authorId: PAT, preview: "Chatter you'd miss", at: seconds(0.2), thread: true,
        mention: row("a-muted-mention:m", { channelId: "ch-a3", messageId: MESSAGE("9"), authorId: PAT, preview: "@Joey one thing here does need you", at: seconds(0.2), mentioned: true }) }),
    ],
  });
  const bravo = session({
    humans: [[VIEWER, "Joey"], [PAT, "Pat"]],
    channels: [{ id: "dm-1", name: "", channelType: "dm", members: [VIEWER, PAT], participants: [VIEWER, PAT] }, { id: "ch-b1", name: "orders", channelType: "stream", members: [PAT] }],
    items: [
      row("b-dm", { channelId: "dm-1", messageId: MESSAGE("a"), rootId: MESSAGE("b"), authorId: PAT, preview: "Are we still on for the Fabrikam call?", at: seconds(0.5), target: { kind: "channel", channelId: "dm-1" } }),
      row("b-manual", { channelId: "ch-b1", messageId: MESSAGE("c"), authorId: PAT, preview: "Order 1042 needs a second look", at: seconds(60), unreadCount: 0, manual: true }),
    ],
  });
  const echo = session({ humans: [[VIEWER, "Joey"]], inbox: false });
  const retained = {
    [A]: { status: "ready", session: alpha, viewer: VIEWER, origin: A },
    [B]: { status: "ready", session: bravo, viewer: VIEWER, origin: B },
    [C]: { status: "error", error: "connection lost", session: session(), viewer: VIEWER, origin: C },
    [E]: { status: "ready", session: echo, viewer: VIEWER, origin: E },
  };
  const readerListeners = new Set();
  const reader = {
    snapshot: () => ({ status: "ready", viewer: VIEWER, selected: A, memberships: [
      { id: A, name: "Alpha Supply" }, { id: B, name: "Bravo Goods" }, { id: C, name: "Charlie Farms" }, { id: D, name: "Delta Works" }, { id: E, name: "Echo Studio" }] }),
    subscribe: (fn) => { readerListeners.add(fn); return () => readerListeners.delete(fn); },
    retained: ({ viewer, communityOrigin }) => (viewer === VIEWER ? retained[communityOrigin] : undefined),
  };
  const opened = [];
  const navigation = { open: async (target) => { opened.push(target); return { status: "opened" }; } };
  const agents = { snapshot: () => ({ status: "ready", agents: [], running: [], interrupted: [], teams: [] }), joinable: () => [], subscribe: () => () => {} };
  const ctx = { reflect: { get: (name) => (name === "communityReader" ? reader : name === "navigation" ? navigation : undefined) }, agents };
  return { ctx, alpha, bravo, opened, readerListeners };
}

const short = (id) => id?.split("//")[1]?.split(".")[0];
const collector = (f, time) => fleetCollector(f.ctx, { viewerKey: () => VIEWER, ...time });

test("waiting merges Activity's unread from every connected community, newest first; read rows and muted chatter are left out", () => {
  const f = fixture();
  const fleet = collector(f, clock());
  const off = fleet.subscribe(() => {});
  const { items, notCounted } = fleet.snapshot().waiting;
  assert.deepEqual(items.map((i) => [short(i.communityId), i.itemId, i.kind, i.unreadCount]), [
    ["alpha", "a-muted-mention:m", "mention", 1],
    ["bravo", "b-dm", "dm", 1],
    ["alpha", "a-thread", "thread", 3],
    ["alpha", "a-mention", "mention", 1],
    ["bravo", "b-manual", "other", 0],
  ], "newest first across communities; a read row is not waiting; a muted channel shows only what mentions you");
  const thread = items.find((i) => i.itemId === "a-thread");
  assert.deepEqual(thread.open, { channelId: "ch-a2", threadId: MESSAGE("5") }, "a thread reply opens its thread by root");
  assert.deepEqual(thread.sender, { name: "Scout", picture: "data:image/png;base64,Scout", agent: true });
  assert.equal(thread.communityName, "Alpha Supply");
  assert.equal(thread.channelName, "ops");
  assert.equal(thread.createdAt, START - 2 * 60000, "Buzz's seconds become milliseconds");
  const dm = items.find((i) => i.itemId === "b-dm");
  assert.deepEqual(dm.open, { channelId: "dm-1" }, "a DM opens whole, as Activity opens it, even with a thread root");
  assert.equal(dm.sender.agent, false);
  const mention = items.find((i) => i.itemId === "a-mention");
  assert.deepEqual(mention.open, { channelId: "ch-a1", threadId: MESSAGE("3") }, "a mention opens at its message");
  assert.deepEqual(notCounted, [
    { id: C, name: "Charlie Farms", reason: "not-connected" },
    { id: D, name: "Delta Works", reason: "not-open" },
    { id: E, name: "Echo Studio", reason: "unreadable" },
  ], "a community Buzz couldn't read is named, never counted as zero");
  off(); fleet.dispose();
});

test("a community's inbox is read defensively: no unread capability, a throwing inbox or cached mutes never count as zero or crash", () => {
  const none = fleetCommunityWaiting(A, "Alpha", session({ inbox: false }));
  assert.deepEqual(none, { readable: false, items: [] });
  const broken = session();
  broken.unread = { inbox: () => { throw new Error("boom"); }, subscribeInbox: () => () => {} };
  assert.deepEqual(fleetCommunityWaiting(A, "Alpha", broken), { readable: false, items: [] });
  // Cached sidebar preferences are not confirmed mutes: Buzz ignores them, and so does this.
  const cached = session({ muted: ["ch-x"], mutesCached: true, humans: [[PAT, "Pat"]], channels: [{ id: "ch-x", name: "x", channelType: "stream" }],
    items: [row("x", { channelId: "ch-x", rootId: MESSAGE("1"), authorId: PAT, preview: "p", at: seconds(1), thread: true })] });
  assert.equal(fleetCommunityWaiting(A, "Alpha", cached).items.length, 1);
  const confirmed = session({ muted: ["ch-x"], humans: [[PAT, "Pat"]], channels: [{ id: "ch-x", name: "x", channelType: "stream" }],
    items: [row("x", { channelId: "ch-x", rootId: MESSAGE("1"), authorId: PAT, preview: "p", at: seconds(1), thread: true })] });
  assert.equal(fleetCommunityWaiting(A, "Alpha", confirmed).items.length, 0, "a confirmed mute hides the row, as Activity does");
  assert.equal(fleetCommunityWaiting(A, "Alpha", session()).readable, true, "an empty inbox is read, and empty");
});

test("kind follows Activity's filters: a DM first, then a mention of you, then a reply in a thread you follow, else marked unread", () => {
  const dm = { channelType: "dm" }, stream = { channelType: "stream" };
  assert.equal(fleetInboxKind({ mentioned: true, thread: true }, dm), "dm");
  assert.equal(fleetInboxKind({ mentioned: true, thread: true }, stream), "mention");
  assert.equal(fleetInboxKind({ mentioned: false, thread: true }, stream), "thread");
  assert.equal(fleetInboxKind({ mentioned: false, thread: false, manual: true }, stream), "other");
  assert.equal(fleetInboxKind({ mentioned: true }, undefined), "mention", "no channel summary yet is not a DM");
  assert.deepEqual(["dm", "mention", "thread", "other"].map(fleetKindLabel), ["DM", "Mention", "Thread reply", "Marked unread"]);
  // Where each opens, as InboxPage's tabTarget decides.
  const base = { channelId: "c", messageId: "m", rootId: "r" };
  assert.deepEqual(fleetWaitingTarget({ ...base, target: { kind: "thread" } }, stream), { channelId: "c", threadId: "r" });
  assert.deepEqual(fleetWaitingTarget({ ...base, target: { kind: "message" }, rootId: undefined }, stream), { channelId: "c", threadId: "m" });
  assert.deepEqual(fleetWaitingTarget({ ...base, target: { kind: "thread" } }, dm), { channelId: "c" }, "a DM opens whole");
  assert.deepEqual(fleetWaitingTarget({ ...base, target: { kind: "thread" }, threadOnly: true }, dm), { channelId: "c", threadId: "r" }, "unless only its thread shows the unread");
  assert.deepEqual(fleetWaitingTarget({ ...base, target: { kind: "channel" } }, stream), { channelId: "c" }, "a whole-channel row opens its channel");
  assert.deepEqual(fleetWaitingTarget({ ...base, target: { kind: "thread" }, thread: false }, { channelType: "solo" }), { channelId: "c" }, "a Solo chat's own messages open whole");
});

test("the model sorts what waits newest first and keeps what wasn't counted, whatever the collector's order", () => {
  const items = [
    { id: "old", communityId: A, channelId: "c", createdAt: START - 60000 },
    { id: "new", communityId: B, channelId: "c", createdAt: START },
    { id: "undated", communityId: A, channelId: "c", createdAt: null },
    { id: "", communityId: A, channelId: "c", createdAt: START },
  ];
  const out = fleetWaiting({ items, notCounted: [{ id: C, name: "Charlie Farms", reason: "not-connected" }, { id: D }] });
  assert.deepEqual(out.items.map((i) => i.id), ["new", "old", "undated"], "newest first; a row without an id is dropped");
  assert.deepEqual(out.notCounted, [{ id: C, name: "Charlie Farms", reason: "not-connected" }, { id: D, name: D, reason: "unreadable" }]);
  assert.deepEqual(fleetWaiting(undefined), { items: [], notCounted: [] });
  assert.deepEqual(buildFleet({ now: START, communities: [], members: [] }).waiting, { items: [], notCounted: [] }, "a fleet without an inbox read has an empty, honest list");
});

function stubReact() {
  return {
    Fragment: "fragment",
    createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.flat() } }),
    useState: (init) => [typeof init === "function" ? init() : init, () => {}],
    useMemo: (fn) => fn(),
    useRef: (current) => ({ current }),
    useId: () => "id",
    useEffect: () => {},
    useLayoutEffect: () => {},
    useCallback: (fn) => fn,
    Component: class {},
  };
}
/** Every element in the rendered tree, function components expanded. */
function walk(node, out = []) {
  if (node == null || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(node); return out; }
  if (Array.isArray(node)) { for (const c of node) walk(c, out); return out; }
  if (typeof node === "object") {
    if (typeof node.type === "function") return walk(node.type(node.props ?? {}), out);
    out.push(node);
    for (const c of node.props?.children ?? []) walk(c, out);
  }
  return out;
}
const textOf = (tree) => walk(tree).filter((n) => typeof n === "string" || typeof n === "number").join(" ");

test("the page has a Waiting on you tab; clicking a row opens that conversation in its community through Buzz's navigation", async () => {
  const f = fixture();
  const pages = [];
  const child = { react: stubReact(), pages: { register: (page) => { pages.push(page); return () => {}; } } };
  const memory = { selectedPubkey: null, focusCommunity: null, view: "waiting" };
  const part = fleetPart(child, { ctx: f.ctx, viewerKey: () => VIEWER, memory });
  const off = part.store.subscribe(() => {}); // the dock badge or the page keeps the collector running
  // Real timers run here: a failed assertion must still dispose, or the test process never exits.
  try {
    const tree = pages[0].component({});
    const text = textOf(tree);
    assert.match(text, /Waiting on you \(5\)/, "the tab counts every conversation waiting across communities");
    assert.match(text, /Done: the weekly report is in the thread\./);
    assert.match(text, /Are we still on for the Fabrikam call\?/);
    assert.match(text, /\+2 more/, "three unread in one thread read as the preview plus two more");
    assert.match(text, /Black 4 staff|Team unconfirmed/, "an agent sender carries its team badge");
    assert.match(text, /3 communities aren't|1 community isn't connected/, "what wasn't counted is said");
    assert.doesNotMatch(text, /Already read this|Chatter in a muted channel/);
    const rows = walk(tree).filter((n) => n.type === "tr" && typeof n.props.onClick === "function" && "aria-selected" in n.props);
    assert.equal(rows.length, 5);
    const texts = rows.map(textOf);
    rows[texts.findIndex((t) => /weekly report/.test(t))].props.onClick();
    rows[texts.findIndex((t) => /Fabrikam call/.test(t))].props.onClick();
    await settle();
    assert.deepEqual(f.opened, [
      { version: 1, kind: "conversation", scope: { viewer: VIEWER, communityOrigin: A }, channelId: "ch-a2", messageId: MESSAGE("5"), threadRootId: MESSAGE("5") },
      { version: 1, kind: "conversation", scope: { viewer: VIEWER, communityOrigin: B }, channelId: "dm-1" },
    ], "the thread by its root in Alpha; the DM whole in Bravo");
    // The dock badge counts what waits (nothing is down here).
    const badge = pages[0].badge({});
    assert.equal(badge.props["aria-label"], "5 waiting on you");
    assert.deepEqual(badge.props.children, ["5"]);
  } finally { off(); part.dispose(); }
});

test("the empty state says Nothing is waiting on you only when every community was read; otherwise how many weren't counted", () => {
  const screen = (waiting) => {
    const fleet = buildFleet({ now: START, communities: [{ id: A, name: "Alpha Supply", session: "live" }], members: [], waiting });
    const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh: () => {} };
    const { CommandCenterPage } = fleetScreens(stubReact(), store, { memory: { view: "waiting" } });
    return textOf(CommandCenterPage({}));
  };
  const all = screen({ items: [], notCounted: [] });
  assert.match(all, /Waiting on you/);
  assert.doesNotMatch(all, /Waiting on you \(0\)/, "an empty tab carries no count");
  assert.match(all, /Nothing is waiting on you/);
  assert.doesNotMatch(all, /aren't counted here/);
  const some = screen({ items: [], notCounted: [{ id: C, name: "Charlie Farms", reason: "not-connected" }, { id: D, name: "Delta Works", reason: "not-connected" }] });
  assert.match(some, /Nothing is waiting on you in the communities Buzz can read/);
  assert.match(some, /2 communities aren't connected, so their messages aren't counted here/);
  assert.equal(fleetWaitingNote([{ reason: "not-connected" }, { reason: "not-open" }, { reason: "unreadable" }]),
    "1 community isn't connected, so its messages aren't counted here; 1 community isn't open on this computer, so its messages aren't counted here; 1 community doesn't share what's unread with plugins, so its messages aren't counted here");
  assert.equal(fleetWaitingNote([]), null);
  assert.equal(fleetPreviewText("  a   b\n\nc "), "a b c");
  assert.equal(fleetPreviewText(""), "(no text)");
  const long = fleetPreviewText(`${"word ".repeat(40)}end`, 60);
  assert.ok(long.length <= 61 && long.endsWith("…") && !long.includes("  "), long);
});

/** Every element including the function components themselves, so a RailRow's own props can be read. */
function components(node, out = []) {
  if (node == null || typeof node !== "object") return out;
  if (Array.isArray(node)) { for (const c of node) components(c, out); return out; }
  out.push(node);
  if (typeof node.type === "function") return components(node.type(node.props ?? {}), out);
  for (const c of node.props?.children ?? []) components(c, out);
  return out;
}
/** A React stub that keeps state between renders, so a click can pick a community and the page renders again. */
function statefulReact() {
  const states = [];
  let i = 0, inPage = false;
  const plain = stubReact();
  // Only the page's own hooks keep state; kit parts expanded while reading the tree start fresh each time.
  const react = { ...plain, useState: (init) => {
    if (!inPage) return plain.useState(init);
    const at = i++;
    if (!(at in states)) states[at] = typeof init === "function" ? init() : init;
    return [states[at], (v) => { states[at] = typeof v === "function" ? v(states[at]) : v; }];
  } };
  return { react, render: (Page) => { i = 0; inPage = true; try { return Page({}); } finally { inPage = false; } } };
}

test("on Waiting on you the rail counts unread conversations per community, an unreadable community reads Unavailable and opens in Buzz", () => {
  const STAFF = key("b"), BRAVO_AGENT = key("c");
  const item = (id, communityId, communityName, authorId, minutesAgo, extra = {}) => ({ id, communityId, communityName, authorId, preview: `Message ${id}`,
    createdAt: seconds(minutesAgo), unreadCount: 1, kind: "mention", channelId: "ch", channelName: "general", ...extra });
  const opened = [];
  const fleet = buildFleet({
    now: START,
    communities: [{ id: A, name: "Alpha Supply", session: "live" }, { id: B, name: "Bravo Goods", session: "live" }, { id: C, name: "Charlie Farms", session: "live" }],
    members: [],
    hosts: [{ id: "m1", label: "Machine One", kind: "hardware", healthy: true, checkedAt: new Date(START).toISOString(), agents: [{ pubkey: STAFF, name: "Ledger", running: true, relays: [A] }] }],
    waiting: {
      items: [item("w1", A, "Alpha Supply", STAFF, 1), item("w2", A, "Alpha Supply", PAT, 2, { sender: { name: "Pat" } }), item("w3", B, "Bravo Goods", PAT, 3, { sender: { name: "Pat" } })],
      notCounted: [{ id: C, name: "Charlie Farms", reason: "not-connected" }],
    },
  });
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh: () => {} };
  const { react, render } = statefulReact();
  const { CommandCenterPage } = fleetScreens(react, store, { memory: { view: "waiting" }, openTarget: (t) => { opened.push(t); return true; } });

  let tree = render(CommandCenterPage);
  const text = textOf(tree);
  assert.match(text, /3 unread conversations across 2 communities/, "the header counts conversations and communities, not 3 of 3");
  assert.doesNotMatch(text, /\b3 of 3\b/);
  const railRow = (t, name) => components(t).find((n) => n.props?.label === name && typeof n.props?.onClick === "function" && "meta" in n.props);
  assert.equal(railRow(tree, "Alpha Supply").props.meta, "2 unread");
  assert.equal(railRow(tree, "Bravo Goods").props.meta, "1 unread");
  assert.equal(railRow(tree, "Charlie Farms").props.meta, "Unavailable", "an unreadable community is never 0 unread");
  assert.match(railRow(tree, "Charlie Farms").props.subtitle, /Not connected/);
  assert.equal(components(tree).find((n) => typeof n.props?.label === "string" && n.props.label.startsWith("All communities"))?.props.meta, "3 unread");
  // Sender team: a staff agent reads "Black 4 staff agent"; a person carries no team badge.
  const rows = walk(tree).filter((n) => n.type === "tr" && "aria-selected" in n.props).map(textOf);
  assert.match(rows.find((r) => /Message w1/.test(r)), /Black 4 staff agent/);
  assert.doesNotMatch(rows.find((r) => /Message w2/.test(r)), /staff|agent|Team unconfirmed/i, "a human sender stays unbadged");

  // Picking the unavailable community says how to see it and offers Open in Buzz, not "No conversations match".
  railRow(tree, "Charlie Farms").props.onClick();
  tree = render(CommandCenterPage);
  const scoped = textOf(tree);
  assert.match(scoped, /Open Charlie Farms in Buzz to see its unread conversations/);
  assert.doesNotMatch(scoped, /No conversations match these filters/);
  assert.match(scoped, /Unread in Charlie Farms can't be counted here/);
  assert.doesNotMatch(scoped, /0 unread conversations in Charlie Farms/, "never a zero for a community that couldn't be read");
  const open = walk(tree).find((n) => typeof n.props?.onClick === "function" && textOf(n) === "Open in Buzz");
  assert.ok(open, "the empty state has Open in Buzz");

  // A readable community picked on its own reads in its own terms.
  railRow(tree, "Charlie Farms").props.onClick(); // unpick
  tree = render(CommandCenterPage);
  railRow(tree, "Alpha Supply").props.onClick();
  assert.match(textOf(render(CommandCenterPage)), /2 unread conversations in Alpha Supply/);
});

test("the header and rail counts are worded for one, many, filters and nothing at all", () => {
  const items = [{ communityId: A }, { communityId: A }, { communityId: B }];
  assert.equal(fleetWaitingCount(items), "3 unread conversations across 2 communities");
  assert.equal(fleetWaitingCount([{ communityId: A }]), "1 unread conversation across 1 community");
  assert.equal(fleetWaitingCount([]), "No unread conversations");
  assert.equal(fleetWaitingCount(items, items.slice(0, 1), { filtered: true }), "Showing 1 of 3 unread conversations");
  assert.equal(fleetWaitingCount(items, items.slice(0, 2), { scopeId: A, scopeName: "Alpha Supply" }), "2 unread conversations in Alpha Supply");
  assert.equal(fleetWaitingCount(items, items.slice(0, 1), { scopeId: A, scopeName: "Alpha Supply", filtered: true }), "Showing 1 of 2 unread conversations in Alpha Supply");
  const waiting = { items, notCounted: [{ id: C, reason: "unreadable" }] };
  assert.equal(fleetWaitingRailCount(waiting, A), "2 unread");
  assert.equal(fleetWaitingRailCount(waiting, D), "0 unread");
  assert.equal(fleetWaitingRailCount(waiting, C), "Unavailable");
  assert.equal(fleetSenderTeamLabel(fleetTeam({ host: { kind: "hardware" } })), "Black 4 staff agent");
  assert.equal(fleetSenderTeamLabel(fleetTeam({ host: { kind: "cloud", businessId: "b" }, businessName: () => "Bravo Goods" })), "Bravo Goods agent");
  assert.equal(fleetSenderTeamLabel(null), "Team unconfirmed");
});

test("the list stays live: an inbox change is read on the fast clock, and leaving the page lets the inbox go", async () => {
  const time = clock();
  const f = fixture();
  const fleet = collector(f, time);
  const off = fleet.subscribe(() => {});
  assert.equal(f.alpha.inboxListeners.size, 1, "subscribed to Alpha's inbox while mounted");
  assert.equal(fleet.snapshot().waiting.items.length, 5);
  f.alpha.items = f.alpha.items.filter((i) => i.id !== "a-thread");
  for (const fn of f.alpha.inboxListeners) fn();
  assert.equal(fleet.snapshot().waiting.items.length, 5, "a change waits for the throttle");
  await time.advance(FLEET_FAST_MS);
  assert.equal(fleet.snapshot().waiting.items.length, 4, "then the list follows Activity");
  off();
  assert.equal(f.alpha.inboxListeners.size, 0, "unsubscribing releases the inbox");
  fleet.dispose();
});

test("the page view read back from fleetView carries waiting with millisecond times", () => {
  const fleet = buildFleet({ now: START, communities: [{ id: A, name: "Alpha Supply", session: "live" }], members: [],
    waiting: { items: [{ id: "x", communityId: A, communityName: "Alpha Supply", channelId: "c", kind: "dm", preview: "p", createdAt: START - 1000, unreadCount: 1, open: { channelId: "c" } }], notCounted: [] } });
  const view = fleetView(fleet);
  assert.equal(view.waiting.items[0].createdAt, START - 1000);
  assert.deepEqual(view.waiting.notCounted, []);
});
