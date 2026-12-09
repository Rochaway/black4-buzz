// Reviews end to end: the plugin as Buzz starts it, over fake AuthKit and a
// fake Black 4 MCP that serves the review card's tokens, previews, conflicts
// and answers that never come. A decision reaches decide_review_item only
// after a person's click and its Undo window, once, with its own token.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeAuthKit, fakeMcp, fakeReviews, https, freshPlugin, settle } from "./fakes.mjs";

const LINK = "https://app.black4.ai/r/rv_bakery?v=1&item=hero"; // no business: as agents post them
const PRESENTED_LINK = `${LINK}&card=1`;

async function app(t, options = {}) {
  const { apply, signInStore } = await freshPlugin();
  const reviews = fakeReviews(options.reviews);
  const authkit = fakeAuthKit();
  const mcp = fakeMcp(authkit, { answer: reviews.answer((message) => message.params?.name === "whoami"
    ? { result: { content: [{ type: "text", text: '{"kind":"staff","email":"operator@example.test"}' }] } }
    : options.tool?.(message) ?? { result: {} }) });
  const net = https({ authkit, mcp });
  await signInStore.save(authkit.issue().refresh_token);
  const registered = {};
  const tools = new Map();
  const cleanups = [];
  const effects = [];
  const h = (type, props, ...children) => { const kids = children.flat(); return { type, props: { ...(props ?? {}), children: kids }, children: kids }; };
  // Effects run as each render happens; their cleanups at the end.
  const hookStore = new Map();
  let activeSlot = null;
  let hookIndex = 0;
  const React = {
    createElement: h, Fragment: "fragment", Component: class { constructor(props) { this.props = props; } },
    useState: (v) => {
      if (!options.stateful || !activeSlot) return [typeof v === "function" ? v() : v, () => {}];
      const slot = activeSlot;
      const idx = hookIndex++;
      if (!slot.has(idx)) slot.set(idx, typeof v === "function" ? v() : v);
      return [slot.get(idx), (next) => { slot.set(idx, typeof next === "function" ? next(slot.get(idx)) : next); }];
    },
    useRef: (v) => {
      if (!options.stateful || !activeSlot) return { current: v };
      const idx = hookIndex++;
      if (!activeSlot.has(idx)) activeSlot.set(idx, { current: v });
      return activeSlot.get(idx);
    },
    useId: () => "id",
    useLayoutEffect: () => {},
    useEffect: (fn, deps) => {
      if (options.stateful && activeSlot) {
        const idx = hookIndex++;
        const prev = activeSlot.get(idx);
        const same = prev && Array.isArray(deps) && Array.isArray(prev.deps)
          && deps.length === prev.deps.length && deps.every((d, i) => Object.is(d, prev.deps[i]));
        if (same) return;
        if (typeof prev?.off === "function") prev.off();
        const off = fn();
        activeSlot.set(idx, { deps, off });
        if (typeof off === "function") effects.push(off);
        return;
      }
      const off = fn();
      if (typeof off === "function") effects.push(off);
    },
  };
  apply({
    react: React,
    agents: { snapshot: () => ({ running: [] }), addTool: (tool) => { tools.set(tool.name, tool); return () => tools.delete(tool.name); }, register() {} },
    settingsCards: { register() {} }, pages: { register: (value) => { if (value.id === "reviews") registered.page = value; } }, panels: { register: (value) => { registered.panel = value; } },
    conversation: {
      registerLink: (value) => { if (value.id === "review-link") registered.link = value; },
      registerLinkPreview: (value) => { registered[value.id] = value; },
      ...(options.legacyConversation ? {} : { registerAccessory: (value) => { if (value.id === "review-decisions") registered.accessory = value; } }),
    },
    browser: options.browser ?? { available: false },
    ...(options.navigation ? { reflect: { get: (name) => (name === "navigation" ? options.navigation : undefined) } } : {}),
    ...(options.relay ? { relay: options.relay } : {}),
    effect: (fn) => { const off = fn(); if (off) cleanups.push(off); },
    host: { request: net.request },
  });
  // Real timers back first, so stopping the plugin clears its real poll.
  t.after(() => { t.mock.timers.reset(); for (const off of effects.splice(0)) { try { off(); } catch {} } for (const off of cleanups.reverse()) off(); });
  await settle();
  const expand = (node, path = "root") => {
    if (!node || typeof node !== "object") return node;
    if (typeof node.type === "function" && node.type.prototype?.render) { const instance = new node.type(node.props); instance.state ??= {}; return expand(instance.render(), `${path}/C`); }
    if (typeof node.type === "function") {
      const key = `${path}/${node.type.name || "fn"}:${node.props?.key ?? ""}`;
      if (!hookStore.has(key)) hookStore.set(key, new Map());
      const prevSlot = activeSlot;
      const prevIdx = hookIndex;
      activeSlot = hookStore.get(key);
      hookIndex = 0;
      let rendered;
      try { rendered = node.type(node.props); } finally { activeSlot = prevSlot; hookIndex = prevIdx; }
      return expand(rendered, key);
    }
    return { ...node, children: (node.children ?? []).map((child, idx) => expand(child, `${path}/${idx}`)) };
  };
  const find = (node, test) => {
    if (!node || typeof node !== "object") return null;
    if (test(node)) return node;
    for (const child of node.children ?? []) { const found = find(child, test); if (found) return found; }
    return null;
  };
  const text = (node) => typeof node === "string" ? node : !node || typeof node !== "object" ? "" : (node.children ?? []).map(text).join(" ");
  const label = (node) => text(node).replace(/\s+/g, " ").trim();
  const panel = (target = LINK) => expand(registered.panel.component({ target }));
  const page = () => expand({ type: registered.page.component, props: {}, children: [] });
  const button = (view, words) => find(view, (node) => node.type === "button" && label(node) === words);
  /** The panel once its review is read (the first render asks; the next shows it). */
  const shown = async (target) => { panel(target); await settle(); return panel(target); };
  return { reviews, mcp, tools, registered, panel, page, shown, button, find, label, text, expand };
}
const decided = (a) => a.reviews.calls.filter((call) => call.name === "decide_review_item");

