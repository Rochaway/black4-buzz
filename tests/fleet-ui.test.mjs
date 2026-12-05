// Command Center UI, fixtures, navigation, deployments, edit & deploy tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildFleet,
  fleetScreens,
  fleetCommandCenter,
  fleetOpenNavigation,
  fleetOpenBuzzAgents,
  fleetDeployToCommunity,
  fleetCapabilitiesOf,
  fleetCreateAskHandoff,
  fleetMatchesAskTarget,
} from "../plugins/black4/plugin.js";
import { fleetFixture, fleetReviewInput } from "../src/fleet/fixtures.js";

function stubReact(stateOverrides = new Map()) {
  let stateIndex = 0;
  return {
    Fragment: "fragment",
    createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.flat(Infinity) } }),
    useState: (init) => {
      const idx = stateIndex++;
      const initial = typeof init === "function" ? init() : init;
      return [stateOverrides.has(idx) ? stateOverrides.get(idx) : initial, () => {}];
    },
    useMemo: (fn) => fn(),
    useRef: (current) => ({ current }),
    useId: () => "id",
    useEffect: () => {},
    useLayoutEffect: () => {},
  };
}

function makeStaticStore(snapshot) {
  return {
    snapshot: () => snapshot,
    subscribe: () => () => {},
    refresh: () => Promise.resolve(),
    dispose: () => {},
  };
}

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

test("fleet: scale fixture renders in Command Center with machines-and-cloud filter and new-agent action", () => {
  const snap = fleetFixture();
  assert.equal(snap.communities.length, 40);
  assert.ok(snap.agents.length >= 150);
  assert.ok(snap.attention.length > 0);
  const store = makeStaticStore(snap);
  let openedNew = 0;
  const { CommandCenterPage } = fleetScreens(stubReact(), store, {
    openNewHardwareAgent: () => { openedNew += 1; },
  });
  const tree = CommandCenterPage();
  const text = walkText(tree).join(" ");
  assert.match(text, /Command Center/);
  assert.match(text, /Open Agents/);
  assert.match(text, /Black 4 machines & cloud/);
  assert.equal(openedNew, 0);
});

