// Post-sign-in Welcome Screen in Black 4 Core (src/welcome/welcome.js):
// hero copy & company fallback, Reviews waiting link, OS-filtered AI
// subscription chips, Skip for now & dismiss persistence, starter prompt
// copy/navigation, and Black 4 → Settings re-entry. Fictional names only.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeAuthKit, fakeMcp, https, freshPlugin, settle, until } from "./fakes.mjs";

const {
  WELCOME_PAGE,
  WELCOME_STORAGE_KEY,
  WELCOME_SUBSCRIPTION_WHY,
  BLACK4_MARK,
  welcomePlatform,
  welcomeProviders,
  welcomeCompanyName,
  welcomeContextSummary,
  welcomeStarterPrompts,
  welcomeGeneralChannel,
  welcomeSubscriptionState,
  createWelcomeStore,
  welcomeContent,
  welcomePage,
} = await freshPlugin();

function fakeReact() {
  let cursor = 0;
  const states = [];
  const h = (type, props, ...children) => {
    const kids = children.flat();
    return { type, props: { ...(props ?? {}), children: kids }, children: kids };
  };
  const React = {
    Fragment: "fragment",
    createElement: h,
    useState: (initial) => {
      const idx = cursor++;
      if (!(idx in states)) states[idx] = typeof initial === "function" ? initial() : initial;
      return [states[idx], (next) => { states[idx] = typeof next === "function" ? next(states[idx]) : next; }];
    },
    useRef: (v) => ({ current: v }),
    useId: () => "id",
    useEffect: () => {},
    useLayoutEffect: () => {},
  };
  const expand = (node) => {
    if (!node || typeof node !== "object") return node;
    if (typeof node.type === "function") return expand(node.type(node.props));
    return { ...node, children: (node.children ?? []).map(expand) };
  };
  const text = (node) => (typeof node === "string" ? node : !node || typeof node !== "object" ? "" : (node.children ?? []).map(text).join(" "));
  const label = (node) => text(node).replace(/\s+/g, " ").trim();
  const find = (node, pred) => {
    if (!node || typeof node !== "object") return null;
    if (pred(node)) return node;
    for (const child of node.children ?? []) {
      const found = find(child, pred);
      if (found) return found;
    }
    return null;
  };
  const findAll = (node, pred, out = []) => {
    if (!node || typeof node !== "object") return out;
    if (pred(node)) out.push(node);
    for (const child of node.children ?? []) findAll(child, pred, out);
    return out;
  };
  const button = (node, exact) => find(node, (n) => n.type === "button" && label(n) === exact);
  const reset = () => { cursor = 0; };
  return { React, expand, label, find, findAll, button, reset };
}

function memoryStorage(t, { broken = false } = {}) {
  const map = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const storage = {
    getItem: (key) => { if (broken) throw new Error("SecurityError"); return map.has(key) ? map.get(key) : null; },
    setItem: (key, value) => { if (broken) throw new Error("SecurityError"); map.set(key, String(value)); },
    removeItem: (key) => { if (broken) throw new Error("SecurityError"); map.delete(key); },
  };
  if (t) {
    Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, "localStorage", previous);
      else delete globalThis.localStorage;
    });
  }
  return { map, storage };
}

// ---- pure helpers -----------------------------------------------------------

test("welcomePlatform and welcomeProviders filter Windows to Claude and ChatGPT, and keep all four on macOS/other", () => {
  assert.equal(welcomePlatform("Win32"), "windows");
  assert.equal(welcomePlatform("Windows"), "windows");
  assert.equal(welcomePlatform("MacIntel"), "other");
  assert.equal(welcomePlatform("macOS"), "other");
  assert.equal(welcomePlatform("Linux x86_64"), "other");
  assert.equal(welcomePlatform("Darwin"), "other");
  assert.equal(welcomePlatform(""), "other");

  assert.deepEqual(welcomeProviders("Win32"), ["Claude", "ChatGPT"]);
  assert.deepEqual(welcomeProviders("Windows"), ["Claude", "ChatGPT"]);
  assert.deepEqual(welcomeProviders("MacIntel"), ["Claude", "ChatGPT", "Gemini", "Grok"]);
  assert.deepEqual(welcomeProviders("Linux x86_64"), ["Claude", "ChatGPT", "Gemini", "Grok"]);
  assert.deepEqual(welcomeProviders("Darwin"), ["Claude", "ChatGPT", "Gemini", "Grok"]);
});

