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

async function startFeedbackApp(t, { kind = "customer", email = "alex@acme.example", includeFeedbackTool = true, submitHandler } = {}) {
  const { apply, signInStore, parseFeedbackDraft } = await freshPlugin();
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
      snapshot: () => ({ running: [] }),
      addTool: () => () => {},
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
      registerAccessory: () => {},
    },
    browser: { available: false },
    effect: (fn) => { const off = fn(); if (off) cleanup = cleanup ? ((a, b) => () => { b(); a(); })(cleanup, off) : off; },
    host: { request: net.request },
  };

  apply(ctx);
  t.after(() => { ui.cleanup(); cleanup?.(); });
  await until(() => mcp.calls.some((call) => call.method === "tools/call" && call.params?.name === "whoami"), { what: "initial connection" });
  await settle();

  return {
    ui, submitted, messageActions, instructions, provided, settingsCard, reviewsPage, parseFeedbackDraft,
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