test("a live artifact fits the panel body above the separate decision bar", async (t) => {
  const a = await app(t, {
    reviews: { preview: { url: "https://content.example.test/v/preview/menu.html", contentType: "text/html" } },
    browser: { available: true, View: () => ({ type: "browser-view" }) },
  });
  const view = await a.shown();
  const frame = a.find(view, (node) => node.children?.some((child) => child?.props?.["aria-label"] === "Decision"));
  const [, body, bar] = frame.children;
  assert.ok(a.find(body, (node) => node.type === "browser-view"));
  assert.equal(body.props.style.overflowY, "hidden");
  const article = a.find(body, (node) => node.type === "article");
  assert.match(article.props.style.gridTemplateRows, /minmax\(0, 1fr\)/);
  assert.equal(a.find(article, (node) => node.type === "figure").props.style.minHeight, 0);
  assert.ok(a.button(bar, "Approve"));
  assert.ok(a.button(bar, "Ask for changes"));
  assert.ok(a.button(bar, "Reject"));
});

test("initialize declares the MCP Apps extension, so Black 4 may issue decision tokens", async (t) => {
  const a = await app(t);
  const init = a.mcp.calls.find((call) => call.method === "initialize");
  assert.ok(init.params.capabilities.extensions["io.modelcontextprotocol/ui"], "MCP Apps declared");
  assert.equal(a.tools.has("black4_decide_review_item"), false, "the app-only tool is never offered to agents");
  assert.ok(a.tools.has("black4_open_review"));
});

test("a link without its business opens natively; Approve waits 8 s for Undo, then sends once with its own token", async (t) => {
  const a = await app(t);
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.now() });
  let view = await a.shown();
  // The badge's own queue read already placed this review: no lookup needed.
  assert.equal(a.reviews.calls.find((call) => call.name === "open_review").args.businessId, "business-crumb");
  assert.match(a.label(view), /Change the hero\?/);
  assert.doesNotMatch(JSON.stringify(view), /b4rd_|grant-secret/, "no token or grant on screen");
  a.button(view, "Approve").props.onClick();
  view = a.panel();
  assert.match(a.label(view), /Approving in 8 s/);
  assert.ok(a.button(view, "Undo"));
  t.mock.timers.tick(7900); await settle();
  assert.equal(decided(a).length, 0, "nothing before the Undo window ends");
  t.mock.timers.tick(200); await settle(); await settle();
  assert.equal(decided(a).length, 1, "sent once");
  const sent = decided(a)[0].args;
  assert.deepEqual({ ...sent, decisionToken: "…" }, { businessId: "business-crumb", assetId: "rv_bakery", version: 1, itemKey: "hero", verdict: "approved", decisionToken: "…" });
  assert.match(sent.decisionToken, /^b4rd_/);
  assert.match(a.label(a.panel()), /Approved by Sam Rivera · waiting to run/, "a receipt, and approval is not completion");
  t.mock.timers.tick(20000); await settle();
  assert.equal(decided(a).length, 1, "never twice");
});