test("welcomeCompanyName picks one active business or community match, and falls back to null when ambiguous or absent", () => {
  const larkfield = { businessId: "biz_1", name: "Larkfield", buzzCommunity: { communityId: "relay:wss://larkfield.example.test/" } };
  const northwind = { businessId: "biz_2", name: "Northwind", buzzCommunity: { communityId: "relay:wss://northwind.example.test/" } };
  const retired = { businessId: "biz_3", name: "Old Co", status: "retired" };

  assert.equal(welcomeCompanyName({ businesses: [larkfield] }), "Larkfield");
  assert.equal(welcomeCompanyName({ businesses: [larkfield, retired] }), "Larkfield");
  assert.equal(welcomeCompanyName({ businesses: [larkfield, northwind], communityHost: "larkfield.example.test" }), "Larkfield");
  assert.equal(welcomeCompanyName({ businesses: [larkfield, northwind], communityHost: "elsewhere.example.test" }), null);
  assert.equal(welcomeCompanyName({ businesses: [larkfield, northwind] }), null);
  assert.equal(welcomeCompanyName({ businesses: [] }), null);
  assert.equal(welcomeCompanyName({ businesses: [], buzzSetup: { businessName: "Fictional Co" } }), "Fictional Co");
  assert.equal(welcomeCompanyName({ businesses: [], buzzSetup: { communityName: "Fictional Studio" } }), "Fictional Studio");
});

test("welcomeContextSummary shows real counts only when present, else calm fallback", () => {
  assert.equal(welcomeContextSummary({}), "Ready in your channels");
  assert.equal(welcomeContextSummary({ businesses: [{ businessId: "biz_1", name: "Larkfield" }] }), "Ready in your channels");
  assert.equal(
    welcomeContextSummary({ counts: { goalsCount: 2, contextDocsCount: 12, connectedToolsCount: 4 } }),
    "2 goals · 12 context docs · 4 connected tools",
  );
  assert.equal(
    welcomeContextSummary({ businesses: [{ businessId: "biz_1", name: "Larkfield", goalsCount: 1, contextDocsCount: 1, connectedToolsCount: 1 }] }),
    "1 goal · 1 context doc · 1 connected tool",
  );
});

test("welcomeStarterPrompts personalizes Reviews prompt when a single company is known", () => {
  const named = welcomeStarterPrompts("Larkfield");
  assert.deepEqual(named.map((p) => [p.category, p.prompt]), [
    ["REVIEWS", "What's waiting in Reviews for Larkfield right now?"],
    ["WEEKLY PULSE", "Summarize our active goals and what our agents ran this week."],
    ["DRAFT WORK", "Draft a quick update for the team based on our latest numbers."],
  ]);
  const fallback = welcomeStarterPrompts(null);
  assert.equal(fallback[0].prompt, "What's waiting in Reviews right now?");
});

test("welcomeGeneralChannel finds an active #general stream channel and ignores archived ones", () => {
  const snap = {
    session: {
      channels: {
        list: () => ({
          channels: [
            { id: "ch_old", name: "general", channelType: "stream", archived: true },
            { id: "ch_rand", name: "random", channelType: "stream", archived: false },
            { id: "ch_gen", name: "#General", channelType: "stream", archived: false },
          ],
        }),
      },
    },
  };
  assert.deepEqual(welcomeGeneralChannel(snap), { id: "ch_gen", name: "General" });
  assert.equal(welcomeGeneralChannel({ session: { channels: { list: () => ({ channels: [] }) } } }), null);
  assert.equal(welcomeGeneralChannel(null), null);
});

test("welcomeSubscriptionState detects connected Local Subscriptions vs installed vs available", () => {
  const installer = (status) => ({ getInstallationStatus: () => status });
  assert.equal(welcomeSubscriptionState([{ key: "ai.black4.subscriptions/claude" }], installer("installed")).status, "connected");
  assert.equal(welcomeSubscriptionState([], installer("installed")).status, "installed");
  assert.equal(welcomeSubscriptionState([], installer("absent")).status, "available");
});

