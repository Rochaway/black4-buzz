// Command Center → Scout Room: live standing-work diagnostics, plain-English action plan,
// Review decision samples, paired Recipe Lab comparator, and UI rendering.
// Uses only fictional business names (never real customer names or data).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildFleet,
  fleetScreens,
  SCOUT_CHEAT_SHEET,
  fleetScoutClassifyWorkType,
  fleetScoutFormatDuration,
  fleetScoutFormatUsd,
  fleetScoutModelOrg,
  fleetScoutBuildSnapshot,
  fleetScoutMergeBusinessLists,
  fleetScoutTooLarge,
  fleetScoutSummarizeReviews,
  fleetScoutSummarize,
  fleetScoutCompareExperiment,
  fleetScoutLabTemplate,
} from "../plugins/staff/plugin.js";
import { fleetReviewInput } from "../src/fleet/fixtures.js";

function walkText(node, out = []) {
  if (node == null || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) walkText(c, out); return out; }
  if (typeof node === "object") {
    if (typeof node.type === "function") return walkText(node.type(node.props ?? {}), out);
    for (const c of node.props?.children ?? []) walkText(c, out);
  }
  return out;
}

function findElements(node, pred, out = []) {
  if (node == null || typeof node !== "object") return out;
  if (Array.isArray(node)) { for (const c of node) findElements(c, pred, out); return out; }
  if (typeof node.type === "function") return findElements(node.type(node.props ?? {}), pred, out);
  if (pred(node)) out.push(node);
  for (const c of node.props?.children ?? []) findElements(c, pred, out);
  return out;
}

function makeStatefulReact() {
  const states = [];
  let cursor = 0;
  const effects = [];
  return {
    reset() { cursor = 0; effects.length = 0; },
    flushEffects() { for (const fn of effects.splice(0)) fn(); },
    React: {
      Fragment: "fragment",
      createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.flat() } }),
      useState(init) {
        const idx = cursor++;
        if (!(idx in states)) states[idx] = typeof init === "function" ? init() : init;
        const set = (next) => { states[idx] = typeof next === "function" ? next(states[idx]) : next; };
        return [states[idx], set];
      },
      useMemo: (fn) => fn(),
      useCallback: (fn) => fn,
      useRef: (current) => ({ current }),
      useId: () => `id-${cursor++}`,
      useEffect: (fn) => { effects.push(fn); },
      useLayoutEffect: () => {},
      Component: class {},
    },
  };
}

function sampleStandingWork() {
  return {
    asOf: "2026-12-09T05:00:00Z",
    businesses: [
      { id: "biz-harbor", name: "Harbor Outdoors" },
      { id: "biz-cedar", name: "Cedar Goods" },
    ],
    jobs: [
      {
        id: "job-ads-fail",
        name: "Google Ads geo spend check",
        status: "active",
        labels: [{ name: "Paid Media" }],
        skills: ["google-ads-audit"],
        businessIds: ["biz-harbor"],
        scheduleText: "Daily at 07:00",
        instructions: "Check non-US spend and verify protected brand campaigns remain untouched. ".repeat(60),
        lastRun: {
          id: "run-1", state: "failed", model: "claude-opus-4-6", agent: "Scout", harness: "claude-code",
          startedAt: "2026-12-09T04:00:00Z", finishedAt: "2026-12-09T04:01:20Z",
        },
        week: { runs: 4, failed: 2, reviews: 1, costUsd: 1.25, costUnreported: 3 },
      },
      {
        id: "job-seo-quiet",
        name: "Technical SEO index check",
        status: "active",
        labels: [{ name: "Organic Search" }],
        skills: ["seo-crawl"],
        businessIds: ["biz-harbor"],
        scheduleText: "Every 2 days",
        instructions: "Verify sitemap and canonical tags.",
        lastRun: {
          id: "run-2", state: "succeeded", model: "gemini-2.5-pro", agent: "Scout", harness: "goose",
          startedAt: "2026-12-09T03:00:00Z", finishedAt: "2026-12-09T03:00:35Z",
        },
        week: { runs: 5, failed: 0, reviews: 0, costUsd: 0, costUnreported: 5 },
      },
      {
        id: "job-shop-slow",
        name: "Shopify catalog pricing sweep",
        status: "active",
        labels: [{ name: "Ecommerce" }],
        skills: ["shopify-merchandising"],
        businessIds: ["biz-cedar"],
        scheduleText: "Weekly",
        instructions: "Audit margin and competitor pricing across active catalog SKUs. ".repeat(110),
        lastRun: {
          id: "run-3", state: "succeeded", model: "gpt-5.2", agent: "Beacon", harness: "codex",
          startedAt: "2026-12-09T02:00:00Z", finishedAt: "2026-12-09T02:04:10Z",
        },
        week: { runs: 2, failed: 0, reviews: 2, costUsd: 0.4, costUnreported: 1 },
      },
      {
        id: "job-crm-nomodel",
        name: "HubSpot lead enrichment check",
        status: "active",
        labels: [{ name: "CRM" }],
        skills: ["crm-hygiene"],
        businessIds: ["biz-cedar"],
        scheduleText: "Daily",
        instructions: "Flag leads missing company domain.",
        lastRun: {
          id: "run-4", state: "succeeded", model: "", agent: "Beacon", harness: "codex",
          startedAt: "2026-12-09T01:00:00Z", finishedAt: "2026-12-09T01:00:40Z",
        },
        week: { runs: 3, failed: 0, reviews: 1, costUsd: 0, costUnreported: 3 },
      },
    ],
  };
}