test("Undo sends nothing, and Ask for changes needs words before it can be sent", async (t) => {
  const a = await app(t);
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.now() });
  const view = await a.shown();
  a.button(view, "Approve").props.onClick();
  a.button(a.panel(), "Undo").props.onClick();
  t.mock.timers.tick(10000); await settle();
  assert.equal(decided(a).length, 0, "Undo sent nothing");
  assert.ok(a.button(a.panel(), "Approve"), "back to the choice");
});

test("a conflict reads the review again and offers the new version; a hung answer is unknown until read again", async (t) => {
  const stale = await app(t, { reviews: { decide: ["stale_review"] } });
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.now() });
  stale.button(await stale.shown(), "Approve").props.onClick();
  t.mock.timers.tick(8100); await settle(); await settle();
  assert.match(stale.label(stale.panel()), /A newer version arrived/);
  assert.ok(stale.button(stale.panel(), "Load the new version"));
  t.mock.timers.reset();

  const hung = await app(t, { reviews: { decide: ["hang"] } });
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.now() });
  hung.button(await hung.shown(), "Approve").props.onClick();
  t.mock.timers.tick(8100); await settle();
  assert.match(hung.label(hung.panel()), /Saving/);
  t.mock.timers.tick(30100); await settle(); await settle(); await settle();
  // The server did record it: read again, the item's own decision settles the receipt.
  assert.match(hung.label(hung.panel()), /Approved by Sam Rivera/);
  assert.equal(decided(hung).length, 1, "not sent a second time");
});