test("fleet: review fixture drawer lands on stuck Bravo Goods deployment, shows Edit scope, offline Deploy guard, and hosted refusals", () => {
  const snap = buildFleet(fleetReviewInput());
  const store = makeStaticStore(snap);
  const scout = snap.agents.find((a) => a.name === "Scout");
  const courier = snap.agents.find((a) => a.name === "Courier");
  const bravo = snap.communities.find((c) => c.name === "Bravo Goods");
  assert.ok(scout && courier && bravo);
  assert.equal(fleetCapabilitiesOf(scout).edit.allowed, true);
  assert.equal(fleetCapabilitiesOf(scout).deploy.allowed, true);
  assert.equal(fleetCapabilitiesOf(courier).edit.allowed, false);
  assert.equal(fleetCapabilitiesOf(courier).deploy.allowed, false);

  const scoutIssue = snap.attention.find((i) => i.agentPubkey === scout.pubkey && i.communityId === bravo.id);
  assert.ok(scoutIssue, "Scout's stuck Bravo Goods deployment is in attention[]");

  // 1. Overview table + drawer landed on stuck deployment in Bravo Goods
  const overviewState = new Map([
    [12, scout.pubkey],
    [13, bravo.id],
    [14, scoutIssue],
    [15, "overview"],
  ]);
  const overviewTree = fleetScreens(stubReact(overviewState), store, {}).CommandCenterPage();
  const overviewText = walkText(overviewTree).join(" ");
  assert.match(overviewText, /Working in Alpha/);
  assert.match(overviewText, /Needs attention in Bravo/);
  assert.match(overviewText, /Edit agent/);
  assert.match(overviewText, /Deploy to community…/);
  assert.match(overviewText, /Bravo Goods/);
  assert.match(overviewText, /50 minutes/);
  assert.match(overviewText, /Open affected conversation/);
  assert.match(overviewText, /Owner: Joey/);

  // 2. Edit mode shows "Applies in all 2 communities" naming both destinations + per-community note
  const editState = new Map([
    [12, scout.pubkey],
    [13, bravo.id],
    [15, "edit"],
  ]);
  const editTree = fleetScreens(stubReact(editState), store, {}).CommandCenterPage();
  const editText = walkText(editTree).join(" ");
  assert.match(editText, /Applies in all 2 communities/);
  assert.match(editText, /Alpha Supply, Bravo Goods/);
  assert.match(editText, /Picture, Memory, and Attention/);

  // 3a. Deploy mode on default review fixture (0 eligible destinations) marks offline Charlie Farms as Membership unknown + Retry
  const deployState = new Map([
    [12, scout.pubkey],
    [13, bravo.id],
    [15, "deploy"],
  ]);
  const deployTree = fleetScreens(stubReact(deployState), store, {}).CommandCenterPage();
  const deployText = walkText(deployTree).join(" ");
  assert.match(deployText, /Charlie Farms/);
  assert.match(deployText, /Membership unknown/);
  assert.match(deployText, /Retry/);

  // 3b. Deploy mode with Delta added as a connected community offers Delta as a valid destination
  const withDeltaInput = fleetReviewInput();
  const deltaId = "wss://delta.communities.example.org";
  withDeltaInput.communities.push({ id: deltaId, name: "Delta Works", session: "live" });
  const deltaSnap = buildFleet(withDeltaInput);
  const deltaDeployState = new Map([
    [12, scout.pubkey],
    [13, bravo.id],
    [15, "deploy"],
    [18, deltaId],
  ]);
  const deltaDeployTree = fleetScreens(stubReact(deltaDeployState), makeStaticStore(deltaSnap), {}).CommandCenterPage();
  const deltaDeployText = walkText(deltaDeployTree).join(" ");
  assert.match(deltaDeployText, /Resolved destination: Delta Works/);
  assert.match(deltaDeployText, /Charlie Farms/);
  assert.match(deltaDeployText, /Membership unknown/);

  // 4. Hosted Courier the viewer can't edit shows explicit refusal reasons
  const hostedState = new Map([
    [12, courier.pubkey],
    [15, "overview"],
  ]);
  const hostedTree = fleetScreens(stubReact(hostedState), store, {}).CommandCenterPage();
  const hostedText = walkText(hostedTree).join(" ");
  assert.match(hostedText, /Edit unavailable: Hosted agents are edited by their owner in Buzz\./);
  assert.match(hostedText, /Deploy unavailable: Hosted agents join communities from their owner's Buzz\./);
});

test("fleet: fleetDeployToCommunity switches to destination B, uses eligible entry's Buzz key, and verifies exact (community, agent) membership", async () => {
  const events = [];
  let selectedOrigin = "https://a.invalid";
  let joinedInB = false;
  const ctx = {
    relay: { snapshot: () => ({ viewer: "viewer-1", origin: selectedOrigin }) },
    reflect: {
      get: (name) => {
        if (name === "navigation") {
          return {
            open: async (dest) => {
              assert.equal(dest.kind, "page");
              assert.equal(dest.pluginId, "buzz.agents");
              assert.equal(dest.pageId, "agents");
              const origin = dest.scope?.communityOrigin;
              events.push(`open:${origin}`);
              selectedOrigin = origin;
              return { status: "opened" };
            },
          };
        }
        if (name === "agents") {
          return {
            joinable: () => {
              events.push(`joinable@${selectedOrigin}`);
              // Returns an entry whose Buzz join key differs from pubkey
              return selectedOrigin === "https://b.invalid" ? [{ pubkey: "agent-1", key: "buzz-local-key-1" }] : [];
            },
            join: (key) => { events.push(`join:${key}@${selectedOrigin}`); },
          };
        }
        return undefined;
      },
    },
  };
  const store = {
    snapshot: () => ({
      agents: [{ pubkey: "agent-1", deployments: joinedInB ? [{ communityId: "https://b.invalid" }] : [] }],
    }),
    refresh: () => { events.push("refresh"); joinedInB = true; },
  };
  const receipt = await fleetDeployToCommunity(ctx, store, {
    pubkey: "agent-1",
    communityId: "https://b.invalid",
    communityName: "Cedar & Co",
  });
  assert.deepEqual(events, [
    "open:https://b.invalid",
    "joinable@https://b.invalid",
    "join:buzz-local-key-1@https://b.invalid",
    "refresh",
  ]);
  assert.equal(receipt.communityName, "Cedar & Co");
  assert.equal(receipt.verified, true);

  // If refresh does not confirm membership in B, verified must be false (never false positive)
  const unconfirmedStore = {
    snapshot: () => ({ agents: [{ pubkey: "agent-1", deployments: [] }] }),
    refresh: () => {},
  };
  const unconfirmed = await fleetDeployToCommunity(ctx, unconfirmedStore, {
    pubkey: "agent-1",
    communityId: "https://b.invalid",
    communityName: "Cedar & Co",
  });
  assert.equal(unconfirmed.verified, false);

  // If selected origin is missing after navigation, refuse to join
  const missingOriginCtx = {
    relay: { snapshot: () => ({ viewer: "viewer-1", origin: null }) },
    reflect: {
      get: (name) => {
        if (name === "navigation") return { open: async () => ({ status: "opened" }) };
        if (name === "agents") return { joinable: () => [{ pubkey: "agent-1", key: "k1" }], join: () => { throw new Error("must not join"); } };
        return undefined;
      },
    },
  };
  await assert.rejects(
    () => fleetDeployToCommunity(missingOriginCtx, unconfirmedStore, { pubkey: "agent-1", communityId: "https://b.invalid", communityName: "Cedar & Co" }),
    /Could not confirm Buzz switched to Cedar & Co/,
  );
});

test("fleet: Deploy screen omits joinable() jargon and unverified receipt shows Check membership without claiming Deployed", () => {
  const base = fleetReviewInput();
  const snap = buildFleet({
    ...base,
    communities: [...base.communities, { id: "https://delta.invalid", name: "Delta Works", session: "live", members: [] }],
  });
  const store = makeStaticStore(snap);
  const scout = snap.agents.find((a) => a.name === "Scout");
  const delta = snap.communities.find((c) => c.name === "Delta Works");

  // Deploy picker has no customer-facing joinable() jargon
  const pickerState = new Map([
    [12, scout.pubkey],
    [15, "deploy"],
    [18, delta.id],
  ]);
  const pickerText = walkText(fleetScreens(stubReact(pickerState), store, {}).CommandCenterPage()).join(" ");
  assert.doesNotMatch(pickerText, /joinable\(\)/);
  assert.match(pickerText, /Resolved destination: Delta Works/);

  // Unverified receipt offers Check membership and never says "Deployed to" or "joined"
  const unverifiedState = new Map([
    [12, scout.pubkey],
    [15, "deploy"],
    [19, { receipt: { communityId: delta.id, communityName: delta.name, verified: false } }],
  ]);
  const unverifiedText = walkText(fleetScreens(stubReact(unverifiedState), store, {}).CommandCenterPage()).join(" ");
  assert.match(unverifiedText, /membership not confirmed yet/);
  assert.match(unverifiedText, /Check membership/);
  assert.doesNotMatch(unverifiedText, /Deployed to Delta Works/);
});

test("fleet: fleetCommandCenter wires collector, badge, and Buzz Agents navigation", async () => {
  const snap = buildFleet(fleetReviewInput());
  const store = makeStaticStore(snap);
  const opened = [];
  const ctx = {
    react: stubReact(),
    reflect: { get: (name) => name === "navigation" ? { open: async (dest) => { opened.push(dest); return { status: "opened" }; } } : undefined },
  };
  const cc = fleetCommandCenter(ctx, { store });
  assert.ok(cc.CommandCenterPage);
  assert.ok(cc.FleetBadge());
  assert.equal((await fleetOpenBuzzAgents(ctx, "a".repeat(64))).ok, true);
  assert.equal((await fleetOpenBuzzAgents(ctx)).ok, true);
  assert.deepEqual(opened, [
    { version: 1, kind: "page", pluginId: "buzz.agents", pageId: "agents", route: { version: 1, params: { agent: "a".repeat(64) } } },
    { version: 1, kind: "page", pluginId: "buzz.agents", pageId: "agents", route: { version: 1, params: {} } },
  ]);
  cc.dispose();
});

test("fleet: fleetOpenNavigation emits host parseOpenTarget-valid conversation & scoped page targets and surfaces errors", async () => {
  const opened = [];
  const ctx = {
    relay: { snapshot: () => ({ viewer: "viewer-pubkey" }) },
    reflect: { get: (name) => name === "navigation" ? { open: async (dest) => { opened.push(dest); return { status: "opened" }; } } : undefined },
  };
  // Thread: kind "conversation" with scope, channelId, messageId === threadRootId when opening root
  await fleetOpenNavigation(ctx, { communityId: "https://a.invalid", channelId: "ch-1", threadId: "th-1" });
  // Channel: kind "conversation" with scope and channelId
  await fleetOpenNavigation(ctx, { communityId: "https://a.invalid", channelId: "ch-2" });
  // Community roster: scoped page target
  await fleetOpenNavigation(ctx, { communityId: "https://a.invalid" });

  assert.deepEqual(opened, [
    { version: 1, kind: "conversation", scope: { viewer: "viewer-pubkey", communityOrigin: "https://a.invalid" }, channelId: "ch-1", messageId: "th-1", threadRootId: "th-1" },
    { version: 1, kind: "conversation", scope: { viewer: "viewer-pubkey", communityOrigin: "https://a.invalid" }, channelId: "ch-2" },
    { version: 1, kind: "page", pluginId: "buzz.agents", pageId: "agents", scope: { viewer: "viewer-pubkey", communityOrigin: "https://a.invalid" } },
  ]);

  // Rejections and failed statuses are surfaced, never swallowed
  const failingCtx = {
    relay: { snapshot: () => ({ viewer: "viewer-pubkey" }) },
    reflect: { get: (name) => name === "navigation" ? { open: async () => ({ status: "failed", reason: "Community not joined" }) } : undefined },
  };
  await assert.rejects(
    () => fleetOpenNavigation(failingCtx, { communityId: "https://a.invalid", channelId: "ch-1" }),
    /Community not joined/,
  );

  const throwingCtx = {
    relay: { snapshot: () => ({ viewer: "viewer-pubkey" }) },
    reflect: { get: (name) => name === "navigation" ? { open: async () => { throw new Error("parseOpenTarget rejected"); } } : undefined },
  };
  await assert.rejects(
    () => fleetOpenNavigation(throwingCtx, { communityId: "https://a.invalid" }),
    /parseOpenTarget rejected/,
  );
});

test("fleet: customer community scope shows Agents in [community], job, status, Ask in #[channel], and hides Edit/Deploy for non-owned agents", () => {
  const snap = buildFleet(fleetReviewInput());
  const store = makeStaticStore(snap);
  const bravo = snap.communities.find((c) => c.name === "Bravo Goods");
  const courier = snap.agents.find((a) => a.name === "Courier");
  const opened = [];
  const asked = [];

  // 1. Customer in Alpha Supply sees Agents in Alpha Supply, Scout's job & status, and Ask in #weekly-reports
  const alphaTree = fleetScreens(stubReact(), store, {
    audience: "customer",
    defaultScope: "community",
    openTarget: (t) => opened.push(t),
    askAgentInChannel: (req) => asked.push(req),
  }).CommandCenterPage({ scope: "community", audience: "customer" });
  const alphaText = walkText(alphaTree).join(" ");
  assert.match(alphaText, /Agents in Alpha Supply/);
  assert.doesNotMatch(alphaText, /Command Center/);
  assert.doesNotMatch(alphaText, /All communities/);
  assert.match(alphaText, /Scout/);
  assert.match(alphaText, /Tracks weekly sales reports and inventory pacing/);
  assert.match(alphaText, /Ask in #weekly-reports/);
  assert.doesNotMatch(alphaText, /Courier/, "community scope only shows agents in the current community");

  // 2. Customer inspecting a non-owned agent (Courier in Bravo Goods) sees no Edit/Deploy buttons
  const bravoDrawerState = new Map([
    [12, courier.pubkey],
    [13, bravo.id],
    [15, "overview"],
  ]);
  const bravoTree = fleetScreens(stubReact(bravoDrawerState), store, {
    audience: "customer",
    defaultScope: "community",
    currentCommunityId: bravo.id,
    openTarget: (t) => opened.push(t),
    askAgentInChannel: (req) => asked.push(req),
  }).CommandCenterPage({ scope: "community", audience: "customer" });
  const bravoText = walkText(bravoTree).join(" ");
  assert.match(bravoText, /Agents in Bravo Goods/);
  assert.match(bravoText, /Answers shipping and fulfillment questions/);
  assert.match(bravoText, /Ask in #/);
  assert.doesNotMatch(bravoText, /Edit agent/);
  assert.doesNotMatch(bravoText, /Deploy to community/);
});

test("fleet: Ask in #[channel] composer tool handoff preserves existing draft, deduplicates recipient, rejects cancelled switch, and enforces viewer/community/channel/thread match", async () => {
  const viewer = "v".repeat(64);
  const otherViewer = "x".repeat(64);
  const agentPubkey = "a".repeat(64);
  const alphaOrigin = "https://alpha.invalid";
  const bravoOrigin = "https://bravo.invalid";

  let registeredTool = null;
  let openMode = "ok";
  const openedTargets = [];
  let relayState = { viewer, origin: alphaOrigin };

  const ctx = {
    react: stubReact(),
    relay: { snapshot: () => relayState },
    navigation: {
      open: async (dest) => {
        openedTargets.push(dest);
        if (openMode === "cancel") return { status: "cancelled", reason: "User cancelled switch" };
        if (openMode === "reject") throw new Error("Navigation failed");
        if (dest?.scope?.communityOrigin) {
          relayState = { viewer: dest.scope.viewer, origin: dest.scope.communityOrigin };
        }
        return { status: "opened" };
      },
    },
    conversation: {
      registerTool: (def) => {
        registeredTool = def;
        return () => { registeredTool = null; };
      },
    },
  };

  let clock = 1_000_000;
  const handoff = fleetCreateAskHandoff(ctx, { ttlMs: 10_000, now: () => clock });
  assert.equal(handoff.hasComposerTool, true);
  assert.equal(registeredTool?.id, "black4-ask-agent");

  // 1. Cancelled switch: request is NOT armed, and a later visit to #sales inserts nothing.
  openMode = "cancel";
  await assert.rejects(
    () => handoff.ask({
      agent: { pubkey: agentPubkey, name: "Sales Analyst" },
      target: { communityId: bravoOrigin, channelId: "ch-sales", channelName: "sales" },
    }),
    /User cancelled switch/,
  );
  assert.equal(handoff.peek(), null, "cancelled open clears pending request");
  const cancelledInserts = [];
  const cancelledConsumed = handoff.tryConsume({
    scope: `${viewer}:${bravoOrigin}`,
    channelId: "ch-sales",
    disabled: false,
    recipients: [],
    insertMention: (r) => { cancelledInserts.push(r); return true; },
    focus: () => {},
  });
  assert.equal(cancelledConsumed, false);
  assert.equal(cancelledInserts.length, 0);

  // 2. Successful scoped kind:"conversation" open: preserves existing draft, inserts once, leaves Send untouched.
  openMode = "ok";
  const res = await handoff.ask({
    agent: { pubkey: agentPubkey, name: "Sales Analyst" },
    target: { communityId: bravoOrigin, channelId: "ch-sales", channelName: "sales" },
  });
  assert.equal(res.via, "composer-tool");
  const lastDest = openedTargets.at(-1);
  assert.equal(lastDest.kind, "conversation");
  assert.equal(lastDest.channelId, "ch-sales");
  assert.deepEqual(lastDest.scope, { viewer, communityOrigin: bravoOrigin });

  // Mismatches must NOT consume: wrong thread, wrong channel, wrong community, wrong viewer.
  const mismatchInserts = [];
  const mismatchFocus = [];
  const baseComposer = {
    scope: `${viewer}:${bravoOrigin}`,
    channelId: "ch-sales",
    disabled: false,
    recipients: [],
    insertMention: (r) => { mismatchInserts.push(r); return true; },
    focus: () => mismatchFocus.push(true),
  };
  assert.equal(handoff.tryConsume({ ...baseComposer, threadRootId: "thread-1" }), false, "thread mismatch ignored");
  assert.equal(handoff.tryConsume({ ...baseComposer, channelId: "ch-other" }), false, "channel mismatch ignored");
  relayState = { viewer, origin: alphaOrigin };
  assert.equal(handoff.tryConsume({ ...baseComposer, scope: `${viewer}:${alphaOrigin}` }), false, "community mismatch ignored");
  relayState = { viewer: otherViewer, origin: bravoOrigin };
  assert.equal(handoff.tryConsume({ ...baseComposer, scope: `${otherViewer}:${bravoOrigin}` }), false, "viewer mismatch ignored");
  assert.equal(mismatchInserts.length, 0);
  assert.equal(handoff.peek()?.opened, true, "mismatches do not consume the valid pending request");

  // Matching composer with an EXISTING DRAFT: preserves draft text, inserts actual recipient once, focuses, never sends.
  relayState = { viewer, origin: bravoOrigin };
  let draftText = "Which Q4 deals need follow-up? ";
  let sendCalls = 0;
  let focusCalls = 0;
  let replaceCalls = 0;
  const inserted = [];
  const consumed = handoff.tryConsume({
    scope: `${viewer}:${bravoOrigin}`,
    channelId: "ch-sales",
    disabled: false,
    recipients: [],
    insertMention: (recipient) => {
      inserted.push(recipient);
      draftText = `${draftText}@${recipient.name} `;
      return true;
    },
    replaceRecipients: () => { replaceCalls += 1; return true; },
    send: () => { sendCalls += 1; },
    focus: () => { focusCalls += 1; },
  });
  assert.equal(consumed, true);
  assert.deepEqual(inserted, [{ pubkey: agentPubkey, name: "Sales Analyst" }]);
  assert.equal(draftText, "Which Q4 deals need follow-up? @Sales Analyst ", "existing draft preserved");
  assert.equal(replaceCalls, 0, "never overwrites recipients");
  assert.equal(sendCalls, 0, "never auto-sends");
  assert.equal(focusCalls, 1, "focuses destination composer");

  // Second mount/render must NOT insert a duplicate mention.
  assert.equal(handoff.tryConsume(baseComposer), false, "one-time request already consumed");

  // 3. Existing draft that ALREADY mentions the same agent: focuses without inserting a duplicate mention.
  await handoff.ask({
    agent: { pubkey: agentPubkey, name: "Sales Analyst" },
    target: { communityId: bravoOrigin, channelId: "ch-sales", channelName: "sales" },
  });
  const dupInserts = [];
  let dupFocus = 0;
  const dedupConsumed = handoff.tryConsume({
    scope: `${viewer}:${bravoOrigin}`,
    channelId: "ch-sales",
    disabled: false,
    recipients: [{ pubkey: agentPubkey, name: "Sales Analyst" }],
    insertMention: (r) => { dupInserts.push(r); return true; },
    focus: () => { dupFocus += 1; },
  });
  assert.equal(dedupConsumed, true);
  assert.equal(dupInserts.length, 0, "does not duplicate an existing mention");
  assert.equal(dupFocus, 1);

  // 4. Expired request is never consumed.
  await handoff.ask({
    agent: { pubkey: agentPubkey, name: "Sales Analyst" },
    target: { communityId: bravoOrigin, channelId: "ch-sales", channelName: "sales" },
  });
  clock += 15_000;
  assert.equal(fleetMatchesAskTarget(handoff.peek(), baseComposer, relayState, clock), false);
  assert.equal(handoff.tryConsume(baseComposer), false);

  handoff.dispose();
  assert.equal(registeredTool, null);
});

test("fleet: staff scope switch defaults to All communities and keeps Command Center heading when switched to This community", () => {
  const snap = buildFleet(fleetReviewInput());
  const store = makeStaticStore(snap);

  // Default: All communities
  const allTree = fleetScreens(stubReact(), store, { audience: "staff" }).CommandCenterPage();
  const allText = walkText(allTree).join(" ");
  assert.match(allText, /Command Center/);
  assert.match(allText, /This community/);
  assert.match(allText, /All communities/);
  assert.match(allText, /Scout/);
  assert.match(allText, /Courier/);

  // Switched to This community (Alpha Supply): heading stays Command Center, community name appears beside it, only Alpha agents shown
  const commTree = fleetScreens(stubReact(), store, { audience: "staff" }).CommandCenterPage({ scope: "community" });
  const commText = walkText(commTree).join(" ");
  assert.match(commText, /Command Center/);
  assert.match(commText, /Alpha Supply/);
  assert.match(commText, /Scout/);
  assert.doesNotMatch(commText, /Courier/);
});

test("fleet: full community names distinguish Harbor Bakery vs Harbor Supply and clicking Needs attention in Harbor Supply opens its thread", () => {
  const now = Date.parse("2026-12-05T09:00:00Z");
  const ago = (minutes) => new Date(now - minutes * 60000).toISOString();
  const bakeryId = "wss://harbor-bakery.communities.example.org";
  const supplyId = "wss://harbor-supply.communities.example.org";
  const scoutKey = "a".repeat(64);
  const snap = buildFleet({
    now,
    communities: [
      { id: bakeryId, name: "Harbor Bakery", session: "live", selected: true },
      { id: supplyId, name: "Harbor Supply", session: "live" },
    ],
    members: [
      {
        communityId: bakeryId, pubkey: scoutKey, name: "Scout", bot: true,
        owner: { pubkey: "1".repeat(64), name: "Joey" },
        activity: { at: ago(45), channelId: "ch-bakery", threadId: "th-bakery", summary: "Checking pastry inventory", running: true },
      },
      {
        communityId: supplyId, pubkey: scoutKey, name: "Scout", bot: true,
        owner: { pubkey: "1".repeat(64), name: "Joey" },
        activity: { at: ago(55), channelId: "ch-supply", threadId: "th-supply", summary: "Reconciling supply invoices", running: true },
      },
    ],
    device: [{ pubkey: scoutKey, name: "Scout", harness: "claude", place: "here", relays: [bakeryId, supplyId], editable: true, joinable: true }],
    links: [], seats: [], hosts: [],
    sources: { buzz: { state: "live", at: ago(0) }, platform: { state: "live", at: ago(0) }, hosts: { state: "live", at: ago(0) } },
  });

  // Stateful React stub so clicking the row button updates state without preselecting the drawer
  const states = new Map();
  const makeInteractiveReact = () => {
    let idx = 0;
    return {
      Fragment: "fragment",
      createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.flat(Infinity) } }),
      useState: (init) => {
        const slot = idx++;
        if (!states.has(slot)) states.set(slot, typeof init === "function" ? init() : init);
        return [states.get(slot), (next) => states.set(slot, typeof next === "function" ? next(states.get(slot)) : next)];
      },
      useMemo: (fn) => fn(),
      useRef: (current) => ({ current }),
      useId: () => "id",
      useEffect: () => {},
      useLayoutEffect: () => {},
    };
  };
  const findButton = (node, labelPattern) => {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) {
      for (const item of node) { const found = findButton(item, labelPattern); if (found) return found; }
      return null;
    }
    if (typeof node.type === "function") return findButton(node.type(node.props ?? {}), labelPattern);
    if (typeof node.props?.onClick === "function" && labelPattern.test(walkText(node).join(" ").trim())) return node;
    for (const child of node.props?.children ?? []) {
      const found = findButton(child, labelPattern);
      if (found) return found;
    }
    return null;
  };

  const openedTargets = [];
  const store = makeStaticStore(snap);
  const renderPage = () => fleetScreens(makeInteractiveReact(), store, {
    openTarget: (target) => { openedTargets.push(target); return Promise.resolve({ ok: true }); },
  }).CommandCenterPage();

  // 1. Initial render (no preselected drawer): both full community names are distinct
  const initialTree = renderPage();
  const initialText = walkText(initialTree).join(" ");
  assert.match(initialText, /Needs attention in Harbor Bakery/);
  assert.match(initialText, /Needs attention in Harbor Supply/);

  // 2. Click "Needs attention in Harbor Supply" directly on the row
  const supplyBtn = findButton(initialTree, /^Needs attention in Harbor Supply$/);
  assert.ok(supplyBtn, "Harbor Supply deployment button is clickable");
  supplyBtn.props.onClick({ stopPropagation() {} });

  // 3. Re-render: inspector opens on Harbor Supply and "Open affected conversation" routes to th-supply
  const drawerTree = renderPage();
  const drawerText = walkText(drawerTree).join(" ");
  assert.match(drawerText, /Deployment · Harbor Supply/);
  assert.match(drawerText, /55 minutes/);
  const openConvBtn = findButton(drawerTree, /^Open affected conversation$/);
  assert.ok(openConvBtn, "Open affected conversation button is present in Harbor Supply drawer");
  openConvBtn.props.onClick();

  assert.deepEqual(openedTargets, [
    { communityId: supplyId, channelId: "ch-supply", threadId: "th-supply" },
  ]);
});
