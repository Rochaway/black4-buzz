// Spec C ("How Agents Work" bundled guide), Spec D (clear agent setup summary),
// and Spec B ("Assigned to me" filter & scoped review alerts). Fictional data only.
import assert from "node:assert/strict";
import test from "node:test";
import { freshPlugin, settle } from "./fakes.mjs";

const {
  apply,
  AGENT_GUIDE_PAGE,
  AGENT_GUIDE_STEPS,
  AGENT_GUIDE_QUESTIONS,
  AGENT_GUIDE_GLYPH,
  AGENT_GUIDE_FLOW,
  AGENT_GUIDE_TABS,
  guideAgentRows,
  guideAgentSource,
  hostedAgentsStore,
  agentSetupSummary,
  agentSetupSummaryView,
  agentGuidePage,
  reviewAssigneeOf,
  reviewAssigneeLabel,
  reviewHasAssignees,
  reviewMatchesAssignee,
  reviewNotifyRelevant,
  reviewShown,
  reviewNews,
  reviewOrder,
  reviewData,
  reviewScreens,
  buzzUi,
  REVIEW_ASSIGNEE_ALL,
  REVIEW_ASSIGNEE_MINE,
  hardwareDefaults,
} = await freshPlugin();

function fakeReact(initialStates = []) {
  let cursor = 0;
  const states = [...initialStates];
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
  const text = (node) => typeof node === "string" ? node : !node || typeof node !== "object" ? "" : (node.children ?? []).map(text).join(" ");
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
  const reset = () => { cursor = 0; };
  return { React, expand, label, find, reset };
}

// ---- Spec C: Bundled "How Agents Work" Explainer Guide ----------------------