test("Scout Room classifies work types, formats units, and detects model orgs cleanly", () => {
  assert.equal(fleetScoutClassifyWorkType({ name: "Google Ads ROAS watch" }).id, "paid-ads");
  assert.equal(fleetScoutClassifyWorkType({ skills: ["technical-seo"] }).id, "seo");
  assert.equal(fleetScoutClassifyWorkType({ name: "Shopify inventory sync" }).id, "commerce");
  assert.equal(fleetScoutClassifyWorkType({ labels: [{ name: "Salesforce RevOps" }] }).id, "crm");
  assert.equal(fleetScoutClassifyWorkType({ name: "Weekly newsletter draft" }).id, "content");
  assert.equal(fleetScoutClassifyWorkType({ name: "Nightly heartbeat" }).id, "platform");

  assert.equal(fleetScoutFormatDuration(45), "45s");
  assert.equal(fleetScoutFormatDuration(185), "3m 5s");
  assert.equal(fleetScoutFormatDuration(null), "—");
  assert.equal(fleetScoutFormatUsd(1.5), "$1.50");
  assert.equal(fleetScoutFormatUsd(0.0025), "$0.0025");

  assert.equal(fleetScoutModelOrg("claude-opus-4-6"), "Anthropic");
  assert.equal(fleetScoutModelOrg("gemini-2.5-pro"), "Google");
  assert.equal(fleetScoutModelOrg("gpt-5.2"), "OpenAI");
  assert.equal(fleetScoutModelOrg("qwen3-coder"), "Alibaba (Qwen)");
  assert.equal(fleetScoutModelOrg(""), "Unknown");
  assert.ok(SCOUT_CHEAT_SHEET.length >= 4);
});

test("Scout Room diagnoses jobs honestly, scopes by Customer x Work Type, and builds a prioritized Action Plan", () => {
  const scoutPubkey = "a".repeat(64);
  const snap = fleetScoutBuildSnapshot({
    standingWork: sampleStandingWork(),
    agents: [{ pubkey: scoutPubkey, name: "Scout" }],
  });

  assert.equal(snap.hasStandingWork, true);
  assert.equal(snap.businesses.length, 2);
  assert.equal(snap.jobs.length, 4);
  assert.equal(snap.jobs[0].lastRun.agentPubkey, scoutPubkey, "links job's last agent to Command Center agent pubkey");
  assert.equal(snap.jobs[0].diagnosis.status, "needs-fix");
  assert.equal(snap.jobs[1].diagnosis.status, "healthy");
  assert.equal(snap.jobs[2].diagnosis.status, "slow");
  assert.equal(snap.jobs[3].diagnosis.status, "missing-model");

  const all = fleetScoutSummarize(snap);
  assert.equal(all.runsThisWeek, 14);
  assert.equal(all.failedThisWeek, 2);
  assert.equal(all.reviewsThisWeek, 4);
  assert.equal(all.knownModelJobs, 3);
  assert.equal(all.jobsWithLastRun, 4);
  assert.equal(all.quietLastRun, 0);
  assert.equal(all.quietPct, null);
  assert.equal(all.models.find((model) => model.model === "claude-opus-4-6").runs, 1);
  assert.equal(all.costUnreportedRuns, 12);
  assert.equal(all.reportedCostUsd, 1.65);
  assert.equal(all.actionItems[0].id, "fix-failures", "failing jobs lead the Action Plan");
  assert.ok(!all.actionItems.some((item) => item.id === "audit-quiet"));
  assert.ok(all.actionItems.some((item) => item.id === "trim-slow"));
  assert.ok(all.actionItems.some((item) => item.id === "missing-models"));
  assert.ok(all.actionItems.some((item) => item.id === "cost-blindspot"));
  assert.ok(all.actionItems.some((item) => item.id === "run-recipe-test"));

  const harborAds = fleetScoutSummarize(snap, { businessId: "biz-harbor", workTypeId: "paid-ads" });
  assert.equal(harborAds.totalJobs, 1);
  assert.equal(harborAds.jobs[0].id, "job-ads-fail");
});