test("without tokens on this connection: one quiet line and Retry, never the website", async (t) => {
  const a = await app(t, { reviews: { cardClient: false } });
  const view = await a.shown();
  assert.match(a.label(view), /Deciding isn't available on this connection yet\./);
  assert.ok(a.button(view, "Retry"));
  assert.equal(a.button(view, "Approve"), null);
  assert.doesNotMatch(JSON.stringify(view), /browser-view|app\.black4\.ai\/reviews|text-danger/);
});

test("the Goal filter: drawn only when the server counts goals; a goal is asked of the server, and stepping and counts follow its answer", async (t) => {
  const plain = await app(t);
  plain.page(); await settle();
  assert.equal(plain.find(plain.page(), (node) => node.props?.role === "combobox"), null, "an older queue: no goals, no filter, no empty dropdown");

  const SPRING = { path: "goals/spring-orders.md", title: "More spring orders" };
  const a = await app(t, { reviews: { goals: { hero: [SPRING], price: [] } } });
  a.page(); await settle(); await settle();
  let view = a.page();
  const picker = a.find(view, (node) => node.props?.role === "combobox");
  assert.ok(picker, "the Goal filter");
  assert.equal(picker.props["aria-label"], "Goal");
  const options = [];
  (function walk(node) { if (!node || typeof node !== "object") return; if (node.props?.role === "option") options.push(node); for (const child of node.children ?? []) walk(child); })(view);
  assert.deepEqual(options.map((option) => a.label(option)), ["All goals", "More spring orders · 1", "No goal · 1"], "the server's counts");
  assert.match(a.label(view), /1 of 2/, "all goals: both decisions");
  const queueReads = () => a.reviews.calls.filter((call) => call.name === "review_queue").map((call) => call.args);
  options.find((option) => option.props["data-value"] === SPRING.path).props.onClick();
  a.page(); await settle(); await settle();
  assert.deepEqual(queueReads().at(-1), { goal: SPRING.path }, "the server filters: the queue is capped");
  view = a.page();
  assert.match(a.label(view), /1 of 1/, "the count is the filtered count");
  assert.match(a.label(view), /Change the hero\?/);
  assert.doesNotMatch(a.label(a.find(view, (node) => node.props?.role === "region")), /Change (the )?price/, "the list shows only that goal");
  const next = a.find(view, (node) => node.type === "button" && node.props["aria-label"] === "Next decision (J)");
  assert.ok(next.props.disabled || next.props["data-disabled"] !== undefined, "nothing after it within the goal: J has nowhere to go");
  assert.equal(a.find(view, (node) => node.props?.role === "combobox").props["aria-label"], "Goal", "the filter stays while working");
  const badge = a.expand({ type: a.registered.page.badge, props: {}, children: [] });
  assert.match(JSON.stringify(badge), /2 decisions waiting/, "the dock badge still counts the whole queue");
  options.find((option) => option.props["data-value"] === "none").props.onClick();
  a.page(); await settle(); await settle();
  assert.deepEqual(queueReads().at(-1), { goal: "none" });
  assert.match(a.label(a.page()), /Change the price\?/, "No goal: the other one, opened at once");
});

test("Review references stay clickable without rendering a decision card", async (t) => {
  const a = await app(t);
  const render = (content) => a.expand(a.registered.accessory.component({ message: { content } }));
  assert.ok(a.registered.link.matches(LINK));
  assert.equal(render(`For planning: [previous Review](${LINK}).`), null);
  assert.equal(render(`Reference: ${LINK}&card=0.`), null);
  assert.equal(render("https://example.test/r/rv_bakery?card=1"), null);
  assert.ok(render(`Ready for a decision: [Open Review](${PRESENTED_LINK}).`));
  const quiet = a.registered["review-reference"];
  assert.equal(quiet.matches(LINK), true);
  assert.equal(quiet.matches(PRESENTED_LINK), true, "the message accessory supplies the only card");
  assert.equal(quiet.matches("https://app.black4.ai/settings"), false);
  assert.equal(quiet.status(), "checking", "the host excludes quiet links from the preview fold count");
  assert.equal(quiet.component(), null);

  const older = await app(t, { legacyConversation: true });
  const preview = older.registered["review-preview"];
  assert.equal(preview.matches(LINK), false);
  assert.equal(preview.matches(PRESENTED_LINK), true);
  assert.ok(preview.order < older.registered["review-reference"].order, "the explicit card wins over the quiet preview on older Buzz");
});

test("the message card: 1-2 presented review links start expanded with inline Approve, Undo, Collapse, Full view, and deduplicated status", async (t) => {
  const SPRING = { path: "goals/spring-orders.md", title: "More spring orders" };
  const a = await app(t, {
    reviews: {
      goals: { hero: [SPRING], price: [] },
      preview: { url: "https://content.example.test/v/preview/menu.html", contentType: "text/html" },
    },
    browser: { available: true, View: () => ({ type: "browser-view" }) },
  });
  const [hero] = a.reviews.review.items;
  Object.assign(hero, { change: { method: "PUT", endpoint: "/admin/api/2025-01/pages/7.json", connector: "shopify", connection: "crumb-shop", lines: [], more: 0 } });
  const opened = [];
  const message = { content: `Two for you: ${PRESENTED_LINK} and https://app.black4.ai/r/rv_bakery?v=1&item=price&card=1, with ${LINK} for reference.` };
  const renderCard = () => a.expand(a.registered.accessory.component({ message, open: (url) => { opened.push(url); return true; } }));
  renderCard();
  await settle();
  await settle();
  let card = renderCard();
  const words = a.label(card);
  assert.match(words, /Crumb & Co/, "business name in header");
  assert.match(words, /Goal: More spring orders/, "goal chip in header");
  assert.match(words, /copy-bot · Mira/, "maker byline in header");
  assert.match(words, /Asked by Weekly refresh/, "origin in header");
  assert.match(words, /Updates Shopify/, "destination chip in header");
  assert.match(words, /Waiting for you/, "live state badge in header");
  assert.match(words, /Change the hero\?/, "first review headline");
  assert.match(words, /Change the price\?/, "second review headline");
  assert.ok(a.find(card, (node) => node.type === "h2" && a.label(node) === "Change the hero?"), "bold h2 headline");
  assert.ok(a.find(card, (node) => node.type === "img" && /^data:image\//.test(String(node.props?.src ?? ""))), "inline hero capture image");
  assert.equal(a.find(card, (node) => node.type === "browser-view"), null, "never mounts native browser overlay inside scrolling chat");
  assert.doesNotMatch(JSON.stringify(card), /b4rd_|grant-secret/, "no decision token or grant URL on screen");
  assert.ok(a.button(card, "Collapse"), "expanded card offers inline Collapse");
  assert.ok(a.button(card, "Full view"), "Full view button opens full review");
  a.button(card, "Full view").props.onClick();
  assert.deepEqual(opened, [PRESENTED_LINK], "Full view falls back to side panel when navigation is absent");
  assert.ok(a.button(card, "Approve"), "inline Approve button");
  assert.ok(a.button(card, "Ask for changes"), "inline Ask for changes button");
  assert.ok(a.button(card, "Reject"), "inline Reject button");
  assert.equal(a.expand(a.registered.accessory.component({ message: { content: "no links here" }, open: () => true })), null);

  // Inline Approve + Undo + live post-approval status right inside chat (shown once, not duplicated in footer).
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.now() });
  a.button(card, "Approve").props.onClick();
  card = renderCard();
  assert.match(a.label(card), /Approving in 8 s/, "8 s Undo countdown inline");
  a.button(card, "Undo").props.onClick();
  t.mock.timers.tick(9000); await settle();
  assert.equal(decided(a).length, 0, "inline Undo cancels decision");

  card = renderCard();
  a.button(card, "Approve").props.onClick();
  t.mock.timers.tick(8100); await settle(); await settle();
  const afterApprove = a.label(renderCard());
  assert.equal(decided(a).length, 1, "inline Approve sends once with token");
  assert.equal(afterApprove.match(/Approved by Sam Rivera · waiting to run/g)?.length, 1, "live post-approval status shown once in header, not duplicated in footer");
});

test("the message card: 3+ links and already-decided reviews start collapsed, expand/collapse inline, and Full view opens the Reviews dock page", async (t) => {
  const navCalls = [];
  let navResult = { status: "opened" };
  const a = await app(t, {
    stateful: true,
    navigation: { open: (target) => { navCalls.push(target); return Promise.resolve(navResult); } },
  });
  // Add a third pending item to the review so one message can carry 3 distinct review links.
  const [hero] = a.reviews.review.items;
  Object.assign(hero, { change: { method: "PUT", endpoint: "/admin/api/2025-01/pages/7.json", connector: "shopify", connection: "crumb-shop", lines: [], more: 0 } });
  const footer = {
    ...hero,
    key: "footer",
    title: "Change footer",
    card: { ...hero.card, question: "Change the footer?" },
    change: null,
    reviewUrl: "https://app.black4.ai/r/rv_bakery?v=1&item=footer",
  };
  a.reviews.review.items.push(footer);
  const openedFallback = [];
  const threeLinks = {
    content: `Three reviews: ${PRESENTED_LINK} https://app.black4.ai/r/rv_bakery?v=1&item=price&card=1 https://app.black4.ai/r/rv_bakery?v=1&item=footer&card=1`,
  };
  const renderThree = () => a.expand(a.registered.accessory.component({ message: threeLinks, open: (url) => { openedFallback.push(url); return true; } }));
  renderThree();
  await settle();
  await settle();
  let view = renderThree();

  // All 3 cards start collapsed as compact strips: no inline Approve buttons yet.
  assert.equal(a.button(view, "Approve"), null, "3+ cards start collapsed without inline Approve bar");
  assert.equal(a.button(view, "Collapse"), null, "no Collapse button while collapsed");
  assert.ok(a.button(view, "Expand"), "collapsed card shows Expand");
  assert.ok(a.button(view, "Full view"), "collapsed card shows Full view");
  assert.match(a.label(view), /Change the hero\?/, "first question visible in collapsed strip");
  assert.match(a.label(view), /Crumb & Co · copy-bot · Mira · Updates Shopify/, "quiet context line in collapsed strip");
  assert.match(a.label(view), /Waiting for you/, "status badge in collapsed strip");

  // Full view navigates to the Reviews dock page directly for this review (without opening the side panel).
  a.button(view, "Full view").props.onClick();
  await settle();
  assert.equal(navCalls.length, 1, "Full view calls navigation.open");
  assert.deepEqual(navCalls[0], {
    version: 1,
    kind: "page",
    pluginId: "ai.black4",
    pageId: "reviews",
    route: { version: 1, params: { business: "business-crumb", asset: "rv_bakery", item: "hero" } },
  });
  assert.deepEqual(openedFallback, [], "side panel fallback not called when Reviews dock page opened");

  // If navigation.open declines, Full view falls back to the side panel.
  navResult = { status: "failed", reason: "unavailable" };
  a.button(view, "Full view").props.onClick();
  await settle();
  assert.deepEqual(openedFallback, [PRESENTED_LINK], "falls back to side panel if navigation.open declines");
  navResult = { status: "opened" };

  // Clicking Expand expands only that card inline into the full DecisionCard.
  a.button(view, "Expand").props.onClick();
  view = renderThree();
  assert.ok(a.find(view, (node) => node.type === "h2" && a.label(node) === "Change the hero?"), "expanded inline into DecisionCard");
  assert.ok(a.button(view, "Approve"), "inline Approve visible once expanded");
  assert.ok(a.button(view, "Collapse"), "Collapse button visible once expanded");
  assert.ok(a.button(view, "Expand"), "sibling cards remain collapsed");

  // Clicking Collapse returns it to the compact strip.
  a.button(view, "Collapse").props.onClick();
  view = renderThree();
  assert.equal(a.button(view, "Approve"), null, "back to collapsed strip after Collapse");

  // Clicking the collapsed row body itself also expands it inline.
  const rowButton = a.find(view, (node) => node.type === "button" && node.props?.["aria-label"] === "Expand Change the hero?");
  assert.ok(rowButton, "collapsed row body is clickable to expand");
  rowButton.props.onClick();
  view = renderThree();
  assert.ok(a.button(view, "Approve"), "row click expands inline");

  // A single already-decided review in chat history starts collapsed even when alone in a message.
  const b = await app(t, { stateful: true });
  Object.assign(b.reviews.review.items[0], {
    decidable: false,
    status: "decided",
    decision: { id: "dec_old", verdict: "approved", reviewer: "Sam Rivera", executionStatus: "completed", feedback: null },
  });
  const renderOneDecided = () => b.expand(b.registered.accessory.component({ message: { content: PRESENTED_LINK }, open: () => true }));
  renderOneDecided();
  await settle();
  await settle();
  let decidedView = renderOneDecided();
  assert.equal(b.button(decidedView, "Collapse"), null, "already-decided card starts collapsed");
  assert.ok(b.button(decidedView, "Expand"), "already-decided card can be expanded inline");
  assert.match(b.label(decidedView), /Approved by Sam Rivera · done/, "decided status badge shown on collapsed strip");
  b.button(decidedView, "Expand").props.onClick();
  decidedView = renderOneDecided();
  assert.ok(b.button(decidedView, "Collapse"), "already-decided card expands inline on click");
  assert.equal(b.label(decidedView).match(/Approved by Sam Rivera · done/g)?.length, 1, "decided status shown once in expanded header, not duplicated in footer");
});

test("the queue the badge polls carries each review's capture into the queue rows, from _meta", async (t) => {
  const a = await app(t);
  const queueView = () => a.expand(a.registered.panel.component({ target: "https://app.black4.ai/reviews" }));
  queueView();
  await settle(); await settle();
  const view = queueView();
  const picture = a.find(view, (node) => node.type === "img" && /^data:image\/png;base64,|^https:\/\//.test(String(node.props.src)));
  assert.ok(picture, "a row shows the review's capture");
  assert.ok(a.reviews.calls.some((call) => call.name === "get_review_file" && call.args.path === "_captures/menu-1440.jpg"), "read through the MCP");
  assert.match(String(picture.props.src), /^data:image\//, "the MCP read it, so the grant link itself is not what the row shows");
});

test("the open review shows its whole question, stake and action; the bar keeps its buttons; no stand-in stake", async (t) => {
  const a = await app(t);
  const stake = "Sets the plan for about $2,400 of promotion spend across both shops, which replaces the tune-up offer approved in the original review's October 19 to November 30 window and moves the Saturday clinics to Sundays.";
  const action = "Accept this document as feedback only. This does not authorize publication, campaign launches, spending, or changes to customer tools. Request changes to have the owning agent revise this document.";
  const question = "Accept the winter service report as the plan for the next six weeks of tune-up promotions across both shops, starting with the Sunday clinics?";
  const [hero, price] = a.reviews.review.items;
  Object.assign(hero, { action, card: { ...hero.card, question, stake: { kind: "money", text: stake } },
    madeBy: `gpt-6 · Wren via agent [nostr:${"cd".repeat(32)}]`,
    producer: { agent: "Wren", agentKey: null, model: "gpt-6", effort: null, app: "agent", person: "ops@example.test", verified: { person: true, agentKey: false } } });
  Object.assign(price, { card: null, action: "Accept these notes." });
  const view = await a.shown();
  const bar = a.find(view, (node) => node.props?.["aria-label"] === "Decision");
  const words = a.label(bar);
  assert.ok(words.includes(stake), "the whole stake");
  assert.ok(words.includes(action), "the whole action");
  for (const verdict of ["Approve", "Ask for changes", "Reject"]) assert.ok(a.button(bar, verdict), `${verdict} is in the bar`);
  // Nothing in the bar or the heading is cut to a line count or an ellipsis.
  const heading = a.find(view, (node) => node.type === "h2" && a.label(node) === question);
  assert.ok(heading, "the whole question");
  const styles = JSON.stringify([bar, heading]);
  assert.doesNotMatch(styles, /ellipsis|LineClamp|"nowrap"/);
  // A long status scrolls inside the bar instead of pushing the buttons off screen.
  const status = a.find(bar, (node) => node.props?.["aria-live"] === "polite");
  assert.equal(status.props.style.overflowY, "auto");
  assert.ok(status.props.style.maxBlockSize);
  // The byline names no "agent" app, and Details does not repeat the raw madeBy.
  assert.match(a.label(view), /gpt-6 · for ops@example\.test/);
  assert.doesNotMatch(a.label(view), /via agent|nostr:/);
  // An item with no stake and no facts gets no stake line, not the business name.
  const plain = await a.shown("https://app.black4.ai/r/rv_bakery?v=1&item=price");
  const plainBar = a.find(plain, (node) => node.props?.["aria-label"] === "Decision");
  assert.doesNotMatch(a.label(plainBar), /Crumb/);
  assert.ok(a.label(plainBar).includes("Accept these notes."));
});

test("an open decision says what approving writes to and which of the review's decisions it is", async (t) => {
  const a = await app(t);
  const [hero, price] = a.reviews.review.items;
  Object.assign(hero, { change: { method: "PUT", endpoint: "/admin/api/2025-01/pages/7.json", connector: "shopify", connection: "crumb-shop", lines: [], more: 0 } });
  Object.assign(price, { workType: "document_feedback" });
  let view = await a.shown();
  assert.match(a.label(view), /Updates Shopify/, "the system, from the pinned request");
  assert.ok(a.find(view, (node) => node.type === "img" && /^data:image\/svg\+xml;base64,/.test(node.props?.src ?? "")), "with Shopify's own mark beside it");
  assert.match(a.label(view), /Decision 1 of 2 in Winter menu/, "one review, two decisions: this is the first");
  view = await a.shown("https://app.black4.ai/r/rv_bakery?v=1&item=price");
  assert.match(a.label(view), /Writes nothing/, "feedback on a document writes nothing");
  assert.match(a.label(view), /Decision 2 of 2 in Winter menu/);
});

test("the Customer menu: every business the server counts, with its count; choosing one asks the server and opens its first decision", async (t) => {
  const businesses = [
    { businessId: "business-crumb", businessName: "Crumb & Co", decisions: 47 },
    { businessId: "business-dune", businessName: "Dune Kites", decisions: 9 },
  ];
  const a = await app(t, { reviews: { businesses } });
  a.page(); await settle(); await settle();
  const view = a.page();
  const picker = a.find(view, (node) => node.props?.role === "combobox" && node.props["aria-label"] === "Customer");
  assert.ok(picker, "the Customer menu, beside Goal");
  const options = [];
  (function walk(node) { if (!node || typeof node !== "object") return; if (node.props?.role === "option") options.push(node); for (const child of node.children ?? []) walk(child); })(view);
  assert.deepEqual(options.map((option) => a.label(option)).filter((words) => /customers|Crumb|Dune/.test(words)), ["All customers · 2", "Crumb & Co · 47", "Dune Kites · 9"],
    "the server's counts, including a business the capped list doesn't hold");
  options.find((option) => option.props["data-value"] === "business-crumb").props.onClick();
  a.page(); await settle(); await settle();
  assert.deepEqual(a.reviews.calls.filter((call) => call.name === "review_queue").map((call) => call.args).at(-1), { businessId: "business-crumb" }, "the server filters by business");
  assert.match(a.label(a.page()), /Change the hero\?/, "its first decision opens");
});

test("the page: its title drawn as Buzz's pages draw theirs, and the Customer and Goal menus kept above the scrolling list", async (t) => {
  const SPRING = { path: "goals/spring-orders.md", title: "More spring orders" };
  const a = await app(t, { reviews: { goals: { hero: [SPRING], price: [] }, businesses: [
    { businessId: "business-crumb", businessName: "Crumb & Co", decisions: 2 }, { businessId: "business-dune", businessName: "Dune Kites", decisions: 9 }] } });
  a.page(); await settle(); await settle();
  const view = a.page();
  const label = a.find(view, (node) => node.props?.className === "panel-header-label");
  assert.ok(label, "the page title sits in Buzz's panel-header-label, inset with its icon");
  assert.equal(a.label(label), "Reviews");
  const region = a.find(view, (node) => node.props?.role === "region" && node.props["aria-label"] === "Decisions waiting");
  const [pinned, scrolling] = region.children.filter(Boolean);
  assert.equal(scrolling.props.style.overflow, "auto", "the list scrolls");
  assert.notEqual(pinned.props.style?.overflow, "auto", "the menus don't scroll with it");
  const menus = (node) => { const out = []; (function walk(n) { if (!n || typeof n !== "object") return; if (n.props?.role === "combobox") out.push(n.props["aria-label"]); for (const c of n.children ?? []) walk(c); })(node); return out; };
  assert.deepEqual(menus(pinned), ["Customer", "Goal"]);
  assert.deepEqual(menus(scrolling), [], "and only once");
});

test("every Reviews header names the account and signs out in one click, as Settings does", async (t) => {
  const a = await app(t);
  await settle();
  let view = a.page();
  assert.match(a.label(view), /operator@example\.test/, "the page names who is signed in");
  const signOut = a.button(view, "Sign out");
  assert.ok(signOut, "Sign out sits in the page header");
  assert.match(signOut.props.title, /operator@example\.test/);
  // The side panel's queue has it too (no room for the address there).
  assert.ok(a.button(a.panel("https://app.black4.ai/reviews"), "Sign out"), "Sign out sits in the side panel's header");
  // A review opened straight into the side panel keeps it in its own header.
  assert.ok(a.button(await a.shown(), "Sign out"), "Sign out sits in a side-panel review's header");
  signOut.props.onClick();
  await settle(); await settle();
  view = a.page();
  assert.equal(a.button(view, "Sign out"), null, "gone once signed out");
  assert.ok(a.button(view, "Sign in to Black 4"), "Sign in in its place");
});

test("in a community recorded for one business, Reviews opens on that business; elsewhere it narrows nothing", async (t) => {
  const listeners = new Set();
  let origin = "wss://crumb.communities.example.test";
  const relay = { snapshot: () => ({ status: "ready", origin }), subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
  const businesses = { businesses: [
    { businessId: "business-crumb", name: "Crumb & Co", status: "active", buzzCommunity: { communityId: "relay:wss://crumb.communities.example.test/", name: "Crumb" } },
    { businessId: "business-a", name: "A", status: "active", buzzCommunity: { communityId: "relay:wss://shared.communities.example.test/", name: "Shared" } },
    { businessId: "business-b", name: "B", status: "active", buzzCommunity: { communityId: "relay:wss://shared.communities.example.test/", name: "Shared" } },
  ] };
  const tool = (message) => message.params?.name === "list_businesses" ? { result: { content: [{ type: "text", text: JSON.stringify({ data: businesses }) }] } } : null;
  const a = await app(t, { relay, tool });
  await settle(); await settle();
  const scoped = () => a.reviews.calls.filter((call) => call.name === "review_queue" && call.args?.businessId);
  a.page(); await settle();
  assert.deepEqual(scoped().map((call) => call.args.businessId), ["business-crumb"], "opens on the community's one business");

  // A community several businesses share narrows nothing: the filter goes back to every business.
  const before = scoped().length;
  origin = "wss://shared.communities.example.test";
  for (const fn of listeners) fn();
  await settle(); await settle();
  a.page(); await settle();
  assert.equal(scoped().length, before, "no business-scoped read in a shared community");
});

test("the side panel follows the open community too, and names a business with nothing waiting", async (t) => {
  let origin = "wss://crumb.communities.example.test";
  const listeners = new Set();
  const relay = { snapshot: () => ({ status: "ready", origin }), subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
  const businesses = { businesses: [
    { businessId: "business-crumb", name: "Crumb & Co", status: "active", buzzCommunity: { communityId: "relay:wss://crumb.communities.example.test/", name: "Crumb" } },
    { businessId: "business-quiet", name: "Quiet Bakery", status: "active", buzzCommunity: { communityId: "relay:wss://quiet.communities.example.test/", name: "Quiet" } },
  ] };
  const tool = (message) => message.params?.name === "list_businesses" ? { result: { content: [{ type: "text", text: JSON.stringify({ data: businesses }) }] } } : null;
  const a = await app(t, { relay, tool });
  await settle(); await settle();
  const scoped = () => a.reviews.calls.filter((call) => call.name === "review_queue" && call.args?.businessId).map((call) => call.args.businessId);
  a.panel("https://app.black4.ai/reviews"); await settle();
  assert.ok(scoped().includes("business-crumb"), "the channel's queue opens on the community's business");

  // A community whose one business has nothing waiting names it, not "this business".
  origin = "wss://quiet.communities.example.test";
  for (const fn of listeners) fn();
  await settle(); await settle();
  const page = a.page(); await settle();
  assert.match(a.label(a.page()), /Quiet Bakery/, "named from list_businesses");
  assert.doesNotMatch(a.label(page), /this business/);
});

test("a link opened while the community's business is still being looked up keeps what it opened", async (t) => {
  const relay = { snapshot: () => ({ status: "ready", origin: "wss://crumb.communities.example.test" }), subscribe: () => () => {} };
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const businesses = { businesses: [{ businessId: "business-crumb", name: "Crumb & Co", status: "active", buzzCommunity: { communityId: "relay:wss://crumb.communities.example.test/", name: "Crumb" } }] };
  const tool = (message) => message.params?.name === "list_businesses"
    ? gate.then(() => ({ result: { content: [{ type: "text", text: JSON.stringify({ data: businesses }) }] } })) : null;
  const a = await app(t, { relay, tool });
  await settle();
  // A sidebar row opens Reviews on another business before the answer arrives.
  a.expand({ type: a.registered.page.component, props: { navigation: { entryId: "e1", target: { route: { version: 1, params: { business: "business-other" } } } } }, children: [] });
  await settle();
  release(); await settle(); await settle();
  a.page(); await settle();
  const scoped = a.reviews.calls.filter((call) => call.name === "review_queue" && call.args?.businessId).map((call) => call.args.businessId);
  assert.ok(scoped.includes("business-other"), "the link's business is read");
  assert.ok(!scoped.includes("business-crumb"), "the late answer does not take it over");
});