test("createWelcomeStore persists dismiss and skip across restarts and tolerates blocked storage", () => {
  const { map, storage } = memoryStorage();
  const store1 = createWelcomeStore({ storage });
  assert.deepEqual(store1.read(), { dismissed: false, subscriptionSkipped: false });
  store1.skipSubscription();
  assert.deepEqual(store1.read(), { dismissed: false, subscriptionSkipped: true });
  store1.dismiss();
  assert.deepEqual(store1.read(), { dismissed: true, subscriptionSkipped: true });
  assert.ok(map.has(WELCOME_STORAGE_KEY));

  // Fresh store (simulated Buzz restart) reads persisted state.
  const store2 = createWelcomeStore({ storage });
  assert.deepEqual(store2.read(), { dismissed: true, subscriptionSkipped: true });
  store2.reopen();
  assert.deepEqual(store2.read(), { dismissed: false, subscriptionSkipped: true });

  // Blocked storage falls back cleanly to in-memory without throwing.
  const blocked = createWelcomeStore({ storage: memoryStorage(null, { broken: true }).storage });
  blocked.dismiss();
  assert.equal(blocked.read().dismissed, true);
});

// ---- component rendering & interactions -------------------------------------

test("welcomeContent renders post-sign-in hero, Reviews waiting count, macOS chips, starter prompts, and zero plugin jargon", () => {
  const { React, expand, label, findAll, button, reset } = fakeReact();
  const WelcomeContent = welcomeContent(React);
  const copied = [];
  let openedReviews = 0;
  let openedGeneral = 0;
  let connectedSub = 0;
  let skippedSub = 0;
  let finished = 0;

  const draw = (overrides = {}) => {
    reset();
    return expand({
      type: WelcomeContent,
      props: {
        account: { name: "Sarah Chen", email: "sarah@larkfield.example" },
        company: "Larkfield",
        waiting: 3,
        contextSummary: "Ready in your channels",
        platform: "MacIntel",
        subscription: { status: "available" },
        subscriptionSkipped: false,
        onOpenReviews: () => { openedReviews += 1; },
        onConnectSubscription: () => { connectedSub += 1; },
        onSkipSubscription: () => { skippedSub += 1; },
        onOpenGeneral: () => { openedGeneral += 1; },
        onFinish: () => { finished += 1; },
        onCopyPrompt: (text) => { copied.push(text); },
        ...overrides,
      },
      children: [],
    });
  };

  const tree = draw();
  const words = label(tree);
  assert.match(words, /Larkfield · Black 4/);
  assert.match(words, /You're in — Larkfield is ready in Buzz/);
  assert.match(words, /Signed in as Sarah Chen\. Everything your team and agents need is now right alongside your channels\./);
  assert.match(words, /Reviews & approvals/);
  assert.match(words, /Nothing touches your customers or live systems without your approval\./);
  assert.match(words, /Agents know Larkfield/);
  assert.match(words, /Ready in your channels/);
  assert.match(words, /Next step: Connect your AI subscription/);
  assert.ok(words.includes(WELCOME_SUBSCRIPTION_WHY));
  assert.match(words, /Recommended/);
  assert.match(words, /You can come back to this anytime in Black 4 → Settings\./);
  assert.doesNotMatch(words, /\bplugin\b/i, "zero plugin jargon in user-facing copy");

  // All 4 OS chips rendered on macOS.
  const chips = findAll(tree, (n) => n.props?.className === "buzz-value-chip-text").map((n) => label(n));
  for (const name of ["Claude", "ChatGPT", "Gemini", "Grok"]) {
    assert.ok(chips.includes(name), `${name} chip rendered on macOS`);
  }

  // Reviews waiting link opens Reviews.
  const reviewsBtn = button(tree, "3 waiting for review →");
  assert.ok(reviewsBtn, "shows waiting count link");
  reviewsBtn.props.onClick();
  assert.equal(openedReviews, 1);

  // Connect & Skip buttons wired.
  button(tree, "Connect your AI subscription").props.onClick();
  assert.equal(connectedSub, 1);
  button(tree, "Skip for now").props.onClick();
  assert.equal(skippedSub, 1);

  // Clicking first starter prompt copies exact prompt, opens #general, and updates feedback.
  const promptBtns = findAll(tree, (n) => n.type === "button" && label(n) === "Try in #general →");
  assert.equal(promptBtns.length, 3, "3 starter prompt buttons");
  promptBtns[0].props.onClick();
  assert.deepEqual(copied, ["What's waiting in Reviews for Larkfield right now?"]);
  assert.equal(openedGeneral, 1);
  const afterCopy = draw();
  assert.ok(button(afterCopy, "Copied — paste in #general"), "shows copied feedback");

  // Footer Open #general dismisses and opens #general.
  button(afterCopy, "Open #general →").props.onClick();
  assert.equal(finished, 1);
  assert.equal(openedGeneral, 2);
});

test("welcomeContent handles Windows OS chips, company fallback, connected subscription, and no-#general footer", () => {
  const { React, expand, label, findAll, button } = fakeReact();
  const WelcomeContent = welcomeContent(React);
  const tree = expand({
    type: WelcomeContent,
    props: {
      account: { email: "alex@fictional.example" },
      company: null,
      waiting: 0,
      platform: "Win32",
      subscription: { status: "connected" },
      onOpenReviews: () => {},
      onManageSubscription: () => {},
      onOpenGeneral: null,
      onFinish: () => {},
    },
    children: [],
  });
  const words = label(tree);
  assert.match(words, /Black 4 · Connected/);
  assert.match(words, /You're in — Black 4 is ready in Buzz/);
  assert.match(words, /Signed in as alex@fictional\.example\./);
  assert.match(words, /Agents know your business/);
  assert.ok(button(tree, "Open Reviews →"), "falls back to Open Reviews when 0 waiting");
  assert.ok(button(tree, "Continue to Reviews →"), "footer falls back to Continue to Reviews without #general");
  assert.equal(button(tree, "Skip for now"), null, "no Skip for now once connected");
  assert.ok(button(tree, "Manage subscription"), "connected subscription shows Manage subscription");

  const chips = findAll(tree, (n) => n.props?.className === "buzz-value-chip-text").map((n) => label(n));
  assert.ok(chips.includes("Claude") && chips.includes("ChatGPT"), "Claude and ChatGPT chips on Windows");
  assert.equal(chips.includes("Gemini"), false, "no Gemini chip on Windows");
  assert.equal(chips.includes("Grok"), false, "no Grok chip on Windows");
  assert.ok(chips.includes("Connected"), "calm Connected badge when Local Subscriptions is active");
  assert.equal(chips.includes("Recommended"), false);
});

// ---- full plugin integration (sign-in -> Welcome -> Skip / Dismiss / Reopen) ----

test("full plugin flow: post-sign-in Welcome renders with company & Reviews count, persists dismiss, and reopens from Settings", async (t) => {
  const { map: device } = memoryStorage(t);
  const { apply } = await freshPlugin();
  const authkit = fakeAuthKit({ interval: 0.02 });
  const VIEWER = "a".repeat(64);
  const ORIGIN = "wss://larkfield.example.test/";
  const opened = [];
  const installed = [];

  const mcp = fakeMcp(authkit, {
    answer: (message) => {
      if (message.method === "tools/list") {
        return {
          result: {
            tools: [
              { name: "whoami", inputSchema: { type: "object" } },
              { name: "list_businesses", inputSchema: { type: "object" } },
              { name: "review_queue", inputSchema: { type: "object" } },
              { name: "call_tool", inputSchema: { type: "object" } },
            ],
          },
        };
      }
      if (message.params?.name === "whoami") {
        return { result: { content: [{ type: "text", text: JSON.stringify({ data: { kind: "customer", email: "sarah@larkfield.example", name: "Sarah Chen" } }) }] } };
      }
      if (message.params?.name === "list_businesses") {
        return { result: { content: [{ type: "text", text: JSON.stringify({ data: { businesses: [{ businessId: "biz_lark", name: "Larkfield", buzzCommunity: { communityId: `relay:${ORIGIN}` } }] } }) }] } };
      }
      if (message.params?.name === "review_queue") {
        return { result: { content: [{ type: "text", text: JSON.stringify({ kind: "black4_review_queue", total: 2, reviews: [] }) }] } };
      }
      return { result: { content: [{ type: "text", text: "{}" }] } };
    },
  });
  const net = https({ authkit, mcp });
  const nav = { open: async (target) => { opened.push(target); return { status: "opened" }; } };
  const installer = {
    getInstallationStatus: () => "absent",
    getInstallationSource: () => "git",
    requestInstall: async (source) => { installed.push(source); return "installed"; },
  };
  const h = (type, props, ...children) => { const kids = children.flat(); return { type, props: { ...(props ?? {}), children: kids }, children: kids }; };
  const expand = (node) => {
    if (!node || typeof node !== "object") return node;
    if (typeof node.type === "function") return expand(node.type.prototype?.render ? new node.type(node.props).render() : node.type(node.props));
    return { ...node, children: (node.children ?? []).map(expand) };
  };
  const textOf = (node) => (node == null || node === false ? "" : typeof node !== "object" ? String(node) : (node.children ?? []).map(textOf).join(" "));
  const findBtn = (node, exact) => {
    if (!node || typeof node !== "object") return null;
    if (node.type === "button" && textOf(node).replace(/\s+/g, " ").trim() === exact) return node;
    for (const child of node.children ?? []) { const found = findBtn(child, exact); if (found) return found; }
    return null;
  };

  let card;
  const pages = {};
  const cleanups = [];
  apply({
    pluginOwner: { id: "ai.black4", revision: "rev-welcome-test" },
    react: {
      Fragment: "fragment",
      createElement: h,
      useState: (v) => [typeof v === "function" ? v() : v, () => {}],
      useEffect: () => {},
      useLayoutEffect: () => {},
      useRef: (v) => ({ current: v }),
      useId: () => "id",
      Component: class { constructor(props) { this.props = props; } },
    },
    agents: { snapshot: () => ({ running: [], agents: [] }), types: () => [], addTool: () => () => {}, register() {} },
    settingsCards: { register: (value) => { card = value; } },
    pages: { register: (value) => { pages[value.id] = value; } },
    panels: { register() {} },
    conversation: { registerLink() {}, registerLinkPreview() {}, registerAccessory() {}, registerMessageAction() {} },
    browser: { available: false },
    reflect: { get: (name) => (name === "navigation" ? nav : name === "pluginInstaller" ? installer : undefined) },
    relay: {
      snapshot: () => ({
        status: "ready",
        viewer: VIEWER,
        origin: ORIGIN,
        session: {
          channels: { list: () => ({ channels: [{ id: "ch_general", name: "general", channelType: "stream", archived: false }] }) },
        },
      }),
      subscribe: () => () => {},
    },
    effect: (fn) => { const off = fn(); if (off) cleanups.push(off); },
    host: { request: net.request },
  });
  t.after(() => { for (const off of cleanups.reverse()) off(); });

  await settle();
  assert.ok(pages[WELCOME_PAGE], "welcome page is registered");
  assert.equal(pages[WELCOME_PAGE].primary, false);
  assert.equal(pages[WELCOME_PAGE].icon, BLACK4_MARK);

  // Signed out: Welcome page shows Sign in.
  assert.ok(findBtn(expand(pages[WELCOME_PAGE].component()), "Sign in to Black 4"));

  // Sign in from Settings → Black 4.
  findBtn(expand(card.component()), "Sign in to Black 4").props.onClick();
  await until(() => /You're in — Larkfield is ready in Buzz/.test(textOf(expand(card.component()))), { what: "personalized post-sign-in Welcome" });
  await until(() => /2 waiting for review/.test(textOf(expand(card.component()))), { what: "Reviews waiting count" });

  // Welcome page renders full header + content.
  const pageTree = expand(pages[WELCOME_PAGE].component());
  const pageText = textOf(pageTree);
  assert.match(pageText, /BLACK 4/);
  assert.match(pageText, /Larkfield/);
  assert.match(pageText, /Signed in as Sarah Chen/);
  assert.ok(findBtn(pageTree, "2 waiting for review →"));

  // Connect your AI subscription triggers installer.requestInstall.
  findBtn(pageTree, "Connect your AI subscription").props.onClick();
  await settle();
  assert.equal(installed.length, 1);
  assert.equal(installed[0].path, "plugins/subscriptions");

  // Skip for now persists subscriptionSkipped.
  findBtn(expand(card.component()), "Skip for now").props.onClick();
  assert.equal(JSON.parse(device.get(WELCOME_STORAGE_KEY)).subscriptionSkipped, true);
  assert.equal(findBtn(expand(card.component()), "Skip for now"), null);

  // Footer Open #general → dismisses welcome cleanly and opens #general.
  findBtn(expand(card.component()), "Open #general →").props.onClick();
  assert.equal(JSON.parse(device.get(WELCOME_STORAGE_KEY)).dismissed, true);
  assert.doesNotMatch(textOf(expand(card.component())), /You're in — Larkfield is ready in Buzz/, "dismissed welcome no longer shows inline in Settings");
  const generalOpen = opened.find((target) => target.kind === "conversation" && target.channelId === "ch_general");
  assert.ok(generalOpen, "opened #general via Buzz navigation");
  assert.deepEqual(generalOpen.scope, { viewer: VIEWER, communityOrigin: ORIGIN });

  // Settings → Welcome guide → Show welcome reopens the Welcome page anytime.
  findBtn(expand(card.component()), "Show welcome").props.onClick();
  assert.ok(opened.some((target) => target.kind === "page" && target.pageId === WELCOME_PAGE), "Show welcome opens the Welcome page");
});
