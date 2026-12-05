import assert from "node:assert/strict";
import test from "node:test";
import { fakeAuthKit, fakeMcp, freshPlugin, https, settle, until } from "./fakes.mjs";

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
    Component: class {},
  };
  const expand = (node, path = "root") => {
    if (!node || typeof node !== "object") return node;
    if (typeof node.type === "function") {
      const prevPath = currentPath;
      const prevIdx = hookIndex;
      currentPath = `${path}/${node.type.name || "fn"}:${node.props?.key ?? ""}`;
      hookIndex = 0;
      const rendered = node.type.prototype?.render ? new node.type(node.props ?? {}).render() : node.type(node.props ?? {});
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

async function startFeedbackApp(t, { kind = "customer", email = "alex@acme.example", includeFeedbackTool = true, submitHandler, relay, running = [] } = {}) {
  const plugin = await freshPlugin();
  const { apply, signInStore, parseFeedbackDraft } = plugin;
  const authkit = fakeAuthKit();
  const submitted = [];
  const mcp = fakeMcp(authkit, {
    answer: (message) => {
      if (message.method === "tools/list") {
        const tools = [
          { name: "whoami", inputSchema: { type: "object" } },
          { name: "review_queue", inputSchema: { type: "object" } },
        ];
        if (includeFeedbackTool) {
          tools.push(
            { name: "read_product_roadmap", inputSchema: { type: "object" }, _meta: { ui: { visibility: ["app"] } } },
            { name: "submit_product_feedback", inputSchema: { type: "object" }, _meta: { ui: { visibility: ["app"] } } },
          );
        }
        return { result: { tools } };
      }
      if (message.method === "tools/call" && message.params?.name === "whoami") {
        const data = { kind, email };
        return { result: { structuredContent: { data }, content: [{ type: "text", text: JSON.stringify(data) }] } };
      }
      if (message.method === "tools/call" && message.params?.name === "review_queue") {
        const data = { kind: "black4_review_queue", total: 0, listed: 0, truncated: false, reviews: [], blocked: [], stalled: [] };
        return { result: { structuredContent: { data }, content: [{ type: "text", text: JSON.stringify(data) }] } };
      }
      if (message.method === "tools/call" && message.params?.name === "submit_product_feedback") {
        submitted.push(message.params.arguments);
        if (submitHandler) return submitHandler(message.params.arguments);
        const data = { id: message.params.arguments.id, receivedAt: "2026-11-30T19:00:00.000Z" };
        return { result: { structuredContent: { data }, content: [{ type: "text", text: JSON.stringify(data) }] } };
      }
      return { result: {} };
    },
  });
  const net = https({ authkit, mcp });
  await signInStore.save(authkit.issue().refresh_token);

  const ui = createMiniReact();
  const messageActions = [];
  const instructions = [];
  const provided = new Map();
  const tools = new Map();
  const accessories = new Map();
  let settingsCard;
  let reviewsPage;
  let cleanup;
  const Dialog = ({ title, children }) => ui.React.createElement("dialog", { "aria-label": title }, children);

  const ctx = {
    react: ui.React,
    pluginOwner: { id: "ai.black4", revision: "test" },
    provide: (name, service) => provided.set(name, service),
    reflect: { get: (name) => (name === "ui" ? { Dialog } : undefined) },
    agents: {
      snapshot: () => ({ running }),
      addTool: (entry) => { tools.set(entry.name, entry); return () => tools.delete(entry.name); },
      addInstructions: (entry) => instructions.push(entry),
      register: () => {},
    },
    settingsCards: { register: (entry) => { settingsCard = entry; } },
    pages: { register: (entry) => { if (entry.id === "reviews") reviewsPage = entry; } },
    panels: { register: () => {} },
    conversation: {
      registerLink: () => {},
      registerLinkPreview: () => {},
      registerMessageAction: (entry) => messageActions.push(entry),
      registerAccessory: (entry) => accessories.set(entry.id, entry),
    },
    ...(relay ? { relay } : {}),
    browser: { available: false },
    effect: (fn) => { const off = fn(); if (off) cleanup = cleanup ? ((a, b) => () => { b(); a(); })(cleanup, off) : off; },
    host: { request: net.request },
  };

  apply(ctx);
  t.after(() => { ui.cleanup(); cleanup?.(); });
  await until(() => mcp.calls.some((call) => call.method === "tools/call" && call.params?.name === "whoami"), { what: "initial connection" });
  await settle();

  return {
    ui, submitted, messageActions, instructions, provided, settingsCard, reviewsPage, parseFeedbackDraft, plugin, tools, accessories,
  };
}

test("ai.black4 provides Send to Black 4 message action, draft prefill, idempotent retry, and customer agent instructions", async (t) => {
  let attempts = 0;
  const app = await startFeedbackApp(t, {
    kind: "customer",
    submitHandler: (args) => {
      attempts++;
      if (attempts === 1) {
        return { result: { isError: true, structuredContent: { error: { code: "temporary", message: "Try again in a moment." } }, content: [{ type: "text", text: "Try again in a moment." }] } };
      }
      const data = { id: args.id, receivedAt: "2026-11-30T19:00:00.000Z" };
      return { result: { structuredContent: { data }, content: [{ type: "text", text: JSON.stringify(data) }] } };
    },
  });

  // 1. Declares handlesFeedback on black4Roadmap bridge so black4.roadmap won't duplicate it.
  assert.equal(app.provided.get("black4Roadmap")?.handlesFeedback, true);

  // 2. Message action matching rules.
  const action = app.messageActions.find((entry) => entry.id === "send-product-feedback");
  assert.ok(action, "ai.black4 should register send-product-feedback message action");
  assert.equal(action.title, "Send to Black 4");
  assert.equal(action.matches({ content: "Add dark mode export", delivery: "seen" }), true);
  assert.equal(action.matches({ content: "   ", delivery: "seen" }), false);
  assert.equal(action.matches({ content: "Pending message", delivery: "pending" }), false);

  // 3. Ordinary message does not copy private chat text into the form; deliberate draft pre-fills it.
  assert.equal(app.parseFeedbackDraft("Just chatting about our Q4 forecast."), undefined);
  assert.deepEqual(
    app.parseFeedbackDraft("Black 4 feedback draft\nWeekly Slack digest\n\nSend a weekly summary of completed jobs to Slack."),
    { title: "Weekly Slack digest", details: "Send a weekly summary of completed jobs to Slack." },
  );

  const draftMessage = {
    content: "Black 4 feedback draft\nWeekly Slack digest\n\nSend a weekly summary of completed jobs to Slack.",
    delivery: "seen",
  };
  const ActionComponent = action.component;
  const draw = () => app.ui.expand(app.ui.React.createElement(ActionComponent, { message: draftMessage, close: () => {} }));
  let tree = draw();
  const titleInput = app.ui.findAll(tree, (n) => n.type === "input")[0];
  const detailsArea = app.ui.findAll(tree, (n) => n.type === "textarea")[0];
  assert.equal(titleInput.props.value, "Weekly Slack digest");
  assert.equal(detailsArea.props.value, "Send a weekly summary of completed jobs to Slack.");

  // 4. First submit fails transiently -> Retry send keeps the exact same idempotency ID and succeeds.
  const form = app.ui.findAll(tree, (n) => n.type === "form")[0];
  await form.props.onSubmit({ preventDefault() {} });
  tree = draw();
  assert.match(app.ui.text(tree), /Try again in a moment/);
  assert.match(app.ui.text(tree), /Retry send/);
  assert.equal(app.submitted.length, 1);

  const retryForm = app.ui.findAll(tree, (n) => n.type === "form")[0];
  await retryForm.props.onSubmit({ preventDefault() {} });
  tree = draw();
  assert.equal(app.submitted.length, 2);
  assert.equal(app.submitted[0].id, app.submitted[1].id, "retry must reuse the same idempotency UUID");
  assert.equal(app.submitted[1].title, "Weekly Slack digest");
  assert.match(app.ui.text(tree), /Black 4 received your feedback/);
  assert.match(app.ui.text(tree), new RegExp(`Report ${app.submitted[1].id}`));

  // 5. Customer agent instructions apply in customer communities only (not Black 4's community).
  const instr = app.instructions.find((entry) => entry.id === "product-feedback");
  assert.ok(instr, "ai.black4 should register product-feedback agent instructions");
  assert.equal(instr.when({ relay: "wss://acme.communities.buzz.xyz" }), true);
  assert.equal(instr.when({ relay: "wss://black4.communities.buzz.xyz" }), false);
  assert.equal(instr.when({ relay: "" }), false);

  // 6. Send to Black 4 button appears in both Settings → Black 4 and Reviews header.
  const settingsTree = app.ui.expand(app.ui.React.createElement(app.settingsCard.component, {}));
  assert.match(app.ui.text(settingsTree), /Product feedback/);
  assert.match(app.ui.text(settingsTree), /Send to Black 4/);

  const reviewsTree = app.ui.expand(app.ui.React.createElement(app.reviewsPage.component, {}));
  assert.match(app.ui.text(reviewsTree), /Send to Black 4/);
});

test("staff accounts do not receive customer feedback agent instructions, and missing tool hides Send to Black 4", async (t) => {
  const staffApp = await startFeedbackApp(t, { kind: "staff", email: "joey@black4.ai", includeFeedbackTool: true });
  const instr = staffApp.instructions.find((entry) => entry.id === "product-feedback");
  assert.equal(instr.when({ relay: "wss://acme.communities.buzz.xyz" }), false);

  const noToolApp = await startFeedbackApp(t, { kind: "customer", includeFeedbackTool: false });
  const action = noToolApp.messageActions.find((entry) => entry.id === "send-product-feedback");
  assert.equal(action.matches({ content: "Hello", delivery: "seen" }), false);
  const settingsTree = noToolApp.ui.expand(noToolApp.ui.React.createElement(noToolApp.settingsCard.component, {}));
  assert.doesNotMatch(noToolApp.ui.text(settingsTree), /Product feedback/);
});

const HEX = (char) => char.repeat(64);
const PERSON = HEX("a");
const AGENT = HEX("b");
const CHANNEL = "agents-build";
const ORIGIN = "wss://acme.communities.buzz.xyz";

function chatEvent(id, content, { from = PERSON, root, mentions = [], secondsAgo = 0, kind = 9 } = {}) {
  const created = Math.floor(Date.now() / 1000) - secondsAgo;
  return {
    id: HEX(id), kind, pubkey: from, created_at: created, content,
    tags: [["h", CHANNEL], ...(root ? [["e", root, "", "reply"]] : []), ...mentions.map((key) => ["p", key])],
  };
}

function fakeRelay(events) {
  const sendListeners = new Set();
  const liveListeners = new Set();
  const hooks = {
    send: (event) => {
      const afters = [...sendListeners].map((fn) => fn(event)).filter((r) => typeof r === "function");
      if (!afters.length) return undefined;
      return () => { for (const fn of afters) fn(); };
    },
    live: (event) => { for (const fn of liveListeners) fn(event); },
  };
  const matches = (event, filter) => filter.kinds.includes(event.kind)
    && filter["#h"].some((id) => event.tags.some(([name, value]) => name === "h" && value === id))
    && (!filter.ids || filter.ids.includes(event.id))
    && (!filter["#e"] || event.tags.some(([name, value]) => name === "e" && filter["#e"].includes(value)))
    && (!filter.top_level || !event.tags.some(([name]) => name === "e"))
    && (filter.until === undefined || event.created_at <= filter.until);
  const session = {
    async readRemote(filters) { return events.filter((event) => filters.some((filter) => matches(event, filter))); },
    subscribeLive(listener) { liveListeners.add(listener); return () => { liveListeners.delete(listener); }; },
    outbox: { observeSend(listener) { sendListeners.add(listener); return () => { sendListeners.delete(listener); }; } },
  };
  const relay = { snapshot: () => ({ status: "ready", session, viewer: PERSON, origin: ORIGIN }), subscribe: () => () => {} };
  return { relay, hooks, events };
}

const DRAFT = "Black 4 feedback draft\nOutlook connection fails during admin consent\n\nExpected: Outlook connects read-only.\nObserved: Microsoft stops at admin consent.";

test("typing “Send to Black 4” under a draft sends that draft once, with the person's sign-in, and shows the receipt", async (t) => {
  const root = chatEvent("1", "@Evo I need you to read my Outlook", { mentions: [AGENT], secondsAgo: 60 });
  const draft = chatEvent("2", DRAFT, { from: AGENT, root: root.id, secondsAgo: 30 });
  const command = chatEvent("3", "@Evo Send to Black 4", { root: root.id, mentions: [AGENT] });
  const fake = fakeRelay([root, draft, command]);
  const running = [{ key: "evo", owner: PERSON, relay: ORIGIN, pubkey: AGENT }];
  const app = await startFeedbackApp(t, { relay: fake.relay, running });
  const { feedbackCommandOf, feedbackReportId } = app.plugin;

  // Only the whole message is the command; talk about sending never is.
  for (const text of ["Send to Black 4", "send it to Black 4.", "@Evo please send that to black4", "ok, send to Black 4!", "Yes send the draft to Black 4"])
    assert.ok(feedbackCommandOf(chatEvent("4", text, { mentions: text.startsWith("@") ? [AGENT] : [] })), text);
  for (const text of ["Should I send it to Black 4?", "Don't send to Black 4", "I'll send to Black 4 later", "@Evo Send to Black 4"])
    assert.equal(feedbackCommandOf(chatEvent("4", text)), null, text);

  // The outbox reports the person's accepted message; their Buzz sends the draft above it.
  const after = fake.hooks.send(command);
  assert.equal(typeof after, "function");
  after();
  await until(() => app.submitted.length === 1, { what: "typed feedback sent" });
  const expectedId = await feedbackReportId(PERSON, draft.id);
  assert.match(expectedId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(app.submitted[0], {
    id: expectedId, title: "Outlook connection fails during admin consent",
    details: "Expected: Outlook connects read-only.\nObserved: Microsoft stops at admin consent.",
  });
  await settle();
  const receipt = app.accessories.get("typed-feedback-receipt");
  const shown = app.ui.text(app.ui.expand(app.ui.React.createElement(receipt.component, { message: command })));
  assert.match(shown, /Sent to Black 4 · Outlook connection fails during admin consent/);

  // The agent's tool confirms the same report instead of sending a second one.
  const tool = app.tools.get("black4_send_feedback_draft");
  assert.ok(tool, "offered while the account can send feedback");
  const answer = await tool.call({ key: "evo" }, { channel: CHANNEL }, { request_id: command.id });
  assert.match(answer, /^Sent to Black 4: Outlook connection fails during admin consent \(report /);
  assert.equal(app.submitted.length, 1);

  // The same command seen live (another device) is still one report.
  fake.hooks.live({ events: [command] });
  await settle();
  assert.equal(app.submitted.length, 1);

  // Someone else's agent, someone else's message, or a message that is not the command: refused.
  running.push({ key: "other", owner: HEX("c"), relay: ORIGIN, pubkey: HEX("d") });
  await assert.rejects(() => tool.call({ key: "other" }, { channel: CHANNEL }, { request_id: command.id }), /owner's Buzz/);
  await assert.rejects(() => tool.call({ key: "evo" }, { channel: CHANNEL }, { request_id: root.id }), /Send to Black 4/);
  const theirs = chatEvent("5", "Send to Black 4", { from: HEX("c"), root: root.id });
  fake.events.push(theirs);
  fake.hooks.send(theirs)?.();
  fake.hooks.live({ events: [theirs] });
  await settle();
  assert.equal(app.submitted.length, 1);
});

test("typed Send to Black 4 without a draft above it, or long after, sends nothing and says why", async (t) => {
  const root = chatEvent("1", "How do I connect Outlook?", { secondsAgo: 60 });
  const bare = chatEvent("2", "Send to Black 4", { root: root.id });
  const draft = chatEvent("3", DRAFT, { from: AGENT, root: HEX("9"), secondsAgo: 5000 });
  const stale = chatEvent("4", "send it to Black 4", { root: HEX("9"), secondsAgo: 4000 });
  const fake = fakeRelay([root, bare, draft, stale]);
  const app = await startFeedbackApp(t, { relay: fake.relay });
  const receipt = app.accessories.get("typed-feedback-receipt");
  const read = (message) => app.ui.text(app.ui.expand(app.ui.React.createElement(receipt.component, { message })));

  fake.hooks.send(bare)();
  await until(() => /no Black 4 feedback draft/.test(read(bare)), { what: "no-draft receipt" });
  fake.hooks.live({ events: [stale] });
  await until(() => /too old/.test(read(stale)), { what: "stale receipt" });
  assert.equal(app.submitted.length, 0);
});

test("typed Send to Black 4 while signed out keeps the draft for Review & send", async (t) => {
  const root = chatEvent("1", "@Evo help", { mentions: [AGENT], secondsAgo: 60 });
  const draft = chatEvent("2", DRAFT, { from: AGENT, root: root.id, secondsAgo: 30 });
  const command = chatEvent("3", "Send to Black 4", { root: root.id });
  const fake = fakeRelay([root, draft, command]);
  const app = await startFeedbackApp(t, { relay: fake.relay, includeFeedbackTool: false });
  assert.equal(app.tools.has("black4_send_feedback_draft"), false, "not offered when the account cannot send feedback");
  fake.hooks.send(command)();
  const receipt = app.accessories.get("typed-feedback-receipt");
  const read = () => app.ui.text(app.ui.expand(app.ui.React.createElement(receipt.component, { message: command })));
  await until(() => /unavailable for this account/.test(read()), { what: "unavailable receipt" });
  assert.match(read(), /Review & send/);
  assert.equal(app.submitted.length, 0);
});
