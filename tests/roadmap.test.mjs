import assert from "node:assert/strict";
import test from "node:test";
import { apply, buildAssigneeOptions, collectCommunityRoster, createStore, createWorkStarter, findSimilarCards, parseFeedbackDraft, readSessionRoster, resolveAgentAssignee, resolveAssignee } from "../src/roadmap/plugin.js";

const hex = (char) => char.repeat(64);
const viewer = hex("a");
const agent = hex("b");
const origin = "wss://community.example";
const time = Math.floor(Date.now() / 1000);
const roadmap = { name: "roadmap", id: "roadmap-channel", viewerRole: "member", channelType: "stream", visibility: "public" };
const product = { ...roadmap, name: "product", id: "product-channel" };
const dm = { ...roadmap, name: "DM", id: "dm-channel", channelType: "dm", visibility: "private", private: true };
const original = { id: hex("e"), content: "# Existing notes\n\nKeep this text.\n", created_at: 1 };
const boardHeader = "<!-- black4.roadmap v1 -->";

function message(id, channel, content, tags = [], from = viewer) {
  return {
    id: hex(id), kind: 9, pubkey: from, created_at: time, content,
    tags: [["h", channel.id], ...tags],
  };
}

function fixture() {
  const relay = {
    head: original,
    events: [],
    deliveries: 0,
    posted: [],
    waiters: new Map(),
  };
  const channels = new Map([roadmap, product, dm].map((channel) => [channel.id, channel]));
  let observer, live, cleanup;
  const tools = new Map();
  const recovery = new Map();
  const writes = [];
  const published = new Map();
  const roles = { list: () => ({ status: "ready", channels: [...channels.values()] }), get: (id) => channels.get(id) };
  const session = {
    scope: `${origin}:${viewer}`,
    channels: roles,
    canvas: {
      available: true,
      read: async () => relay.head,
      async save(_channel, content, expected, options) {
        assert.equal(options.preserveApproval, true);
        if (relay.head?.id !== expected) throw Object.assign(new Error("stale"), { name: "CanvasConflictError" });
        relay.head = { id: crypto.randomUUID(), content, created_at: 1 };
        writes.push(relay.head);
      },
    },
    async readRemote(filters) {
      return [...relay.events, ...published.values()].filter((event) => filters.some((filter) =>
        filter.kinds.includes(event.kind) && filter["#h"].some((id) => event.tags.some(([name, value]) => name === "h" && id === value))
        && (!filter.ids || filter.ids.includes(event.id))));
    },
    subscribeLive(listener) {
      live = listener;
      return () => { live = undefined; };
    },
    outbox: {
      observeSend(listener) {
        observer = listener;
        return () => { observer = undefined; };
      },
      supports: (kind) => kind === 9,
      recovery: async (key) => recovery.get(key),
      snapshot: () => [...recovery.values()],
      sendHeld(input, hold, receipt, active) {
        assert.equal(active(), true);
        const id = (++relay.deliveries).toString(16).padStart(64, "0");
        const event = { ...input, id, pubkey: viewer, created_at: time };
        recovery.set(receipt.key, { event, recovery: receipt, delivery: "pending" });
        const task = Promise.resolve().then(async () => {
          await hold(id);
          assert.match(relay.head.content, new RegExp(id));
          published.set(id, event);
          relay.posted.push(event);
        });
        task.catch(() => {});
        relay.waiters.set(id, task);
        return id;
      },
      async dismiss(_id, receipt) { recovery.delete(receipt.key); },
      async acknowledge() {},
    },
    channelWrites: {
      async delivered(id, active, _addition, retry) {
        assert.equal(active(), true);
        assert.equal(retry, false);
        await relay.waiters.get(id);
      },
    },
  };
  const ctx = {
    react: {},
    effect(setup) { cleanup = setup(); },
    reflect: { get: () => undefined },
    relay: { snapshot: () => ({ origin, viewer, session, status: "ready" }), subscribe: () => () => {} },
    pages: { register() {} },
    panels: { register() {} },
    conversation: { registerMessageAction() {}, registerAccessory() {} },
    agents: {
      addTool: (value) => tools.set(value.name, value),
      addInstructions() {},
      snapshot: () => ({ running: [{ key: agent, relay: origin }] }),
    },
  };
  const lifetime = new AbortController();
  const store = createStore(session, () => true, lifetime.signal);
  const client = { key: agent, owner: viewer, query: (filters) => session.readRemote(filters) };
  return {
    relay, channels, session, store, writes,
    start: () => createWorkStarter(store, session, lifetime.signal),
    activate: () => apply(ctx),
    stop: () => cleanup(),
    intercept: (event) => observer(event, lifetime.signal),
    seen: (event) => live({ events: [event] }),
    call: (command, channel) => tools.get("roadmap_capture").call(client, { channel: channel.id }, { command_id: command.id }),
    search: (args, channel = roadmap, who = client) => tools.get("roadmap_search").call(who, { channel: channel.id }, args),
  };
}

test("an accepted human chat command and agent capture save one linked card", async () => {
  const f = fixture();
  f.activate();
  const previous = message("1", product, "Ship a shared accessibility checklist.", [["ms", String(time * 1000 + 1)]]);
  const command = message("2", product, "@Helper Add that to the roadmap.", [["p", agent], ["ms", String(time * 1000 + 2)]]);
  f.relay.events.push(previous, command);
  const onAccepted = f.intercept(command);
  assert.equal(typeof onAccepted, "function");
  assert.deepEqual(await f.store.read(), []);
  onAccepted([]);
  f.seen(command);
  assert.match(await f.call(command, product), /Saved to Roadmap · Later/);
  const [card] = await f.store.read();
  assert.equal(card.title, previous.content);
  assert.deepEqual(card.source, { channel: product.id, id: previous.id });
  assert.equal(f.writes.length, 1);
  assert.ok(f.relay.head.content.startsWith(original.content));
  assert.ok(f.relay.head.content.includes(boardHeader));
  f.stop();
});

test("private commands add a card without serializing the conversation or its source", async () => {
  const f = fixture();
  f.activate();
  const privateMessage = message("3", dm, "A detail for this DM only", [["ms", String(time * 1000 + 1)]]);
  const command = message("4", dm, "Add that to the roadmap", [["ms", String(time * 1000 + 2)]]);
  f.relay.events.push(privateMessage, command);
  assert.match(await f.call(command, dm), /Idea from a private chat/);
  let cards = await f.store.read();
  assert.equal(cards[0].privateSource, true);
  assert.equal(cards[0].source, undefined);
  assert.equal(cards[0].details, "");
  const titled = message("5", dm, "Add that to the roadmap: Review the checklist", [["e", privateMessage.id, "", "reply"]]);
  f.relay.events.push(titled);
  await f.call(titled, dm);
  cards = await f.store.read();
  assert.equal(cards[1].title, "Review the checklist");
  assert.doesNotMatch(f.relay.head.content, /dm-channel|A detail for this DM only/);
  f.stop();
});

test("ignores other people's requests, quotes, and text that only discusses the command", async () => {
  const f = fixture();
  f.activate();
  const unrelated = message("6", product, "Should we add that to the roadmap?");
  const quoted = message("7", product, "> Add that to the roadmap");
  const other = message("8", product, "Add that to the roadmap", [], hex("c"));
  f.relay.events.push(other);
  f.seen(other);
  assert.equal(f.intercept(unrelated), undefined);
  assert.equal(f.intercept(quoted), undefined);
  await assert.rejects(f.call(other, product), /signed Roadmap request/);
  assert.deepEqual(await f.store.read(), []);
  f.stop();
});

test("reapplies a card edit over a competing Canvas revision and preserves unrelated text", async () => {
  const f = fixture();
  const card = await f.store.add({ title: "Quiet onboarding", details: "", column: "later" });
  const save = f.session.canvas.save;
  let calls = 0;
  f.session.canvas.save = (...args) => {
    if (++calls === 1) f.relay.head = { ...f.relay.head, id: crypto.randomUUID(), content: "New preface\n" + f.relay.head.content };
    return save(...args);
  };
  await f.store.update(card.id, (item) => ({ ...item, column: "now" }));
  assert.equal(calls, 2);
  assert.equal((await f.store.read())[0].column, "now");
  assert.ok(f.relay.head.content.startsWith("New preface\n" + original.content));
});