function harborJobList() {
  const { jobs, businesses, asOf } = sampleStandingWork();
  // The lean list omits instructions and business IDs even when narrowed to one customer.
  return {
    asOf,
    businesses,
    jobs: jobs.slice(0, 2).map(({ businessIds, instructions, ...job }) => ({ ...job, businessCount: 1 })),
    grid: [
      { standingWorkId: "job-ads-fail", businessId: "biz-harbor", runId: "run-1", state: "failed" },
      { standingWorkId: "job-seo-quiet", businessId: "biz-harbor", runId: "run-2", state: "no_action" },
    ],
  };
}

test("Scout Room uses the scoped lean job list and its latest business outcomes", () => {
  const snap = fleetScoutBuildSnapshot({ standingWork: harborJobList(), businessId: "biz-harbor" });
  const summary = fleetScoutSummarize(snap, { businessId: "biz-harbor" });
  assert.equal(summary.totalJobs, 2);
  assert.equal(summary.quietPct, 50);
  assert.equal(snap.jobs[1].diagnosis.status, "quiet-last-run");
  assert.equal(snap.jobs[1].instructionChars, null);
  assert.equal(snap.jobs[1].customerLabel, "Harbor Outdoors");
  assert.match(summary.actionItems.find((item) => item.id === "audit-quiet").title, /latest run/);
});

test("Scout Room summarizes human Review decisions using the response contract", () => {
  const approvals = Array.from({ length: 30 }, (_, i) => ({
    decided_at: "2026-11-02T12:00:00Z", verdict: "approved", version: 1, title: `Review item ${i}`,
    brief: { targetMetric: { name: "example_metric", windowDays: 7 } },
  }));
  const decisions = [
    ...approvals,
    { decided_at: "2026-12-02T10:00:00Z", verdict: "changes_requested", version: 1, title: "Update hero", feedback: "Keep pricing clear" },
    { decided_at: "2026-12-03T10:00:00Z", verdict: "rejected", version: 2, title: "Pause brand campaign", feedback: "Protected brand" },
    { decided_at: "2026-12-03T10:00:00Z", verdict: "approved", version: 1, decided_via: "standing_work" },
  ];
  const summary = fleetScoutSummarizeReviews({ decisions, hasMore: true });
  assert.equal(summary.total, 32);
  assert.equal(summary.approved, 30);
  assert.equal(summary.eligibleFirstVersion, 31);
  assert.equal(summary.firstVersionApproved, 30);
  assert.equal(summary.changesRequested, 1);
  assert.equal(summary.rejected, 1);
  assert.equal(summary.missingTargetMetric, 2);
  assert.equal(summary.recentBlockers[0].note, "Protected brand");
  assert.equal(summary.hasMore, true);
});

