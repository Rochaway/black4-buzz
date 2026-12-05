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
  assert.equal(AGENT_GUIDE_STEPS.length, 4);
  for (const step of AGENT_GUIDE_STEPS) {
    assert.ok(words.includes(step.eyebrow), `step ${step.eyebrow} is shown`);
    assert.ok(words.includes(step.title), `step ${step.title} is shown`);
  }
  for (const audience of ["Only me", "Staff", "One business", "Anyone in channel"]) assert.ok(words.includes(audience), `${audience} is shown`);
  assert.match(words, /Common questions/);
  for (const item of AGENT_GUIDE_QUESTIONS) assert.ok(words.includes(item.question), `question ${item.question} is shown`);
  assert.match(words, /Autonomous actions/, "the Review promise names its one exception");
  assert.match(words, /Sam/);
  // Jargon is folded away until someone opens Technical details.
  assert.doesNotMatch(words, /NIP-OA/);
  const details = find(tree, (node) => node.type === "button" && label(node) === "Technical details");
  assert.ok(details, "Technical details is a closed section");

  let openedReviews = 0;
  let openedSettings = 0;
  const { React: R2, expand: expand2, label: label2, find: find2, reset } = fakeReact();
  const Page = agentGuidePage(R2, {
    openReviews: () => { openedReviews += 1; },
    openSettings: () => { openedSettings += 1; },
  });
  const first = expand2({ type: Page, props: {}, children: [] });
  find2(first, (node) => node.type === "button" && label2(node) === "Technical details").props.onClick();
  reset();
  assert.match(label2(expand2({ type: Page, props: {}, children: [] })), /NIP-OA attestation/);
  find2(first, (node) => node.type === "button" && label2(node) === "Reviews")?.props.onClick();
  find2(first, (node) => node.type === "button" && label2(node) === "Check your Black 4 settings")?.props.onClick();
  assert.equal(openedReviews, 1);
  assert.equal(openedSettings, 1);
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