test("refuses a private channel transition before publishing a capture", async () => {
  const f = fixture();
  f.activate();
  const source = message("6", product, "Original product context", [["ms", String(time * 1000 + 1)]]);
  const command = message("7", product, "Add that to the roadmap", [["ms", String(time * 1000 + 2)]]);
  f.relay.events.push(source, command);
  const read = f.session.canvas.read;
  f.session.canvas.read = async () => {
    f.channels.set(product.id, { ...product, visibility: "private", private: true });
    return read();
  };
  await assert.rejects(f.call(command, product), /Access to the source changed/);
  assert.deepEqual(f.writes, []);
  f.stop();
});

test("concurrent starts reserve one work thread and existing cards reopen it", async () => {
  const f = fixture();
  const source = { channel: product.id, id: hex("9") };
  const card = await f.store.add({ title: "Tighten the handoff", details: "Include the buyer's criteria.", source });
  const first = f.start();
  const second = f.start();
  const [one, two] = await Promise.all([first(card), second(card)]);
  assert.deepEqual(one, two);
  assert.equal(f.relay.posted.length, 1);
  assert.match(f.relay.posted[0].content, /Include the buyer's criteria\./);
  assert.match(f.relay.posted[0].content, /Open the source conversation/);
  assert.deepEqual(await first(card), one);
  assert.equal(f.relay.posted.length, 1);
});

test("refuses to overwrite a manually changed Roadmap section", async () => {
  const f = fixture();
  const card = await f.store.add({ title: "Onboarding", details: "", column: "later" });
  f.relay.head.content = f.relay.head.content.replace("- Onboarding", "- Manual edit");
  await assert.rejects(f.store.update(card.id, (item) => ({ ...item, column: "next" })), /changed manually/);
  assert.match(f.relay.head.content, /Manual edit/);
});

test("concurrent same-title additions reuse one card across source threads and columns", async () => {
  const f = fixture();
  const other = createStore(f.session, () => true, new AbortController().signal);
  const first = { title: "Make status visible", details: "First report", column: "done", source: { channel: product.id, id: hex("1") } };
  const second = { title: " Ｍake STATUS visible ", details: "A repeat", source: { channel: roadmap.id, id: hex("2") } };
  const [one, two] = await Promise.all([f.store.add(first), other.add(second)]);
  assert.equal(one.id, two.id);
  assert.equal(f.writes.length, 1);
  assert.deepEqual(await f.store.read(), [one]);
  const separate = await f.store.add({ title: "Separate work", details: "" });
  await assert.rejects(f.store.update(separate.id, (current) => ({ ...current, title: one.title })), /already has that title/);
});

test("Roadmap search includes Done, fetches full details by ID, and checks conversation and agent scope", async () => {
  const f = fixture();
  f.activate();
  const details = "Full context about enrollment. ".repeat(30).trim();
  const card = await f.store.add({ title: "Restore Windows sign-in", details, column: "done" });
  const request = message("5", roadmap, "Find this on the roadmap.");
  const unrelated = message("6", roadmap, "How is enrollment going?");
  const otherAuthor = message("7", roadmap, "Read the roadmap.", [], hex("c"));
  f.relay.events.push(request, unrelated, otherAuthor);
  const scope = { request_id: request.id };
  const results = JSON.parse(await f.search({ ...scope, query: "windows enrollment" }));
  assert.equal(results.total, 1);
  assert.equal(results.cards[0].column, "done");
  assert.equal(results.cards[0].detailsTruncated, true);
  assert.equal(JSON.parse(await f.search({ ...scope, query: card.id })).cards[0].details, details);
  assert.equal(JSON.parse(await f.search({ ...scope, column: "next" })).total, 0);
  await assert.rejects(f.search(scope, product), /roadmap channel/);
  await assert.rejects(f.search(scope, roadmap, { key: agent, owner: hex("c") }), /current Buzz community/);
  await assert.rejects(f.search({}), /owner's recent, signed Roadmap request/);
  await assert.rejects(f.search({ request_id: unrelated.id }), /owner's recent, signed Roadmap request/);
  await assert.rejects(f.search({ request_id: otherAuthor.id }), /owner's recent, signed Roadmap request/);
  f.stop();
});

test("unnamed private cards can both be created", async () => {
  const f = fixture();
  for (const id of ["1", "2"]) {
    await f.store.add({ title: "Idea from a private chat", details: "", command: hex(id), privateSource: true });
  }
  const cards = await f.store.read();
  assert.equal(cards.length, 2);
  assert.ok(cards.every((card) => !card.source));
});

function createMiniReact() {
  const states = new Map();
  const refs = new Map();
  const cleanups = [];
  let currentPath = "";
  let hookIndex = 0;
  const h = (type, props, ...children) => {
    const kids = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false);
    return { type, props: { ...(props ?? {}), children: kids }, children: kids };
  };
  const keyFor = () => `${currentPath}#${hookIndex++}`;
  const React = {
    Fragment: "fragment",
    createElement: h,
    useState(init) {
      const k = keyFor();
      if (!states.has(k)) states.set(k, typeof init === "function" ? init() : init);
      const set = (next) => {
        const prev = states.get(k);
        states.set(k, typeof next === "function" ? next(prev) : next);
      };
      return [states.get(k), set];
    },
    useRef(init) {
      const k = keyFor();
      if (!refs.has(k)) refs.set(k, { current: init });
      return refs.get(k);
    },
    useCallback(fn) { return fn; },
    useId: () => "id",
    useSyncExternalStore(_sub, getSnapshot) { return getSnapshot(); },
    useLayoutEffect() {},
    useEffect(fn, deps) {
      const k = keyFor();
      const prev = refs.get(k);
      const changed = !prev || !deps || deps.length !== prev.deps?.length || deps.some((d, i) => !Object.is(d, prev.deps[i]));
      if (changed) {
        prev?.cleanup?.();
        const cleanup = fn();
        refs.set(k, { deps, cleanup: typeof cleanup === "function" ? cleanup : undefined });
        if (typeof cleanup === "function") cleanups.push(cleanup);
      }
    },
  };
  const expand = (node, path = "root") => {
    if (!node || typeof node !== "object") return node;
    if (typeof node.type === "function") {
      const prevPath = currentPath;
      const prevIdx = hookIndex;
      currentPath = `${path}/${node.type.name || "fn"}:${node.props?.key ?? ""}`;
      hookIndex = 0;
      const rendered = node.type(node.props ?? {});
      currentPath = prevPath;
      hookIndex = prevIdx;
      return expand(rendered, `${path}/${node.type.name || "fn"}:${node.props?.key ?? ""}`);
    }
    return { ...node, children: (node.children ?? []).map((child, i) => expand(child, `${path}.${i}`)) };
  };
  const text = (node) => typeof node === "string" ? node : typeof node === "number" ? String(node) : !node || typeof node !== "object" ? "" : (node.children ?? []).map(text).join(" ");
  const findAll = (node, pred, out = []) => {
    if (!node || typeof node !== "object") return out;
    if (pred(node)) out.push(node);
    for (const child of node.children ?? []) findAll(child, pred, out);
    return out;
  };
  const cleanup = () => { for (const fn of cleanups.splice(0)) { try { fn(); } catch {} } };
  return { React, expand, text, findAll, cleanup };
}

test("Board UI renders native Buzz board cards, search, list split, and inline card inspector with Markdown and Thread", async (t) => {
  const { settle } = await import("./fakes.mjs");
  const f = fixture();
  const ui = createMiniReact();
  t.after(() => { ui.cleanup(); f._stopUi?.(); });
  const markdownCalls = [];
  const threadCalls = [];
  const registeredPages = [];
  const registeredPanels = [];
  const card = await f.store.add({
    title: "Ship native Buzz Roadmap UI",
    details: "Use **Buzz** components and [source](buzz://message?channel=product-channel&id=" + hex("1") + ").",
    column: "now",
    source: { channel: product.id, id: hex("1") },
  });
  await f.store.update(card.id, (item) => ({ ...item, work: { channel: roadmap.id, id: hex("2"), root: hex("2") } }));
  await f.store.add({ title: "Verify Windows enrollment", details: "Check clean Windows install flow.", column: "next" });
  f.session.channels.subscribeList = () => () => {};
  const ctx = {
    react: ui.React,
    effect(setup) { f._stopUi = setup(); },
    reflect: { get: () => undefined },
    relay: { snapshot: () => ({ origin, viewer, scope: `${origin}:${viewer}`, session: f.session, status: "ready" }), subscribe: () => () => {} },
    pages: { register: (entry) => registeredPages.push(entry) },
    panels: { register: (entry) => registeredPanels.push(entry) },
    conversation: {
      registerMessageAction() {},
      registerAccessory() {},
      ui: {
        Markdown: (props) => { markdownCalls.push(props); return ui.React.createElement("div", { "data-test-markdown": "" }, props.content); },
        Thread: (props) => { threadCalls.push(props); return ui.React.createElement("div", { "data-test-thread": "" }, `Thread ${props.messageId}`); },
      },
    },
    navigation: { open: async () => ({ status: "opened" }) },
    agents: { addTool() {}, addInstructions() {}, snapshot: () => ({ running: [] }) },
  };
  apply(ctx);
  const Board = registeredPages[0].component;
  const draw = () => ui.expand(ui.React.createElement(Board, {}));

  draw();
  await settle();
  let tree = draw();

  // Board view: 4 columns with rich card summaries, Work chat badge, and resolved #product source chip.
  assert.match(ui.text(tree), /Ship native Buzz Roadmap UI/);
  assert.match(ui.text(tree), /Use Buzz components and source\./);
  assert.match(ui.text(tree), /Work chat/);
  assert.match(ui.text(tree), /#product/);
  assert.match(ui.text(tree), /Verify Windows enrollment/);

  // Clicking a card opens the inline inspector with Buzz's native Markdown + Work chat tab.
  const cardBtn = ui.findAll(tree, (node) => node.type === "button" && ui.text(node).includes("Ship native Buzz Roadmap UI"))[0];
  assert.ok(cardBtn, "board card button should render");
  cardBtn.props.onClick();
  tree = draw();
  assert.ok(markdownCalls.length >= 1, "should render details via host Markdown");
  assert.equal(markdownCalls[0].scale, "document");
  assert.match(ui.text(tree), /Open work chat/);

  // Switching to the Work chat tab embeds Buzz's live Thread component.
  const workTab = ui.findAll(tree, (node) => node.type === "button" && node.props?.role === "tab" && ui.text(node).trim() === "Work chat")[0];
  assert.ok(workTab, "Work chat tab should render when card has work thread");
  workTab.props.onClick();
  tree = draw();
  assert.ok(threadCalls.length >= 1, "should render live embedded Thread");
  assert.equal(threadCalls[0].channelId, roadmap.id);
  assert.equal(threadCalls[0].messageId, hex("2"));

  // Search filters cards live across columns.
  const search = ui.findAll(tree, (node) => node.type === "input" && node.props?.type === "search")[0];
  assert.ok(search, "SearchField should render");
  search.props.onChange({ target: { value: "windows" } });
  tree = draw();
  assert.match(ui.text(tree), /Verify Windows enrollment/);
  assert.doesNotMatch(ui.text(tree), /Ship native Buzz Roadmap UI/);

  // Switching to List layout renders Buzz's Split workspace with stage filter tabs.
  search.props.onChange({ target: { value: "" } });
  tree = draw();
  const listTab = ui.findAll(tree, (node) => node.type === "button" && node.props?.role === "tab" && ui.text(node).trim() === "List")[0];
  assert.ok(listTab, "List view tab should render");
  listTab.props.onClick();
  tree = draw();
  assert.match(ui.text(tree), /All · 2/);
  assert.match(ui.text(tree), /Now · 1/);
  assert.match(ui.text(tree), /Next · 1/);

  // Narrow channel panel renders drill-in list with Full board button.
  const Panel = registeredPanels[0].component;
  const panelUi = createMiniReact();
  t.after(() => panelUi.cleanup());
  const drawPanel = () => panelUi.expand(panelUi.React.createElement(Panel, {}));
  // Re-apply with panelUi React to render Panel cleanly.
  const panelCtx = { ...ctx, react: panelUi.React, pages: { register() {} }, panels: { register: (entry) => registeredPanels.push(entry) } };
  let stopPanel;
  panelCtx.effect = (setup) => { stopPanel = setup(); };
  t.after(() => stopPanel?.());
  apply(panelCtx);
  const Panel2 = registeredPanels.at(-1).component;
  panelUi.expand(panelUi.React.createElement(Panel2, {}));
  await settle();
  const panelTree = panelUi.expand(panelUi.React.createElement(Panel2, {}));
  assert.match(panelUi.text(panelTree), /Full board/);
  assert.match(panelUi.text(panelTree), /Ship native Buzz Roadmap UI/);
});

test("parseFeedbackDraft and findSimilarCards extract structured drafts and spot duplicates", () => {
  const draft = parseFeedbackDraft("Black 4 feedback draft\nHubSpot OAuth stalls\nCategory: connector\nImpact: blocking\n\nReconnecting hangs after 1 hour.");
  assert.deepEqual(draft, {
    title: "HubSpot OAuth stalls",
    details: "Reconnecting hangs after 1 hour.",
    kind: "connector",
    impact: "blocking",
  });
  const plain = parseFeedbackDraft("Black 4 feedback draft\nDark mode contrast\n\nHeader text looks faint.");
  assert.deepEqual(plain, {
    title: "Dark mode contrast",
    details: "Header text looks faint.",
    kind: "feature",
    impact: "annoying",
  });
  assert.equal(parseFeedbackDraft("Regular chat message"), null);
  const similar = findSimilarCards([
    { id: "1", title: "Fix HubSpot OAuth token refresh", details: "Connector refresh loop", column: "now", upvotes: 4 },
    { id: "2", title: "Ship weekly digest", details: "Email summary", column: "later", upvotes: 1 },
  ], draft.title, draft.details);
  assert.equal(similar.length, 1);
  assert.equal(similar[0].id, "1");
});

test("store.move reorders cards within a column and moves cards across columns", async () => {
  const f = fixture();
  const a = await f.store.add({ title: "First item", details: "", column: "now" });
  const b = await f.store.add({ title: "Second item", details: "", column: "now" });
  const c = await f.store.add({ title: "Third item", details: "", column: "next" });
  await f.store.move(b.id, "now", a.id);
  let cards = await f.store.read();
  assert.deepEqual(cards.filter((x) => x.column === "now").map((x) => x.id), [b.id, a.id]);
  await f.store.move(c.id, "now", a.id);
  cards = await f.store.read();
  assert.deepEqual(cards.filter((x) => x.column === "now").map((x) => x.id), [b.id, c.id, a.id]);
  await f.store.move(b.id, "done", null);
  cards = await f.store.read();
  assert.equal(cards.find((x) => x.id === b.id).column, "done");
});

test("Slice 1 + 2: roadmap_search_product, FeedbackDraftCard accessory, +1 voting, Shipped, My reports, DocumentEditor, and shortcuts", async (t) => {
  const { settle } = await import("./fakes.mjs");
  const f = fixture();
  const ui = createMiniReact();
  t.after(() => { ui.cleanup(); f._stopUi?.(); });
  f.session.channels.subscribeList = () => () => {};
  const tools = new Map();
  const accessories = new Map();
  const registeredPages = [];
  const shortcuts = new Map();
  const editorCalls = [];
  const bridgeCalls = [];
  let publishedCards = [
    { id: hex("1"), title: "HubSpot OAuth refresh fix", details: "Fixes hourly token drop.", column: "now", upvotes: 3, upvoted: false, shippedAt: null },
    { id: hex("2"), title: "Native Buzz Roadmap UI", details: "Kanban board and inspector.", column: "done", upvotes: 5, upvoted: true, shippedAt: "2026-11-30T10:00:00.000Z" },
  ];
  const myReports = [
    {
      id: "11111111-1111-4111-8111-111111111111", receivedAt: "2026-11-29T12:00:00.000Z",
      title: "HubSpot drops connection", details: "Stalls hourly.", kind: "connector", impact: "blocking",
      state: "on_roadmap", card: { id: hex("1"), title: "HubSpot OAuth refresh fix", column: "now", shippedAt: null },
    },
  ];
  const identity = Object.freeze({ generation: 1, staff: false });
  const bridge = {
    snapshot: () => identity,
    subscribe: () => () => {},
    supports: (name) => ["read_product_roadmap", "vote_product_roadmap_card", "submit_product_feedback", "read_my_product_feedback", "read_product_feedback", "triage_product_feedback"].includes(name),
    SignInPrompt: () => ui.React.createElement("div", null, "Sign in"),
    async call(_id, name, args) {
      bridgeCalls.push({ name, args });
      if (name === "read_product_roadmap") return { publication: { revision: hex("9"), publishedAt: "2026-11-30T10:00:00.000Z" }, cards: publishedCards };
      if (name === "vote_product_roadmap_card") {
        publishedCards = publishedCards.map((c) => c.id === args.cardId ? { ...c, upvoted: args.voted, upvotes: c.upvotes + (args.voted ? 1 : -1) } : c);
        const updated = publishedCards.find((c) => c.id === args.cardId);
        return { cardId: args.cardId, voted: updated.upvoted, upvotes: updated.upvotes };
      }
      if (name === "read_my_product_feedback") return { reports: myReports };
      return {};
    },
  };
  const ctx = {
    react: ui.React,
    effect(setup) { f._stopUi = setup(); },
    reflect: {
      get: (name) => {
        if (name === "black4Roadmap") return bridge;
        if (name === "shortcuts") return { register: (entry) => shortcuts.set(entry.id, entry) };
        if (name === "notifications") return { register: () => ({ submit: async () => {} }) };
        return undefined;
      },
    },
    relay: { snapshot: () => ({ origin, viewer, scope: `${origin}:${viewer}`, session: f.session, status: "ready" }), subscribe: () => () => {} },
    pages: { register: (entry) => registeredPages.push(entry) },
    panels: { register() {} },
    conversation: {
      registerMessageAction() {},
      registerAccessory: (entry) => accessories.set(entry.id, entry),
      ui: {
        Markdown: (props) => ui.React.createElement("div", null, props.content),
        DocumentEditor: (props) => { editorCalls.push(props); return ui.React.createElement("div", { "data-test-doc-editor": "" }, props.value); },
      },
    },
    navigation: {
      open: async () => ({ status: "opened" }),
      snapshot: () => ({ entry: { target: { kind: "page", pluginId: "black4.roadmap", pageId: "board" } } }),
    },
    agents: {
      addTool: (entry) => tools.set(entry.name, entry),
      addInstructions() {},
      snapshot: () => ({ running: [{ key: agent, relay: origin }] }),
    },
  };
  apply(ctx);

  // 1. roadmap_search_product tool searches published cards cleanly.
  const ownerMsg = message("4", product, "HubSpot connector seems broken");
  f.relay.events.push(ownerMsg);
  const client = { key: agent, owner: viewer, query: (filters) => f.session.readRemote(filters) };
  const found = JSON.parse(await tools.get("roadmap_search_product").call(client, { channel: product.id }, { request_id: ownerMsg.id, query: "hubspot" }));
  assert.equal(found.total, 1);
  assert.equal(found.cards[0].title, "HubSpot OAuth refresh fix");
  assert.equal(found.cards[0].upvotes, 3);

  // 2. Inline FeedbackDraftCard renders under formatted drafts, spots matching card, and upvotes inline.
  const DraftCard = accessories.get("feedback-draft").component;
  const draftMessage = { content: "Black 4 feedback draft\nHubSpot OAuth stalls\nCategory: connector\nImpact: blocking\n\nStalls after 1 hour." };
  let draftTree = ui.expand(ui.React.createElement(DraftCard, { message: draftMessage }));
  await settle();
  draftTree = ui.expand(ui.React.createElement(DraftCard, { message: draftMessage }));
  assert.match(ui.text(draftTree), /Already on roadmap · Now/);
  assert.match(ui.text(draftTree), /Review & send to Black 4/);
  const voteDraftBtn = ui.findAll(draftTree, (n) => n.type === "button" && ui.text(n).includes("+1 existing"))[0];
  assert.ok(voteDraftBtn, "+1 existing button should render on matching draft card");
  voteDraftBtn.props.onClick();
  await settle();
  assert.ok(bridgeCalls.some((c) => c.name === "vote_product_roadmap_card" && c.args.cardId === hex("1") && c.args.voted === true));

  // 3. ProductBoard renders +1 buttons, Shipped changelog view, My reports tab, and registers shortcuts.
  const Board = registeredPages[0].component;
  const draw = () => ui.expand(ui.React.createElement(Board, {}));
  draw();
  await settle();
  let tree = draw();
  assert.match(ui.text(tree), /HubSpot OAuth refresh fix/);
  assert.match(ui.text(tree), /My reports/);
  assert.match(ui.text(tree), /Shipped/);
  assert.ok(shortcuts.has("roadmap.next") && shortcuts.has("roadmap.search") && shortcuts.has("roadmap.col-now"));

  // Switch to Shipped changelog view.
  const shippedTab = ui.findAll(tree, (n) => n.type === "button" && n.props?.role === "tab" && ui.text(n).trim() === "Shipped")[0];
  assert.ok(shippedTab, "Shipped tab should render");
  shippedTab.props.onClick();
  tree = draw();
  assert.match(ui.text(tree), /Recently shipped/);
  assert.match(ui.text(tree), /Native Buzz Roadmap UI/);

  // Switch to My reports tab and verify live linked card status.
  const myReportsTab = ui.findAll(tree, (n) => n.type === "button" && n.props?.role === "tab" && ui.text(n).trim() === "My reports")[0];
  assert.ok(myReportsTab, "My reports tab should render");
  myReportsTab.props.onClick();
  draw();
  await settle();
  tree = draw();
  assert.match(ui.text(tree), /HubSpot drops connection/);
  assert.match(ui.text(tree), /On roadmap · Now/);
  assert.match(ui.text(tree), /Open on roadmap/);

  // Switch to Community roadmap and verify host DocumentEditor in card edit mode.
  await f.store.add({ title: "Local community card", details: "Editable context", column: "now" });
  const localTab = ui.findAll(tree, (n) => n.type === "button" && n.props?.role === "tab" && ui.text(n).trim() === "Community roadmap")[0];
  localTab.props.onClick();
  draw();
  await settle();
  tree = draw();
  const localCardBtn = ui.findAll(tree, (n) => n.type === "button" && ui.text(n).includes("Local community card"))[0];
  localCardBtn.props.onClick();
  tree = draw();
  const editBtn = ui.findAll(tree, (n) => n.type === "button" && ui.text(n).trim() === "Edit")[0];
  editBtn.props.onClick();
  tree = draw();
  assert.ok(editorCalls.length >= 1, "should render host DocumentEditor in card edit mode");
  assert.equal(editorCalls[0].value, "Editable context");
});

test("Staff board shows unpublished indicator, customer demand counts, Feedback CountBadge, and Link to existing card", async (t) => {
  const { settle } = await import("./fakes.mjs");
  const { createHash } = await import("node:crypto");
  const f = fixture();
  const ui = createMiniReact();
  t.after(() => { ui.cleanup(); f._stopUi?.(); });
  const staffOrigin = "wss://black4.communities.buzz.xyz";
  const b4Roadmap = { ...roadmap, id: "3fb2f992-82af-471b-9326-8c3500648b3e" };
  f.channels.clear();
  f.channels.set(b4Roadmap.id, b4Roadmap);
  f.session.channels.subscribeList = () => () => {};
  const localCard = await f.store.add({ title: "Fix HubSpot refresh", details: "Token rotation fix", column: "now" });
  const pubId = createHash("sha256").update("black4-product-roadmap-card:v1\0").update(localCard.id).digest("hex");
  const triageCalls = [];
  const staffIdentity = Object.freeze({ generation: 7, staff: true });
  const bridge = {
    snapshot: () => staffIdentity,
    subscribe: () => () => {},
    supports: (name) => name !== "list_roadmap_items" && name !== "save_roadmap_item",
    SignInPrompt: () => ui.React.createElement("div", null, "Sign in"),
    async call(_id, name, args) {
      if (name === "read_product_roadmap") return {
        publication: { revision: hex("1"), publishedAt: "2026-11-29T10:00:00.000Z" },
        cards: [{ id: pubId, title: "Fix HubSpot refresh", details: "", column: "now", upvotes: 4, upvoted: false, shippedAt: null }],
      };
      if (name === "read_product_feedback") return {
        totalUntriaged: 2,
        more: false,
        reports: [{
          id: "22222222-2222-4222-8222-222222222222", receivedAt: "2026-11-30T08:00:00.000Z",
          title: "HubSpot stalls again", details: "Happens every hour.", reporter: "owner@customer.test",
          state: "new", kind: "connector", impact: "blocking", linkedCardId: null,
        }],
      };
      if (name === "triage_product_feedback") {
        triageCalls.push(args);
        return { id: args.id, outcome: args.outcome, linkedCardId: pubId };
      }
      return {};
    },
  };
  const registeredPages = [];
  const ctx = {
    react: ui.React,
    effect(setup) { f._stopUi = setup(); },
    reflect: { get: (name) => name === "black4Roadmap" ? bridge : undefined },
    relay: { snapshot: () => ({ origin: staffOrigin, viewer, scope: `${staffOrigin}:${viewer}`, session: f.session, status: "ready" }), subscribe: () => () => {} },
    pages: { register: (entry) => registeredPages.push(entry) },
    panels: { register() {} },
    conversation: { registerMessageAction() {}, registerAccessory() {} },
    navigation: { open: async () => ({ status: "opened" }) },
    agents: { addTool() {}, addInstructions() {}, snapshot: () => ({ running: [] }) },
  };
  apply(ctx);

  const Board = registeredPages[0].component;
  const Badge = registeredPages[0].badge;
  const draw = () => ui.expand(ui.React.createElement(Board, {}));
  draw();
  await settle();
  draw();
  await settle();
  let tree = draw();
  // Wait for the async WebCrypto SHA-256 demand-count mapping effect to settle on slower CI threadpools.
  for (let i = 0; i < 50 && !/4 customers/.test(ui.text(tree)); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    tree = draw();
  }

  // Unpublished indicator + customer demand count + Feedback badge count.
  assert.match(ui.text(tree), /Publish · Unsaved/);
  assert.match(ui.text(tree), /4 customers/);
  const badgeTree = ui.expand(ui.React.createElement(Badge, {}));
  assert.match(ui.text(badgeTree), /2/);

  // Open Feedback tab, click Link to existing card, and link report to localCard.
  const fbTab = ui.findAll(tree, (n) => n.type === "button" && n.props?.role === "tab" && ui.text(n).includes("Feedback"))[0];
  assert.ok(fbTab, "Feedback tab should render for staff");
  fbTab.props.onClick();
  draw();
  await settle();
  tree = draw();
  assert.match(ui.text(tree), /HubSpot stalls again/);
  assert.match(ui.text(tree), /Connector/);
  assert.match(ui.text(tree), /Blocking/);
  const linkBtn = ui.findAll(tree, (n) => n.type === "button" && ui.text(n).trim() === "Link to existing card")[0];
  assert.ok(linkBtn, "Link to existing card button should render");
  linkBtn.props.onClick();
  tree = draw();
  const confirmLinkBtn = ui.findAll(tree, (n) => n.type === "button" && ui.text(n).trim() === "Link")[0];
  assert.ok(confirmLinkBtn, "Link action button should render in picker dialog");
  confirmLinkBtn.props.onClick();
  await settle();
  assert.deepEqual(triageCalls, [{
    id: "22222222-2222-4222-8222-222222222222",
    outcome: "linked",
    rawCardId: localCard.id,
  }]);
});

test("Roadmap defers Send to Black 4 message action and agent instructions when ai.black4 handles feedback", () => {
  const f = fixture();
  const actions = [];
  const instructions = [];
  let bridge = { handlesFeedback: true, snapshot: () => ({ generation: 1, staff: false }), subscribe: () => () => {} };
  let stop;
  const ctx = {
    react: {},
    effect(setup) { stop = setup(); },
    reflect: { get: (name) => (name === "black4Roadmap" ? bridge : undefined) },
    relay: { snapshot: () => ({ origin, viewer, session: f.session, status: "ready" }), subscribe: () => () => {} },
    pages: { register() {} },
    panels: { register() {} },
    conversation: { registerMessageAction: (entry) => actions.push(entry), registerAccessory() {} },
    agents: { addTool() {}, addInstructions: (entry) => instructions.push(entry), snapshot: () => ({ running: [] }) },
  };
  apply(ctx);
  const sendAction = actions.find((entry) => entry.id === "send-product-feedback");
  const feedbackInstr = instructions.find((entry) => entry.id === "product-feedback");
  assert.ok(sendAction && feedbackInstr);
  assert.equal(sendAction.matches({ content: "Need a feature", delivery: "seen" }, f.session), false);
  assert.equal(feedbackInstr.when({ relay: origin }), false);
  // Older ai.black4 without handlesFeedback falls back cleanly to Roadmap.
  bridge = { snapshot: () => ({ generation: 1, staff: false }), subscribe: () => () => {} };
  assert.equal(sendAction.matches({ content: "Need a feature", delivery: "seen" }, f.session), true);
  assert.equal(feedbackInstr.when({ relay: origin }), true);
  stop?.();
});

test("Buzz-native Roadmap renders aurora status pill, quick filter pills, private capture styling, and inspector demand/linked-report details", async (t) => {
  const { settle } = await import("./fakes.mjs");
  const { createHash } = await import("node:crypto");
  const f = fixture();
  const ui = createMiniReact();
  t.after(() => { ui.cleanup(); f._stopUi?.(); });
  const staffOrigin = "wss://black4.communities.buzz.xyz";
  const b4Roadmap = { ...roadmap, id: "3fb2f992-82af-471b-9326-8c3500648b3e" };
  f.channels.clear();
  f.channels.set(b4Roadmap.id, b4Roadmap);
  f.channels.set(product.id, product);
  f.session.channels.subscribeList = () => () => {};
  const card = await f.store.add({
    title: "One-click MCP onboarding",
    details: "Drop new owners straight into a working Black 4 MCP connection.",
    column: "now",
    source: { channel: product.id, id: hex("3") },
  });
  await f.store.add({ title: "Idea from a private chat", details: "", column: "later", command: hex("4"), privateSource: true });
  const pubId = createHash("sha256").update("black4-product-roadmap-card:v1\0").update(card.id).digest("hex");
  const staffIdentity = Object.freeze({ generation: 9, staff: true });
  const bridge = {
    snapshot: () => staffIdentity,
    subscribe: () => () => {},
    supports: (name) => name !== "list_roadmap_items" && name !== "save_roadmap_item",
    SignInPrompt: () => ui.React.createElement("div", null, "Sign in"),
    async call(_id, name) {
      if (name === "read_product_roadmap") return {
        publication: { revision: f.relay.head.id, publishedAt: "2026-12-05T10:00:00.000Z" },
        cards: [{ id: pubId, title: card.title, details: card.details, column: "now", upvotes: 14, upvoted: false, shippedAt: null }],
      };
      if (name === "read_product_feedback") return {
        totalUntriaged: 1,
        more: false,
        reports: [{
          id: "33333333-3333-4333-8333-333333333333", receivedAt: "2026-12-04T08:00:00.000Z",
          title: "Analysts stuck editing MCP JSON", details: "Single button after verification would save hours.",
          reporter: "ops@acme.test", state: "new", kind: "feature", impact: "blocking", linkedCardId: pubId,
        }],
      };
      return {};
    },
  };
  const registeredPages = [];
  const ctx = {
    react: ui.React,
    effect(setup) { f._stopUi = setup(); },
    reflect: { get: (name) => name === "black4Roadmap" ? bridge : undefined },
    relay: { snapshot: () => ({ origin: staffOrigin, viewer, scope: `${staffOrigin}:${viewer}`, session: f.session, status: "ready" }), subscribe: () => () => {} },
    pages: { register: (entry) => registeredPages.push(entry) },
    panels: { register() {} },
    conversation: {
      registerMessageAction() {},
      registerAccessory() {},
      ui: { Markdown: (props) => ui.React.createElement("div", null, props.content) },
    },
    navigation: { open: async () => ({ status: "opened" }) },
    agents: { addTool() {}, addInstructions() {}, snapshot: () => ({ running: [] }) },
  };
  apply(ctx);
  const Board = registeredPages[0].component;
  const draw = () => ui.expand(ui.React.createElement(Board, {}));
  draw();
  await settle();
  draw();
  await settle();
  let tree = draw();
  for (let i = 0; i < 50 && !/14 customers/.test(ui.text(tree)); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    tree = draw();
  }

  // Header status pill, synced Published pill, and Private capture badge.
  assert.match(ui.text(tree), /#roadmap · 2 cards/);
  assert.match(ui.text(tree), /Published/);
  assert.match(ui.text(tree), /Private capture/);

  // Filter pill "Needs title" isolates the private untitled capture.
  const needsTitleBtn = ui.findAll(tree, (n) => n.type === "button" && ui.text(n).trim() === "Needs title")[0];
  assert.ok(needsTitleBtn, "Needs title filter pill should render");
  needsTitleBtn.props.onClick();
  tree = draw();
  assert.match(ui.text(tree), /Idea from a private chat/);
  assert.doesNotMatch(ui.text(tree), /One-click MCP onboarding/);

  // Reset to All and open the published card inspector to verify demand strip + linked feedback.
  const allBtn = ui.findAll(tree, (n) => n.type === "button" && ui.text(n).trim() === "All")[0];
  allBtn.props.onClick();
  tree = draw();
  const cardBtn = ui.findAll(tree, (n) => n.type === "button" && ui.text(n).includes("One-click MCP onboarding"))[0];
  cardBtn.props.onClick();
  tree = draw();
  assert.match(ui.text(tree), /\+14 customer requests/);
  assert.match(ui.text(tree), /1 linked report/);
  assert.match(ui.text(tree), /Published to customers/);
  assert.match(ui.text(tree), /Linked customer feedback/);
  assert.match(ui.text(tree), /Analysts stuck editing MCP JSON/);
  assert.match(ui.text(tree), /Open thread →/);
  assert.match(ui.text(tree), /J\/K navigate/);
});

test("Roadmap never crashes when a community has no #roadmap channel (data.cards regression)", async (t) => {
  const { settle } = await import("./fakes.mjs");
  const f = fixture();
  const ui = createMiniReact();
  t.after(() => { ui.cleanup(); f._stopUi?.(); });
  f.channels.clear();
  f.channels.set(product.id, product); // No #roadmap channel at all
  f.session.channels.subscribeList = () => () => {};
  const registeredPages = [];
  const ctx = {
    react: ui.React,
    effect(setup) { f._stopUi = setup(); },
    reflect: { get: () => undefined },
    relay: { snapshot: () => ({ origin: "wss://meadowlark.communities.buzz.xyz", viewer, scope: `wss://meadowlark.communities.buzz.xyz:${viewer}`, session: f.session, status: "ready" }), subscribe: () => () => {} },
    pages: { register: (entry) => registeredPages.push(entry) },
    panels: { register() {} },
    conversation: { registerMessageAction() {}, registerAccessory() {} },
    agents: { addTool() {}, addInstructions() {}, snapshot: () => ({ running: [] }) },
  };
  apply(ctx);
  const Board = registeredPages[0].component;
  const draw = () => ui.expand(ui.React.createElement(Board, {}));
  assert.doesNotThrow(() => draw());
  await settle();
  const tree = draw();
  assert.match(ui.text(tree), /Join #roadmap/);
});

test("Customer community opens its business roadmap beside Black 4 public roadmap, and staff sees all customers", async (t) => {
  const { settle } = await import("./fakes.mjs");
  const f = fixture();
  const ui = createMiniReact();
  t.after(() => { ui.cleanup(); f._stopUi?.(); });
  f.channels.clear();
  f.channels.set(product.id, product);
  f.session.channels.subscribeList = () => () => {};

  const meadowlarkOrigin = "wss://meadowlark.communities.buzz.xyz";
  const businesses = [
    { businessId: "business-meadowlark", name: "Meadowlark", status: "active", buzzCommunity: { host: "meadowlark.communities.buzz.xyz" } },
    { businessId: "business-northwind", name: "Northwind", status: "active", buzzCommunity: { host: "northwind.communities.buzz.xyz" } },
  ];
  const allItems = [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      businessId: "business-meadowlark",
      businessName: "Meadowlark",
      title: "Select CRM with leadership",
      details: "Decide between two finalists before Q2.",
      stage: "now",
      position: 0,
      kind: "decision",
      waitingOn: "customer",
      ownerName: "Jordan",
      workstream: "CRM",
      visibility: "shared",
      decisionOutcome: "",
      sourceUrl: null,
      linkedProductCardId: null,
      createdBy: "owner@meadowlark.test",
      createdByAgent: "Advisor",
      createdAt: "2026-12-08T10:00:00.000Z",
      updatedAt: "2026-12-08T10:00:00.000Z",
      completedAt: null,
      archivedAt: null,
    },
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      businessId: "business-northwind",
      businessName: "Northwind",
      title: "Unblock warehouse sync",
      details: "Grant read permissions on staging.",
      stage: "next",
      position: 0,
      kind: "blocker",
      waitingOn: "black4",
      ownerName: "",
      workstream: "Data",
      visibility: "internal",
      decisionOutcome: "",
      sourceUrl: null,
      linkedProductCardId: null,
      createdBy: "staff@black4.test",
      createdByAgent: null,
      createdAt: "2026-12-08T11:00:00.000Z",
      updatedAt: "2026-12-08T11:00:00.000Z",
      completedAt: null,
      archivedAt: null,
    },
  ];

  const makeBridge = (identity) => ({
    snapshot: () => identity,
    subscribe: () => () => {},
    supports: (name) => ["list_businesses", "list_roadmap_items", "save_roadmap_item", "read_product_roadmap", "vote_product_roadmap_card"].includes(name),
    SignInPrompt: () => ui.React.createElement("div", null, "Sign in"),
    async call(_id, name, args = {}) {
      if (name === "list_businesses") return { businesses: identity.staff ? businesses : [businesses[0]] };
      if (name === "list_roadmap_items") {
        const filtered = allItems.filter((item) => (!args.businessId || item.businessId === args.businessId) && (identity.staff || item.visibility === "shared"));
        return {
          items: filtered,
          total: filtered.length,
          hasMore: false,
          counts: {
            total: filtered.length,
            now: filtered.filter((i) => i.stage === "now").length,
            next: filtered.filter((i) => i.stage === "next").length,
            later: filtered.filter((i) => i.stage === "later").length,
            done: filtered.filter((i) => i.stage === "done").length,
            waitingOnBlack4: filtered.filter((i) => i.stage !== "done" && i.waitingOn === "black4").length,
            waitingOnCustomer: filtered.filter((i) => i.stage !== "done" && i.waitingOn === "customer").length,
            decisions: filtered.filter((i) => i.stage !== "done" && i.kind === "decision").length,
            blockers: filtered.filter((i) => i.stage !== "done" && i.kind === "blocker").length,
          },
        };
      }
      if (name === "read_product_roadmap") return { publication: { revision: hex("5"), publishedAt: "2026-12-08T12:00:00.000Z" }, cards: [] };
      return {};
    },
  });

  // 1) Customer in Meadowlark's community sees Meadowlark Roadmap + Black 4 public roadmap.
  const customerBridge = makeBridge(Object.freeze({ generation: 11, staff: false }));
  const customerPages = [];
  apply({
    react: ui.React,
    effect(setup) { f._stopUi = setup(); },
    reflect: { get: (name) => name === "black4Roadmap" ? customerBridge : undefined },
    relay: { snapshot: () => ({ origin: meadowlarkOrigin, viewer, scope: `${meadowlarkOrigin}:${viewer}`, session: f.session, status: "ready" }), subscribe: () => () => {} },
    pages: { register: (entry) => customerPages.push(entry) },
    panels: { register() {} },
    conversation: { registerMessageAction() {}, registerAccessory() {} },
    agents: { addTool() {}, addInstructions() {}, snapshot: () => ({ running: [] }) },
  });
  const waitForText = async (drawFn, uiInst, pattern) => {
    let tree = drawFn();
    for (let i = 0; i < 40 && !pattern.test(uiInst.text(tree)); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 15));
      await settle();
      tree = drawFn();
    }
    return tree;
  };
  const CustomerBoard = customerPages[0].component;
  const drawCustomer = () => ui.expand(ui.React.createElement(CustomerBoard, {}));
  const custTree = await waitForText(drawCustomer, ui, /Select CRM with leadership/);
  assert.match(ui.text(custTree), /Meadowlark Roadmap/);
  assert.match(ui.text(custTree), /Meadowlark roadmap/);
  assert.match(ui.text(custTree), /Black 4 public roadmap/);
  assert.match(ui.text(custTree), /Select CRM with leadership/);
  assert.match(ui.text(custTree), /Waiting on Meadowlark/);
  assert.doesNotMatch(ui.text(custTree), /Unblock warehouse sync/);

  // 2) Staff in Black 4's community sees Customer Roadmaps portfolio across both businesses.
  const ui2 = createMiniReact();
  t.after(() => ui2.cleanup());
  const staffOrigin = "wss://black4.communities.buzz.xyz";
  const staffBridge = makeBridge(Object.freeze({ generation: 12, staff: true }));
  const staffPages = [];
  let stopStaff;
  t.after(() => stopStaff?.());
  apply({
    react: ui2.React,
    effect(setup) { stopStaff = setup(); },
    reflect: { get: (name) => name === "black4Roadmap" ? staffBridge : undefined },
    relay: { snapshot: () => ({ origin: staffOrigin, viewer, scope: `${staffOrigin}:${viewer}`, session: f.session, status: "ready" }), subscribe: () => () => {} },
    pages: { register: (entry) => staffPages.push(entry) },
    panels: { register() {} },
    conversation: { registerMessageAction() {}, registerAccessory() {} },
    agents: { addTool() {}, addInstructions() {}, snapshot: () => ({ running: [] }) },
  });
  const StaffBoard = staffPages[0].component;
  const drawStaff = () => ui2.expand(ui2.React.createElement(StaffBoard, {}));
  const staffTree = await waitForText(drawStaff, ui2, /Unblock warehouse sync/);
  assert.match(ui2.text(staffTree), /Customer Roadmaps/);
  assert.match(ui2.text(staffTree), /Select CRM with leadership/);
  assert.match(ui2.text(staffTree), /Unblock warehouse sync/);
  assert.match(ui2.text(staffTree), /Northwind/);
  assert.match(ui2.text(staffTree), /Internal/);
});

test("Black 4 Core embeds Roadmap without colliding on any messageAction, instruction, page, panel, accessory, or tool ID", async (t) => {
  const core = await import("../plugins/black4/plugin.js");
  const ui = createMiniReact();
  const cleanups = [];
  t.after(() => {
    ui.cleanup();
    for (const stop of cleanups) { try { stop?.(); } catch {} }
  });
  const seen = {
    pages: new Set(),
    panels: new Set(),
    messageActions: new Set(),
    accessories: new Set(),
    instructions: new Set(),
    tools: new Set(),
  };
  const registerUnique = (bucket, id) => {
    assert.ok(typeof id === "string" && id.length > 0, `${bucket} id must be non-empty`);
    assert.equal(seen[bucket].has(id), false, `duplicate ${bucket} id "${id}" in ai.black4`);
    seen[bucket].add(id);
    return () => seen[bucket].delete(id);
  };
  const provided = new Map();
  const ctx = {
    pluginOwner: { id: "ai.black4", revision: "test" },
    react: ui.React,
    host: { request: async () => ({ status: 503, headers: {}, body: "" }) },
    relay: { snapshot: () => ({ status: "idle" }), subscribe: () => () => {} },
    browser: { available: () => false },
    settingsCards: { register: () => () => {} },
    pages: { register: (entry) => registerUnique("pages", entry.id) },
    panels: { register: (entry) => registerUnique("panels", entry.id) },
    conversation: {
      registerMessageAction: (entry) => registerUnique("messageActions", entry.id),
      registerAccessory: (entry) => registerUnique("accessories", entry.id),
      registerLink: () => () => {},
      registerTool: () => () => {},
    },
    agents: {
      addInstructions: (entry) => registerUnique("instructions", entry.id),
      addTool: (entry) => registerUnique("tools", entry.name),
      snapshot: () => ({ running: [] }),
      subscribe: () => () => {},
    },
    effect: (setup) => { const stop = setup(); if (typeof stop === "function") cleanups.push(stop); },
    on: () => () => {},
    provide: (name, value) => { provided.set(name, value); },
    reflect: { get: (name) => provided.get(name) },
    plugin: ({ apply: childApply }) => {
      childApply(ctx);
      return { dispose() {} };
    },
  };
  core.apply(ctx);
  assert.equal(seen.pages.has("board"), true, "ai.black4 should register Roadmap board page");
  assert.equal(seen.panels.has("board"), true, "ai.black4 should register Roadmap board panel");
  assert.equal(seen.messageActions.has("save-to-roadmap"), true);
  assert.equal(seen.messageActions.has("send-product-feedback"), true);
  assert.equal(seen.instructions.has("product-feedback"), true);
  assert.equal(seen.instructions.has("roadmap-capture"), true);
  assert.equal(seen.tools.has("roadmap_search"), true);
  assert.equal(seen.tools.has("roadmap_capture"), true);
});

test("readSessionRoster separates humans and agents, skips archived users, and reports unhydrated channel members", () => {
  const humanA = hex("1");
  const humanB = hex("2");
  const botKey = hex("3");
  const archivedKey = hex("4");
  const missingKey = hex("5");
  const profiles = new Map([
    [humanA, { name: "Alex", picture: "https://cdn.example/alex.png" }],
    [humanB, { displayName: "Morgan", name: "fallback", nameIsFallback: true }],
    [botKey, { name: "Helper Bot", isAgent: true, picture: "https://cdn.example/bot.png" }],
    [archivedKey, { name: "Former Member", archived: true }],
  ]);
  const session = {
    profiles: { snapshot: () => profiles },
    channels: {
      list: () => ({
        channels: [
          { id: "general", archived: false, members: [humanA, botKey, missingKey] },
          { id: "old", archived: true, members: [hex("6")] },
        ],
      }),
    },
  };
  const res = readSessionRoster(session, { viewer: humanA, label: "Meadowlark" });
  assert.deepEqual([...res.humans.keys()], [humanA, humanB]);
  assert.deepEqual([...res.agents.keys()], [botKey]);
  assert.equal(res.humans.get(humanA).name, "Alex");
  assert.equal(res.humans.get(humanA).isViewer, true);
  assert.equal(res.humans.get(humanA).picture, "https://cdn.example/alex.png");
  assert.equal(res.humans.get(humanB).name, "Morgan");
  assert.equal(res.humans.get(humanB).isViewer, false);
  assert.equal(res.agents.get(botKey).name, "Helper Bot");
  assert.equal(res.agents.get(botKey).isAgent, true);
  assert.equal(res.agents.get(botKey).picture, "https://cdn.example/bot.png");
  assert.deepEqual(res.missing, [missingKey]);
});

test("collectCommunityRoster merges customer and Black 4 humans and agents for dual co-assignment", () => {
  const viewerKey = hex("1");
  const custHuman = hex("2");
  const staffOnly = hex("3");
  const sharedStaff = hex("4");
  const custAgent = hex("8");
  const staffAgent = hex("9");
  const custProfiles = new Map([
    [viewerKey, { name: "Alex" }],
    [custHuman, { name: "Taylor", picture: "https://cdn.example/taylor.png" }],
    [sharedStaff, { name: "Jordan" }],
    [custAgent, { name: "Atlas", isAgent: true, picture: "https://cdn.example/atlas.png" }],
  ]);
  const staffProfiles = new Map([
    [viewerKey, { name: "Alex", picture: "https://cdn.example/alex.png" }],
    [sharedStaff, { name: "Jordan", picture: "https://cdn.example/jordan.png" }],
    [staffOnly, { name: "Casey" }],
    [staffAgent, { name: "Scout", isAgent: true }],
  ]);
  const custSession = { profiles: { snapshot: () => custProfiles } };
  const staffSession = { profiles: { snapshot: () => staffProfiles } };
  const communityReader = {
    snapshot: () => ({
      viewer: viewerKey,
      memberships: [{ id: "https://meadowlark.communities.buzz.xyz" }],
    }),
    retained: ({ communityOrigin }) => communityOrigin === "https://meadowlark.communities.buzz.xyz"
      ? { session: custSession }
      : null,
  };
  const collected = collectCommunityRoster({
    target: { session: staffSession, origin: "https://black4.communities.buzz.xyz", viewer: viewerKey },
    communityReader,
    targetBusiness: { id: "business-meadowlark", name: "Meadowlark", host: "meadowlark.communities.buzz.xyz" },
  });
  assert.deepEqual(collected.humans.map((p) => p.name), ["Alex", "Jordan", "Taylor", "Casey"]);
  assert.deepEqual(collected.agents.map((a) => a.name), ["Atlas", "Scout"]);
  assert.equal(collected.humans[0].isViewer, true);
  assert.equal(collected.humans[0].picture, "https://cdn.example/alex.png");
  assert.equal(collected.humans[1].picture, "https://cdn.example/jordan.png");
  assert.equal(collected.humans[3].staffOnly, true);
  assert.equal(collected.agents[0].staffOnly, undefined);
  assert.equal(collected.agents[1].staffOnly, true);

  const ownerOpts = buildAssigneeOptions(collected.humans, "", "", { emptyLabel: "No human owner" });
  assert.equal(ownerOpts.options[0].label, "No human owner");
  assert.equal(ownerOpts.options[1].label, "Alex (You)");
  assert.equal(ownerOpts.options[4].label, "Casey (Black 4)");
  // Resolving strips "(You)" / "(Black 4)" suffixes so clean display names are saved.
  assert.deepEqual(ownerOpts.resolve(viewerKey), { pubkey: viewerKey, name: "Alex" });
  assert.deepEqual(ownerOpts.resolve(staffOnly), { pubkey: staffOnly, name: "Casey" });
  assert.deepEqual(ownerOpts.resolve(""), { pubkey: "", name: "" });

  const agentOpts = buildAssigneeOptions(collected.agents, "", "", { emptyLabel: "No agent", fallbackPrefix: "Agent" });
  assert.equal(agentOpts.options[0].label, "No agent");
  assert.equal(agentOpts.options[1].label, "Atlas");
  assert.equal(agentOpts.options[2].label, "Scout (Black 4)");
  assert.deepEqual(agentOpts.resolve(staffAgent), { pubkey: staffAgent, name: "Scout" });

  // Preserves out-of-roster pubkey or legacy ownerName without clobbering.
  const outsideKey = hex("7");
  const preserved = buildAssigneeOptions(collected.humans, outsideKey, "Sam");
  assert.equal(preserved.value, outsideKey);
  assert.equal(preserved.options.some((o) => o.id === outsideKey && o.label === "Sam"), true);
  assert.deepEqual(preserved.resolve(outsideKey), { pubkey: outsideKey, name: "Sam" });

  const legacy = buildAssigneeOptions(collected.humans, "", "Legacy Exec");
  assert.equal(legacy.value, "__legacy__");
  assert.deepEqual(legacy.resolve("__legacy__"), { pubkey: "", name: "Legacy Exec" });

  // Both human owner and agent resolve live Buzz names + pictures independently on the same card.
  const card = { ownerPubkey: custHuman, ownerName: "Old Name", agentPubkey: custAgent, agentName: "Old Bot" };
  assert.deepEqual(resolveAssignee(card, collected.byPubkey, viewerKey), {
    pubkey: custHuman, name: "Taylor", picture: "https://cdn.example/taylor.png", isViewer: false,
  });
  assert.deepEqual(resolveAgentAssignee(card, collected.byPubkey), {
    pubkey: custAgent, name: "Atlas", picture: "https://cdn.example/atlas.png",
  });
  assert.deepEqual(resolveAssignee({ ownerPubkey: outsideKey, ownerName: "Sam" }, collected.byPubkey, viewerKey), {
    pubkey: outsideKey, name: "Sam", picture: undefined, isViewer: false,
  });
  assert.deepEqual(resolveAgentAssignee({ agentPubkey: outsideKey, agentName: "Helper" }, collected.byPubkey), {
    pubkey: outsideKey, name: "Helper", picture: undefined,
  });

  // Killed or removed agents gracefully fall off and become unassigned while keeping the human owner intact.
  const killedAgent = hex("f");
  const removedAgent = hex("e");
  const archivedProfiles = new Map([
    [custHuman, { name: "Taylor", picture: "https://cdn.example/taylor.png" }],
    [custAgent, { name: "Atlas", isAgent: true }],
    [killedAgent, { name: "Retired Bot", isAgent: true, archived: true }],
  ]);
  const liveRoster = collectCommunityRoster({
    target: {
      session: { profiles: { snapshot: () => archivedProfiles } },
      origin: "https://meadowlark.communities.buzz.xyz",
      viewer: custHuman,
    },
    targetBusiness: { id: "business-meadowlark", name: "Meadowlark", host: "meadowlark.communities.buzz.xyz" },
  });
  // Archived/killed agent falls off to null; human owner remains intact.
  const killedCard = { ownerPubkey: custHuman, ownerName: "Taylor", agentPubkey: killedAgent, agentName: "Retired Bot" };
  assert.equal(resolveAgentAssignee(killedCard, liveRoster, "meadowlark.communities.buzz.xyz"), null);
  assert.equal(resolveAssignee(killedCard, liveRoster, custHuman).name, "Taylor");
  // Completely removed agent (no longer in hydrated community profiles) also falls off to null.
  const removedCard = { ownerPubkey: custHuman, ownerName: "Taylor", agentPubkey: removedAgent, agentName: "Gone Bot" };
  assert.equal(resolveAgentAssignee(removedCard, liveRoster, "meadowlark.communities.buzz.xyz"), null);
  // Active agent still resolves normally.
  const activeCard = { ownerPubkey: custHuman, ownerName: "Taylor", agentPubkey: custAgent, agentName: "Atlas" };
  assert.equal(resolveAgentAssignee(activeCard, liveRoster, "meadowlark.communities.buzz.xyz").name, "Atlas");
  // Dropdown with dropMissing=true resets a dead/removed agent cleanly to "" ("No agent").
  const droppedOpts = buildAssigneeOptions(liveRoster.agents, "", "", { emptyLabel: "No agent", dropMissing: true });
  assert.equal(droppedOpts.value, "");
  assert.equal(droppedOpts.options.some((o) => o.id === killedAgent || o.id === removedAgent), false);
  // For an unopened customer community in staff portfolio view, cached agent name is preserved until hydrated.
  assert.equal(resolveAgentAssignee(removedCard, liveRoster, "northwind.communities.buzz.xyz").name, "Gone Bot");
});