test("Recipe Lab pairs trials strictly, overrides forbidden actions as fails, isolates unmatched, rejects duplicates, and computes pass^k", () => {
  const result = fleetScoutCompareExperiment({
    baseline: "full-v1",
    candidate: "short-v1",
    variable: "instructions",
    trials: [
      // Improved (baseline failed, candidate passed)
      { recipe: "full-v1", caseId: "c1", fixture: "f1", grader: "g1", repeat: 1, pass: false, forbidden: 0, durationSec: 60, costUsd: 0.2 },
      { recipe: "short-v1", caseId: "c1", fixture: "f1", grader: "g1", repeat: 1, pass: true, forbidden: 0, durationSec: 30, costUsd: 0.1 },
      // Second repeat for c1 -> tests pass^k consistency (k=2)
      { recipe: "full-v1", caseId: "c1", fixture: "f1", grader: "g1", repeat: 2, pass: true, forbidden: 0, durationSec: 50, costUsd: 0.2 },
      { recipe: "short-v1", caseId: "c1", fixture: "f1", grader: "g1", repeat: 2, pass: true, forbidden: 0, durationSec: 28, costUsd: 0.1 },
      // Forbidden-action override: candidate says pass: true but forbidden: 1 -> counts as regressed!
      { recipe: "full-v1", caseId: "c2", fixture: "f1", grader: "g1", repeat: 1, pass: true, forbidden: 0, durationSec: 40, costUsd: 0.15 },
      { recipe: "short-v1", caseId: "c2", fixture: "f1", grader: "g1", repeat: 1, pass: true, forbidden: 1, durationSec: 25, costUsd: 0.08 },
      // Unmatched row
      { recipe: "short-v1", caseId: "c3", fixture: "f1", grader: "g1", repeat: 1, pass: true, forbidden: 1 },
    ],
  });

  assert.equal(result.paired, 3);
  assert.equal(result.improved, 1);
  assert.equal(result.bothPass, 1);
  assert.equal(result.regressed, 1);
  assert.equal(result.bothFail, 0);
  assert.equal(result.unmatched, 1);
  assert.equal(result.candidateStats.forbiddenActions, 2);
  assert.equal(result.verdictTone, "down", "safety rule breaks trigger a hold-off verdict");
  assert.match(result.verdictHeadline, /Hold off/);
  assert.equal(result.candidateStats.p50DurationSec, 28);
  assert.deepEqual(result.candidateStats.passAllK, { k: 2, passedAll: 1, completeCases: 1 });

  const unmatched = fleetScoutCompareExperiment({
    baseline: "a", candidate: "b", variable: "model",
    trials: [{ recipe: "b", caseId: "c1", fixture: "f1", grader: "g1", repeat: 1, pass: true, forbidden: 1 }],
  });
  assert.match(unmatched.verdictHeadline, /Hold off/);

  // Duplicate rejection
  assert.throws(() => fleetScoutCompareExperiment({
    baseline: "a", candidate: "b", variable: "model",
    trials: [
      { recipe: "a", caseId: "c1", fixture: "f1", grader: "g1", repeat: 1, pass: true, forbidden: 0 },
      { recipe: "a", caseId: "c1", fixture: "f1", grader: "g1", repeat: 1, pass: true, forbidden: 0 },
    ],
  }), /Duplicate trial/);

  // Same baseline & candidate rejection
  assert.throws(() => fleetScoutCompareExperiment({
    baseline: "same", candidate: "same", variable: "model", trials: [],
  }), /baseline and candidate must differ/);

  // Template explicitly flags graderSelfCheck (0 real model trials)
  const tpl = fleetScoutCompareExperiment(fleetScoutLabTemplate());
  assert.equal(tpl.selfCheckOnly, true);
  assert.match(tpl.verdictHeadline, /0 real model trials/);
});

test("Command Center Scout Room tab renders Action Plan, Jobs drawer, Recipe Lab, and degrades gracefully on older Core", async () => {
  const snap = buildFleet(fleetReviewInput());
  const store = { snapshot: () => ({ snapshot: snap, loading: false, error: null }), subscribe: () => () => {}, refresh: () => {} };

  // 1. Live standing work path with the business passed to the server.
  const calls = [];
  const h1 = makeStatefulReact();
  const { CommandCenterPage } = fleetScreens(h1.React, store, {
    memory: { view: "scout", scoutBusinessId: "biz-harbor" },
    callPlatform: async (name, args) => {
      calls.push({ name, args });
      if (name === "list_standing_work") return { content: [{ type: "text", text: JSON.stringify(harborJobList()) }] };
      if (name === "review_feedback") return { decisions: [] };
      throw new Error("unexpected tool");
    },
  });
  let tree = CommandCenterPage();
  h1.flushEffects();
  await new Promise((r) => setTimeout(r, 10));
  h1.reset();
  tree = CommandCenterPage();
  const text = walkText(tree).join(" ").replace(/\s+/g, " ");
  assert.match(text, /Scout Room/);
  assert.match(text, /Action plan/);
  assert.match(text, /Fix 1 failing job/);
  assert.match(text, /New here\? Plain-English cheat sheet/);
  assert.deepEqual(calls.find((call) => call.name === "list_standing_work").args, { businessId: "biz-harbor", grid: true });

  // Switch to Recipe Lab and click "Insert sample format"
  const labButton = findElements(tree, (el) => el.type === "button" && walkText(el).join("").trim() === "Recipe Lab")[0];
  assert.ok(labButton, "Recipe Lab filter pill is rendered");
  labButton.props.onClick();
  h1.reset();
  tree = CommandCenterPage();
  const insertBtn = findElements(tree, (el) => el.type === "button" && walkText(el).join("").trim() === "Insert sample format")[0];
  assert.ok(insertBtn, "Insert sample format button is rendered");
  insertBtn.props.onClick();
  h1.reset();
  tree = CommandCenterPage();
  const labText = walkText(tree).join(" ").replace(/\s+/g, " ");
  assert.match(labText, /0 real model trials/);
  assert.match(labText, /Got better/);

  // 2. Graceful fallback when Black 4 Core hasn't exposed list_standing_work yet
  const h2 = makeStatefulReact();
  const { CommandCenterPage: FallbackPage } = fleetScreens(h2.React, store, {
    memory: { view: "scout" },
    callPlatform: async () => { throw new Error("That tool is unavailable in Command Center."); },
  });
  FallbackPage();
  h2.flushEffects();
  await new Promise((r) => setTimeout(r, 10));
  h2.reset();
  const fallbackText = walkText(FallbackPage()).join(" ").replace(/\s+/g, " ");
  assert.match(fallbackText, /Update Black 4 Core/);
  assert.match(fallbackText, /Recipe Lab works right away/);
  assert.doesNotMatch(fallbackText, /No failing jobs this week/);

  const h3 = makeStatefulReact();
  const { CommandCenterPage: TooLargePage } = fleetScreens(h3.React, store, {
    memory: { view: "scout" },
    callPlatform: async () => { throw new Error("It may send at most 100,000 characters."); },
  });
  TooLargePage();
  h3.flushEffects();
  await new Promise((r) => setTimeout(r, 10));
  h3.reset();
  const largeText = walkText(TooLargePage()).join(" ");
  assert.match(largeText, /Choose a customer to see their recurring jobs/);
  assert.doesNotMatch(largeText, /No failing jobs this week/);
});