test("Spec C: How Agents Work is a bulb in the dock and explains agents in four steps and plain questions", async (t) => {
  const { React, expand, label, find } = fakeReact();
  const pages = [];
  const cleanups = [];
  apply({
    react: React,
    agents: { snapshot: () => ({ running: [] }), addTool: () => () => {}, register() {} },
    settingsCards: { register() {} },
    pages: { register: (entry) => pages.push(entry) },
    panels: { register() {} },
    conversation: { registerLink() {}, registerAccessory() {} },
    browser: { available: false },
    effect: (fn) => { const off = fn(); if (off) cleanups.push(off); },
    host: { request: async () => ({ status: 500, headers: {}, body: "{}" }) },
  });
  t.after(() => { for (const off of cleanups.reverse()) off(); });
  await settle();

  const guide = pages.find((entry) => entry.id === AGENT_GUIDE_PAGE);
  assert.ok(guide, "how-agents-work page is registered");
  assert.equal(guide.title, "How Agents Work");
  assert.equal(guide.primary, true);
  assert.equal(guide.placement, "dock");
  assert.equal(guide.layout, "workspace");
  // Its own icon, not a second Black 4 mark beside Black 4 team.
  assert.equal(AGENT_GUIDE_GLYPH, "bulb");
  assert.match(guide.icon, /^data:image\/svg\+xml,/);
  const team = pages.find((entry) => entry.id === "black4-agents");
  if (team) assert.notEqual(guide.icon, team.icon);
  assert.notEqual(guide.icon, pages.find((entry) => entry.icon?.startsWith("data:image/svg+xml;base64,"))?.icon);

  const tree = expand({ type: guide.component, props: {}, children: [] });
  const words = label(tree);
  assert.match(words, /What your agents do, and what they can't/);
  // The hero's flow: four agents from Buzz's packs, the Human gate, each step's words.
  assert.equal(AGENT_GUIDE_FLOW.length, 4);
  for (const stage of AGENT_GUIDE_FLOW) assert.ok(words.includes(stage.title) && words.includes(stage.detail), `flow step ${stage.title} is shown`);
  assert.ok(find(tree, (node) => node.props?.role === "img" && node.props["aria-label"] === "Human"), "the Human gate is drawn");
  assert.equal(new Set(AGENT_GUIDE_FLOW.map((stage) => stage.pack)).size, 4, "four different pack avatars");
  // The overview opens first: the four steps and their chips.
  assert.equal(AGENT_GUIDE_STEPS.length, 4);
  for (const step of AGENT_GUIDE_STEPS) {
    assert.ok(words.includes(step.eyebrow.split(" · ")[1]), `step ${step.eyebrow} is shown`);
    assert.ok(words.includes(step.title), `step ${step.title} is shown`);
  }
  assert.match(words, /01 .*02 .*03 .*04/);
  for (const audience of ["Only me", "Staff", "One business", "Anyone in channel"]) assert.ok(words.includes(audience), `${audience} is shown`);
  // One section at a time, under Buzz's tabs; questions and jargon wait for theirs.
  const tabs = AGENT_GUIDE_TABS.map((item) => find(tree, (node) => node.props?.role === "tab" && label(node) === item.label));
  assert.ok(tabs.every(Boolean), "Overview, Your agents, Common questions and Technical details are tabs");
  assert.equal(tabs[0].props["aria-selected"], true);
  assert.doesNotMatch(words, /Autonomous actions/);
  assert.doesNotMatch(words, /NIP-OA/);

  let openedReviews = 0;
  let openedSettings = 0;
  const { React: R2, expand: expand2, label: label2, find: find2, reset } = fakeReact();
  const Page = agentGuidePage(R2, {
    openReviews: () => { openedReviews += 1; },
    openSettings: () => { openedSettings += 1; },
    reviews: { use: () => 2 },
  });
  const first = expand2({ type: Page, props: {}, children: [] });
  const tab = (name) => find2(first, (node) => node.props?.role === "tab" && label2(node) === name);
  assert.match(label2(find2(first, (node) => node.type === "button" && /^Reviews/.test(label2(node)))), /Reviews 2/, "the header's Reviews carries the waiting count");
  tab("Common questions").props.onClick();
  reset();
  const questions = expand2({ type: Page, props: {}, children: [] });
  const asked = label2(questions);
  for (const item of AGENT_GUIDE_QUESTIONS) assert.ok(asked.includes(item.question), `question ${item.question} is shown`);
  assert.match(asked, /Autonomous actions/, "the first answer is open: the Review promise names its one exception");
  assert.doesNotMatch(asked, /Sam asks my agent something, whose access does it use\? Yours/, "the other answers wait to be opened");
  assert.doesNotMatch(asked, /You ask @mention/, "the overview's cards are gone");
  tab("Technical details").props.onClick();
  reset();
  const details = expand2({ type: Page, props: {}, children: [] });
  assert.match(label2(details), /NIP-OA attestation/);
  assert.ok(find2(details, (node) => node.type === "button" && label2(node) === "Technical details"), "Technical details is a disclosure");
  find2(first, (node) => node.type === "button" && /^Reviews/.test(label2(node)))?.props.onClick();
  find2(first, (node) => node.type === "button" && /^Check your Black 4 settings/.test(label2(node)))?.props.onClick();
  assert.equal(openedReviews, 1);
  assert.equal(openedSettings, 1);
});

// ---- "Your agents right now": real rows, never a sample -----------------------

const VIEWER = "a".repeat(64);
const PK = (c) => c.repeat(64);
const localAgents = [
  { pubkey: PK("1"), name: "Trend Scout", picture: "https://pictures.example/scout.png", owner: VIEWER, place: "here", type: "buzz/claude" },
  { pubkey: PK("2"), name: "Campaign Writer", owner: VIEWER, place: "hosted", type: "ai.black4/hardware" },
  { pubkey: PK("3"), name: "Storefront Ops", owner: VIEWER, place: "hosted", type: "ai.black4/hardware" },
  { pubkey: PK("4"), name: "Sam's agent", owner: PK("b"), place: "here", type: "buzz/claude" },
];
const hostedRows = [
  { pubkey: PK("2"), name: "Campaign Writer", machine: { id: "cloud-1", label: "Acme Cloud", kind: "cloud" }, respondTo: "anyone", access: "full", yours: true, createdBy: "pat@acme.example" },
  { pubkey: PK("3"), name: "Storefront Ops", machine: { id: "commerce", label: "Commerce Mac", kind: "hardware" }, respondTo: "business:biz_acme", access: "platform", yours: true, createdBy: "pat@acme.example" },
  { pubkey: PK("5"), name: "Mira's reporter", machine: { id: "commerce", label: "Commerce Mac", kind: "hardware" }, respondTo: "staff", access: "full", yours: false, createdBy: "mira@acme.example" },
];

test("Your agents: rows come from Buzz's snapshot and the hosts' list, risky rows first, with one way out", () => {
  const { rows, loading, error } = guideAgentRows({ local: localAgents, viewer: VIEWER, hosted: { status: "ready", rows: hostedRows }, businessRows: [{ id: "biz_acme", name: "Acme Bakery" }] });
  assert.deepEqual(rows.map((row) => row.name), ["Campaign Writer", "Storefront Ops", "Trend Scout"], "the viewer's agents only; the risky one first");
  assert.equal(loading, false);
  assert.equal(error, null);
  const [writer, ops, scout] = rows;
  assert.equal(writer.risky, true);
  assert.equal(writer.runsOn, "Cloud · 24/7");
  assert.equal(writer.audienceLabel, "Anyone in channel");
  assert.equal(writer.accessLabel, "Your full Black 4 seat");
  assert.equal(writer.summary, "Anyone in channel on your full seat");
  assert.equal(ops.risky, false);
  assert.equal(ops.audienceLabel, "Acme Bakery");
  assert.equal(ops.accessLabel, "One business only");
  assert.equal(ops.summary, "Team agent · Acme Bakery");
  assert.equal(scout.risky, false);
  assert.equal(scout.runsOn, "Local");
  assert.equal(scout.audienceLabel, "", "a local agent's audience is not on the snapshot, so it is not invented");
  assert.equal(scout.picture, "https://pictures.example/scout.png");
  // A staff audience on a full seat is risky too; a scoped agent with the same audience is not.
  assert.equal(guideAgentRows({ local: [], hosted: { status: "ready", rows: [{ ...hostedRows[2], yours: true }] } }).rows[0].risky, true);
  assert.equal(guideAgentRows({ local: [], hosted: { status: "ready", rows: [{ ...hostedRows[2], yours: true, access: "platform" }] } }).rows[0].risky, false);
  // Loading and failure are states, never fake rows.
  assert.equal(guideAgentRows({ local: [], hosted: { status: "loading", rows: [] } }).loading, true);
  assert.deepEqual(guideAgentRows({ local: [], hosted: { status: "loading", rows: [] } }).rows, []);
  assert.match(guideAgentRows({ local: localAgents, viewer: VIEWER, hosted: { status: "failed", rows: [], error: "Commerce Mac did not answer." } }).error, /Commerce Mac/);
});

test("Your agents: the page draws the real rows, flags the risky one with Open agent, and shows an empty state, a skeleton or a quiet note", async () => {
  const hosted = hostedAgentsStore();
  const agents = { snapshot: () => ({ agents: localAgents, running: [] }), subscribe: () => () => {} };
  const relay = { snapshot: () => ({ viewer: VIEWER }), subscribe: () => () => {} };
  let businessesRead = 0;
  const source = guideAgentSource({ agents, relay, hosted, businesses: async () => { businessesRead += 1; return [{ id: "biz_acme", name: "Acme Bakery" }]; } });
  hosted.use({ list: async () => hostedRows });
  await settle();
  source.refresh();
  await settle();
  assert.equal(businessesRead, 1);
  assert.equal(hosted.read().status, "ready");

  const opened = [];
  const draw = (src) => {
    const { React, expand, label, find, reset } = fakeReact(["agents"]);
    const Page = agentGuidePage(React, { openAgent: (pubkey) => opened.push(pubkey), source: src });
    const tree = expand({ type: Page, props: {}, children: [] });
    return { tree, words: label(tree), find, label, reset };
  };
  const { tree, words, find, label } = draw(source);
  assert.match(words, /Your agents right now/);
  assert.match(words, /Campaign Writer.*Storefront Ops.*Trend Scout/);
  assert.doesNotMatch(words, /Sam's agent|Mira's reporter/, "only the viewer's agents");
  assert.doesNotMatch(words, /Sample/i, "never a sample");
  assert.match(words, /Anyone in channel on your full seat/);
  assert.match(words, /Acme Bakery/);
  assert.match(words, /Set in Agents/, "a local agent's unknown audience says where it is set");
  const openButtons = [];
  const walk = (node) => { if (!node || typeof node !== "object") return; if (node.type === "button" && label(node) === "Open agent") openButtons.push(node); for (const child of node.children ?? []) walk(child); };
  walk(tree);
  assert.equal(openButtons.length, 1, "one action, on the risky row only");
  openButtons[0].props.onClick();
  assert.deepEqual(opened, [PK("2")]);
  assert.ok(find(tree, (node) => node.props?.title && /your access/.test(node.props.title)), "the risky audience is marked with a warning");
  assert.doesNotMatch(words, /Switch to/, "no audience is changed from this page");
  // No remote images of our own: pictures are the agents' own or Buzz's packs.
  const sources = [];
  const pics = (node) => { if (!node || typeof node !== "object") return; if ((node.type === "img" || node.type === "source" || node.type === "video") && node.props?.src) sources.push(node.props.src); if (node.props?.poster) sources.push(node.props.poster); for (const child of node.children ?? []) pics(child); };
  pics(tree);
  const { AVATARS } = buzzUi(fakeReact().React);
  const packs = new Set(AVATARS.flatMap((avatar) => [avatar.url, avatar.webm, avatar.hevc]));
  for (const src of sources) assert.ok(packs.has(src) || src === "https://pictures.example/scout.png", `${src} is a Buzz pack or the agent's own picture`);
  assert.ok(sources.some((src) => packs.has(src)), "the flow shows Buzz's pack avatars");

  // Nothing of the viewer's: an empty state with a way to Agents.
  const none = guideAgentSource({ agents: { snapshot: () => ({ agents: [] }), subscribe: () => () => {} }, relay, hosted: hostedAgentsStore() });
  const empty = draw(none);
  assert.match(empty.words, /No agents yet/);
  assert.ok(empty.find(empty.tree, (node) => node.type === "button" && empty.label(node) === "Open Agents"));
  // Hosts still answering: a skeleton, not rows.
  const slow = hostedAgentsStore();
  slow.use({ list: () => new Promise(() => {}) });
  const waiting = draw(guideAgentSource({ agents: { snapshot: () => ({ agents: [] }), subscribe: () => () => {} }, relay, hosted: slow }));
  assert.ok(waiting.find(waiting.tree, (node) => node.props?.["aria-busy"] === true), "a skeleton while hosts answer");
  assert.doesNotMatch(waiting.words, /No agents yet/);
  // Hosts failing: the rows Buzz knows, and a quiet note.
  const broken = hostedAgentsStore();
  broken.use({ list: async () => { throw new Error("Commerce Mac did not answer."); } });
  await settle();
  const failed = draw(guideAgentSource({ agents, relay, hosted: broken }));
  assert.match(failed.words, /Trend Scout/);
  assert.match(failed.words, /not shown: Commerce Mac did not answer/);
  assert.doesNotMatch(failed.words, /Campaign Writer.*Anyone/);
  assert.match(failed.words, /Campaign Writer Hosted · 24\/7 Not read yet Not read yet/, "a hosted agent its host has not described claims nothing");
  assert.match(failed.words, /Trend Scout Audience set in Agents Local Set in Agents Your full Black 4 seat/);
  // Withdrawn hosts clear what they said.
  broken.use(null);
  assert.equal(broken.read().status, "idle");
});

// ---- Spec D: Clear Agent Setup Visibility -----------------------------------

test("Spec D: agentSetupSummary clearly describes local, cloud, audience, and identity without changing defaults", () => {
  // Defaults remain unchanged.
  assert.equal(hardwareDefaults().respondTo, "staff");

  const localOpen = agentSetupSummary({
    local: true,
    respondTo: "anyone",
    account: { email: "alex@acme.example" },
    agentLink: { status: "linked" },
  });
  assert.equal(localOpen.location.badge, "Local");
  assert.equal(localOpen.audience.badge, "Anyone in channel");
  assert.equal(localOpen.audience.open, true);
  assert.match(localOpen.audience.detail, /linked Black 4 identity/);
  assert.equal(localOpen.identity.badge, "Linked");
  assert.equal(localOpen.identity.label, "alex@acme.example");

  const cloudBiz = agentSetupSummary({
    machine: { id: "cloud-acme", label: "Acme Cloud", kind: "cloud" },
    respondTo: "business:biz_acme",
    businessRows: [{ id: "biz_acme", name: "Acme Co" }],
    yours: false,
    createdBy: "Sam",
    access: "platform",
  });
  assert.equal(cloudBiz.location.badge, "Cloud · 24/7");
  assert.equal(cloudBiz.audience.badge, "Business · Acme Co");
  assert.match(cloudBiz.audience.detail, /Black 4 tools only/);
  assert.equal(cloudBiz.identity.badge, "Owner’s seat");
  assert.match(cloudBiz.identity.label, /Sam/);

  const ownerOnly = agentSetupSummary({
    machine: { id: "commerce", label: "Commerce Mac" },
    respondTo: "owner-only",
    account: { email: "pat@acme.example" },
    agentLink: { status: "unlinked" },
  });
  assert.equal(ownerOnly.location.badge, "Hosted · 24/7");
  assert.equal(ownerOnly.audience.badge, "Owner only");
  assert.equal(ownerOnly.audience.open, false);
  assert.equal(ownerOnly.identity.badge, "Not linked");

  // View renders setup rows and links to the bundled guide.
  const { React, expand, label, find } = fakeReact();
  let openedGuide = 0;
  const view = expand(agentSetupSummaryView(React, { summary: localOpen, onOpenGuide: () => { openedGuide += 1; } }));
  const words = label(view);
  assert.match(words, /How this agent is set up/);
  assert.match(words, /Where it runs/);
  assert.match(words, /Who can wake it/);
  assert.match(words, /Black 4 identity/);
  assert.match(words, /Anyone in channel/);
  const guideBtn = find(view, (node) => node.type === "button" && label(node) === "How Agents Work");
  assert.ok(guideBtn, "How Agents Work link button is present");
  guideBtn.props.onClick();
  assert.equal(openedGuide, 1);
});

// ---- Spec B: "Assigned to me" Filter & Scoped Review Alerts -----------------

test("Spec B: backward-compatible when assignee fields are absent, active when present", () => {
  const legacyQueue = {
    kind: "black4_review_queue",
    total: 2,
    listed: 2,
    reviews: [
      { businessId: "biz_acme", businessName: "Acme Co", assetId: "rv_1", title: "Copy", items: [{ key: "hero", version: 1, title: "Update headline" }] },
      { businessId: "biz_beta", businessName: "Beta Labs", assetId: "rv_2", title: "Ads", items: [{ key: "bid", version: 1, title: "Raise bid" }] },
    ],
  };
  assert.equal(reviewHasAssignees(legacyQueue), false);
  assert.equal(reviewShown(legacyQueue).length, 2);
  assert.equal(reviewNews(legacyQueue, { waiting: new Set(), blocked: new Set() }).waiting.length, 2);
  assert.equal(reviewAssigneeLabel(reviewOrder(legacyQueue)[0]), "");

  const assignedQueue = {
    kind: "black4_review_queue",
    total: 3,
    listed: 3,
    reviews: [
      {
        businessId: "biz_acme",
        businessName: "Acme Co",
        assetId: "rv_1",
        title: "Campaign",
        items: [
          { key: "unassigned", version: 1, title: "Unassigned change" },
          { key: "teammate", version: 1, title: "Sam's review", assigneeUserId: "user_sam", assigneeName: "Sam", assignedToMe: false },
          { key: "mine", version: 1, title: "Alex's review", assigneeUserId: "user_alex", assigneeName: "Alex", assignedToMe: true },
        ],
      },
    ],
    blocked: [
      { decisionId: "d_other", businessId: "biz_acme", businessName: "Acme Co", assetId: "rv_1", key: "teammate", title: "Sam's blocked", assigneeUserId: "user_sam", assignedToMe: false },
      { decisionId: "d_mine", businessId: "biz_acme", businessName: "Acme Co", assetId: "rv_1", key: "mine", title: "Alex's blocked", assigneeUserId: "user_alex", assignedToMe: true },
    ],
  };

  assert.equal(reviewHasAssignees(assignedQueue), true);
  assert.equal(reviewShown(assignedQueue, { assignee: REVIEW_ASSIGNEE_ALL }).length, 3);
  const mineOnly = reviewShown(assignedQueue, { assignee: REVIEW_ASSIGNEE_MINE });
  assert.deepEqual(mineOnly.map((entry) => entry.key), ["mine"]);

  const listed = reviewOrder(assignedQueue);
  assert.equal(reviewAssigneeLabel(listed.find((e) => e.key === "mine")), "Assigned to you");
  assert.equal(reviewAssigneeLabel(listed.find((e) => e.key === "teammate")), "Assigned to Sam");
  assert.equal(reviewAssigneeLabel(listed.find((e) => e.key === "unassigned")), "");

  assert.equal(reviewNotifyRelevant(listed.find((e) => e.key === "mine")), true);
  assert.equal(reviewNotifyRelevant(listed.find((e) => e.key === "unassigned")), true);
  assert.equal(reviewNotifyRelevant(listed.find((e) => e.key === "teammate")), false);

  // Notifications skip teammate-assigned reviews and prioritize assignedToMe first.
  const news = reviewNews(assignedQueue, { waiting: new Set(), blocked: new Set() });
  assert.deepEqual(news.waiting.map((entry) => entry.key), ["mine", "unassigned"]);
  assert.deepEqual(news.blocked.map((entry) => entry.decisionId), ["d_mine"]);

  // Structured assignee object is also supported.
  assert.deepEqual(
    reviewAssigneeOf(null, { assignee: { id: "u_1", name: "Pat" }, assignedToMe: false }),
    { userId: "u_1", name: "Pat", assignedToMe: false },
  );
  assert.equal(reviewMatchesAssignee({ assignedToMe: true }, REVIEW_ASSIGNEE_MINE), true);
  assert.equal(reviewMatchesAssignee({ assignedToMe: false }, REVIEW_ASSIGNEE_MINE), false);

  // QueueList renders the Assigned to me toggle and assignee labels when present.
  const { React, expand, label, find } = fakeReact();
  const store = reviewData(async () => ({ content: [] }));
  store.noteQueue(assignedQueue);
  const screens = reviewScreens(React, store, { use: () => ({ status: "connected" }) });
  let switchedTo = null;
  const listTree = expand({
    type: screens.QueueList,
    props: {
      queue: assignedQueue,
      onOpen: () => {},
      assignee: REVIEW_ASSIGNEE_ALL,
      onAssignee: (next) => { switchedTo = next; },
    },
    children: [],
  });
  const words = label(listTree);
  assert.match(words, /Assigned to me · 1/);
  assert.match(words, /Assigned to you/);
  assert.match(words, /Assigned to Sam/);
  const mineTab = find(listTree, (node) => node.type === "button" && label(node) === "Assigned to me · 1");
  assert.ok(mineTab, "Assigned to me toggle button is rendered");
  mineTab.props.onClick();
  assert.equal(switchedTo, REVIEW_ASSIGNEE_MINE);
});