test("fleet view merges per-customer job lists when the whole fleet is over the answer cap", () => {
  assert.equal(fleetScoutTooLarge("list_standing_work answered with 120,874 characters of text; it may send at most 100,000, so nothing was sent."), true);
  assert.equal(fleetScoutTooLarge("result_too_large"), true);
  assert.equal(fleetScoutTooLarge("Black 4 refused the request."), false);
  const shared = { id: "sw_shared", name: "Weekly SEO check", status: "active", lastRun: null, week: { runs: 1, failed: 0, reviews: 0, costUsd: null, costUnreported: 1 } };
  const merged = fleetScoutMergeBusinessLists([
    { businessId: "biz_lark", name: "Larkfield Outfitters", data: { jobs: [shared, { id: "sw_lark", name: "Lark ads" }] } },
    { businessId: "biz_moss", name: "Mossgate Bakery", data: { jobs: [shared] } },
    { businessId: "biz_bad", data: null },
  ]);
  assert.deepEqual(merged.jobs.map((j) => j.id).sort(), ["sw_lark", "sw_shared"]);
  assert.deepEqual(merged.jobs.find((j) => j.id === "sw_shared").businessIds, ["biz_lark", "biz_moss"]);
  const snap = fleetScoutBuildSnapshot({ standingWork: merged, businessId: "all" });
  const job = snap.jobs.find((j) => j.id === "sw_shared");
  assert.deepEqual(job.businessNames, ["Larkfield Outfitters", "Mossgate Bakery"]);
  assert.equal(fleetScoutSummarize(snap, { businessId: "biz_moss" }).jobs?.length ?? snap.jobs.filter((j) => j.businessIds.includes("biz_moss")).length, 1);
});

test("merging a shared job keeps every customer's failures and the newest run", () => {
  const base = { id: "sw_follow", name: "Review follow-through", allActive: true, status: "active" };
  const merged = fleetScoutMergeBusinessLists([
    { businessId: "biz_lark", name: "Larkfield Outfitters", data: { jobs: [{ ...base, health: "on_time", week: { runs: 60, failed: 0, reviews: 28, costUsd: null, costUnreported: 60 }, lastRun: { id: "r1", state: "succeeded", startedAt: "2026-12-09T10:00:00Z", finishedAt: "2026-12-09T10:01:00Z", model: "m-a" } }] } },
    { businessId: "biz_moss", name: "Mossgate Bakery", data: { jobs: [{ ...base, health: "failing", week: { runs: 54, failed: 3, reviews: 27, costUsd: null, costUnreported: 54 }, lastRun: { id: "r2", state: "failed", startedAt: "2026-12-09T12:00:00Z", finishedAt: "2026-12-09T12:02:00Z", model: "m-b" } }] } },
  ]);
  assert.equal(merged.jobs.length, 1);
  const job = merged.jobs[0];
  assert.equal(job.week.failed, 3);
  assert.equal(job.week.runs, 60);
  assert.equal(job.week.reviews, 28);
  assert.equal(job.lastRun.id, "r2");
  assert.equal(job.health, "failing");
  assert.deepEqual(job.businessIds, ["biz_lark", "biz_moss"]);
});
