// Command Center screens and wiring: Buzz's real open-target contract, incidents that keep (agent, community),
// a deploy that proves itself, and no sample data in the shipped plugin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildFleet, fleetView, fleetScreens, fleetIssuePlaces, fleetTileStatus, fleetTileHeadline, fleetOpenTarget, fleetDeploy, fleetDeployHost, fleetSaveHostEdit, fleetDesiredEdits, fleetRevisionReceipts, fleetEffectiveReceipts, fleetReconcilePendingEdits, fleetJoins, fleetReceipts, fleetMember, fleetPart, fleetCreateAskHandoff, fleetMatchesAskTarget, fleetPins, fleetCommunityRows, fleetWaitingRows, FLEET_PAGE, FLEET_TITLE } from "../plugins/staff/plugin.js";
import { fleetReviewInput } from "../src/fleet/fixtures.js";

const VIEWER = "1".repeat(64);
const A = "wss://alpha.communities.example.org", B = "wss://bravo.communities.example.org";
const SCOUT = "a".repeat(64);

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

test("opens use Buzz's own targets: a scoped conversation, a thread by its root, and the agent roster for a community", () => {
  assert.deepEqual(fleetOpenTarget({ communityId: B, channelId: "ch-b2" }, VIEWER),
    { version: 1, kind: "conversation", scope: { viewer: VIEWER, communityOrigin: B }, channelId: "ch-b2" });
  assert.deepEqual(fleetOpenTarget({ communityId: B, channelId: "ch-b1", threadId: "th-b1" }, VIEWER),
    { version: 1, kind: "conversation", scope: { viewer: VIEWER, communityOrigin: B }, channelId: "ch-b1", messageId: "th-b1", threadRootId: "th-b1" });
  assert.deepEqual(fleetOpenTarget({ communityId: B, agentPubkey: SCOUT }, VIEWER),
    { version: 1, kind: "page", pluginId: "buzz.agents", pageId: "agents", scope: { viewer: VIEWER, communityOrigin: B }, route: { version: 1, params: { agent: SCOUT } } });
  assert.throws(() => fleetOpenTarget({ communityId: B }, null), /who is signed in/);
  assert.throws(() => fleetOpenTarget({}, VIEWER), /No community/);
});

test("an incident names the agent and its community, and jumps to the affected conversation", () => {
  const view = fleetView(buildFleet(fleetReviewInput()));
  const issue = view.attention.find((i) => i.agentPubkey === SCOUT);
  assert.equal(issue.title, "Scout in Bravo Goods");
  assert.match(issue.detail, /turn has run for 50 minutes/);
  assert.deepEqual(issue.jump, { communityId: B, channelId: "ch-b1", threadId: "th-b1" });
  const scout = view.agents.find((a) => a.pubkey === SCOUT);
  assert.deepEqual(scout.deployments.map((d) => d.name), ["Bravo Goods", "Alpha Supply"], "the deployment that needs a look comes first");
  assert.equal(scout.current.communityId, A, "its work is where it is working");
  assert.ok(scout.reasons.every((r) => /^(Bravo Goods|Alpha Supply|Charlie Farms): /.test(r)), "every reason says where it's from");
});

test("the page renders the live fleet: Needs you lists the incident with its community", () => {
  const fleet = buildFleet(fleetReviewInput());
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh: () => {} };
  const { CommandCenterPage } = fleetScreens(stubReact(), store, {});
  const text = walkText(CommandCenterPage({})).join(" ");
  assert.match(text, /Needs you/);
  assert.match(text, /Scout in Bravo Goods/);
  assert.match(text, /Command Center 2 agents in 3 communities/);
});

test("Subscriptions opens with one row per subscription and keeps access gaps visible", () => {
  const fleet = buildFleet(fleetReviewInput());
  fleet.subscriptions = {
    deviceLive: true,
    unavailableHosts: [{ id: "second-cloud", label: "Second cloud", needsApproval: true }],
    rows: [{
      id: "agent", name: "Planner", location: "First cloud", locationId: "first-cloud", owner: "staff@example.test", provider: "codex",
      billing: "subscription", companies: ["Garden Works"], live: true, running: true, turns: 3, tokens: null, limited: 0,
      quotaSource: JSON.stringify(["host", "first-cloud", "staff@example.test", "codex"]),
    }],
  };
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {} };
  const { CommandCenterPage } = fleetScreens(stubReact(), store, { memory: { view: "subscriptions" } });
  const result = walkText(CommandCenterPage()).join(" ");
  assert.match(result, /Subscription Left Resets in +Codex 1 staff@example.test 1 agent No reading yet —/, "one section per provider, the sign-in under it");
  assert.doesNotMatch(result, /Tokens|cloud ·|Add subscription/, "the landing view is subscriptions, what is left and when it resets");
  assert.match(result, /Second cloud needs browser approval/);
  assert.doesNotMatch(result, /Planner/, "agents stay folded under their subscription until it is opened");
  assert.doesNotMatch(result, /Share this device/);
});

test("the sidebar's Communities card opens each community and says what is wrong there", () => {
  const fleet = buildFleet(fleetReviewInput());
  fleet.waiting = { items: [{ communityId: A, id: "w1" }, { communityId: A, id: "w2" }, { communityId: B, id: "w3" }] };
  const rows = fleetCommunityRows(fleet, VIEWER);
  assert.deepEqual(rows.map((row) => row.label), fleet.communities.map((c) => c.name));
  const alpha = rows.find((row) => row.id === A);
  assert.equal(alpha.trailing, "2 waiting");
  assert.deepEqual(alpha.destination, { version: 1, kind: "page", pluginId: "buzz.channels", pageId: "channels", scope: { viewer: VIEWER, communityOrigin: A } });
  assert.equal(rows.find((row) => row.id === B).trailing, "1 down", "an agent down outranks waiting");
  assert.deepEqual(fleetCommunityRows(fleet, null), [], "no rows until Buzz says who is signed in");
});

test("the sidebar's Waiting on you card lists every community's conversations newest first, each opening its conversation", () => {
  const now = Date.parse("2026-12-09T08:00:00Z");
  const item = (id, communityId, communityName, minutesAgo, extra = {}) => ({ id, communityId, communityName, kind: "dm", channelId: `ch-${id}`,
    createdAt: new Date(now - minutesAgo * 60000).toISOString(), preview: `hello ${id}`, sender: { name: `Sender ${id}` }, open: { channelId: `ch-${id}` }, ...extra });
  const fleet = { agents: [], waiting: { items: [item("old", A, "Alpha Supply", 90), item("new", B, "Bravo Goods", 2, { open: { channelId: "ch-new", threadId: "root-1" } }),
    ...Array.from({ length: 8 }, (_, i) => item(`x${i}`, A, "Alpha Supply", 30 + i))], notCounted: [{ id: "c", reason: "not-open" }] } };
  const { rows, total, notCounted } = fleetWaitingRows(fleet, VIEWER, now);
  assert.equal(total, 10);
  assert.equal(rows.length, 8, "the card shows eight; See all opens the rest");
  assert.equal(rows[0].sender, "Sender new", "newest first");
  assert.equal(rows[0].meta, "2m");
  assert.equal(rows[0].preview, "Bravo Goods · hello new");
  assert.deepEqual(rows[0].destination, { version: 1, kind: "conversation", scope: { viewer: VIEWER, communityOrigin: B }, channelId: "ch-new", messageId: "root-1", threadRootId: "root-1" });
  assert.ok(!rows.some((row) => row.sender === "Sender old"), "the oldest falls past the eighth row");
  assert.equal(notCounted, 1);
  assert.deepEqual(fleetWaitingRows(fleet, null, now).rows, [], "no rows until Buzz says who is signed in");
});

function deployCtx({ switches = true, joinable = true, listed = true, visit = { status: "opened" } } = {}) {
  let selected = A;
  const joined = [];
  const running = [{ pubkey: SCOUT, relay: A }];
  const ctx = {
    reflect: { get: (name) => name === "navigation"
      ? { open: async (target) => { ctx.opened = target; if (switches) selected = target.scope.communityOrigin; return visit ?? undefined; } }
      : name === "communityReader" ? { snapshot: () => ({ viewer: VIEWER, selected }) } : undefined },
    agents: {
      joinable: () => (joinable && selected === B ? [{ pubkey: SCOUT, key: "buzz-key-1" }] : []),
      join: async (key) => { joined.push(key); if (listed) running.push({ pubkey: SCOUT, relay: `${B}/` }); return { notes: [] }; },
      list: () => running.push({ pubkey: SCOUT, relay: B }),
      snapshot: () => ({ running }),
    },
  };
  return { ctx, joined };
}
const scout = { pubkey: SCOUT, name: "Scout" };
const opts = { viewerKey: () => VIEWER, wait: async () => {}, switchMs: 30 };

test("deploy switches to the destination, joins once with Buzz's own key, and confirms the membership", async () => {
  const { ctx, joined } = deployCtx();
  const result = await fleetDeploy(ctx, opts, scout, B);
  assert.equal(ctx.opened.scope.communityOrigin, B);
  assert.deepEqual(joined, ["buzz-key-1"], "the key from joinable(), not the pubkey");
  assert.deepEqual(result, { agent: SCOUT, communityId: B, confirmed: true });
});

test("deploy never joins when Buzz doesn't switch, or won't offer the agent there", async () => {
  const still = deployCtx({ switches: false });
  await assert.rejects(fleetDeploy(still.ctx, opts, scout, B), /didn't switch/);
  assert.deepEqual(still.joined, []);
  const refused = deployCtx({ joinable: false });
  await assert.rejects(fleetDeploy(refused.ctx, opts, scout, B), /won't add Scout/);
  assert.deepEqual(refused.joined, []);
});

test("a join Buzz accepted but doesn't list yet comes back unconfirmed, so the screen offers a check, not a second join", async () => {
  const { ctx, joined } = deployCtx({ listed: false });
  const result = await fleetDeploy(ctx, opts, scout, B);
  assert.equal(result.confirmed, false);
  assert.equal(joined.length, 1);
});

test("the dock entry is Command Center, and the shipped plugin carries no sample fleet", () => {
  const pages = [];
  const child = { react: stubReact(), pages: { register: (page) => { pages.push(page); return () => {}; } } };
  const part = fleetPart(child, { ctx: { reflect: { get: () => undefined } } });
  assert.equal(pages.length, 1);
  assert.deepEqual([pages[0].id, pages[0].title, pages[0].primary, pages[0].placement], [FLEET_PAGE, FLEET_TITLE, true, "dock"]);
  assert.equal(FLEET_TITLE, "Command Center");
  assert.equal(part.store.snapshot().snapshot, null, "no data yet means loading, never samples");
  part.dispose();
  const shipped = readFileSync(new URL("../plugins/staff/plugin.js", import.meta.url), "utf8");
  assert.ok(!/fleetFixture|fleetReviewInput|example\.org/.test(shipped.slice(shipped.indexOf("// ---- fleet:"), shipped.indexOf("// ---- end fleet ----"))));
});

test("Buzz resolving the visit as failed, cancelled or superseded stops deploy before it joins, even if the community switched", async () => {
  for (const visit of [{ status: "failed", reason: "denied" }, { status: "cancelled" }, { status: "superseded" }]) {
    const { ctx, joined } = deployCtx({ visit });
    await assert.rejects(fleetDeploy(ctx, opts, scout, B), /couldn't open it: this account can't open it|cancelled|Something else opened first/);
    assert.deepEqual(joined, [], visit.status);
  }
});

test("a pending join survives leaving the page: no second join, and a later check confirms it", async () => {
  const joins = fleetJoins();
  const { ctx, joined } = deployCtx({ listed: false });
  const first = await fleetDeploy(ctx, { ...opts, joins }, scout, B);
  assert.equal(first.confirmed, false);
  assert.equal(joins.get(VIEWER, SCOUT, B), "pending");
  // The page remounts (a new screen, same slot): Add again is refused, nothing joins twice.
  await assert.rejects(fleetDeploy(ctx, { ...opts, joins }, scout, B), /already added there/);
  assert.equal(joined.length, 1);
  ctx.agents.list(); // the roster catches up
  assert.equal(fleetMember(ctx, SCOUT, B), true);
});

test("a second Add while Buzz is still joining never reaches Buzz, and the row reads Adding until it returns", async () => {
  const joins = fleetJoins();
  const { ctx, joined } = deployCtx({ listed: false });
  let release;
  const join = ctx.agents.join;
  ctx.agents.join = (key) => new Promise((resolve) => { release = () => resolve(join(key)); });
  const first = fleetDeploy(ctx, { ...opts, joins }, scout, B);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(joins.get(VIEWER, SCOUT, B), "adding");
  await assert.rejects(fleetDeploy(ctx, { ...opts, joins }, scout, B), /already being added/);
  release();
  await first;
  assert.equal(joined.length, 1);
  assert.equal(joins.get(VIEWER, SCOUT, B), "pending");
});

test("deploy needs Buzz to say it opened the destination; a host that reports nothing adds nothing", async () => {
  const joins = fleetJoins();
  const { ctx, joined } = deployCtx({ visit: null });
  await assert.rejects(fleetDeploy(ctx, { ...opts, joins }, scout, B), /didn't confirm it opened/);
  assert.deepEqual(joined, []);
  assert.equal(joins.get(VIEWER, SCOUT, B), null, "nothing reserved after a refusal: Add stays available");
});

test("Buzz joining then throwing \"added but isn't shown yet\" stays on Check membership: two clicks, one join, then confirmed", async () => {
  const joins = fleetJoins();
  const { ctx, joined } = deployCtx({ listed: false });
  const join = ctx.agents.join;
  ctx.agents.join = async (key) => { await join(key); throw new Error("Scout was added but isn't shown yet"); };
  // Buzz's refresh failed, so its eligibility list is stale and still offers Scout across both clicks.
  await assert.rejects(fleetDeploy(ctx, { ...opts, joins }, scout, B), /isn't shown yet/);
  assert.equal(joins.get(VIEWER, SCOUT, B), "pending");
  await assert.rejects(fleetDeploy(ctx, { ...opts, joins }, scout, B), /already added there/);
  assert.equal(joined.length, 1);
  ctx.agents.list();
  assert.equal(fleetMember(ctx, SCOUT, B), true);
});

test("a join Buzz refuses, with the agent still offered there, brings Add back", async () => {
  const joins = fleetJoins();
  const { ctx } = deployCtx({ listed: false });
  ctx.agents.join = async () => { throw new Error("Scout is being deleted"); };
  await assert.rejects(fleetDeploy(ctx, { ...opts, joins }, scout, B), /being deleted/);
  assert.equal(joins.get(VIEWER, SCOUT, B), null);
});

test("two communities that share a first word stay apart: full names, and each incident opens its own thread", () => {
  const input = fleetReviewInput();
  const HB = "wss://harbor-bakery.communities.example.org", HS = "wss://harbor-supply.communities.example.org";
  input.communities.push({ id: HB, name: "Harbor Bakery", session: "live", roster: "read" }, { id: HS, name: "Harbor Supply", session: "live", roster: "read" });
  const stuck = (communityId, ch, th) => ({ communityId, pubkey: SCOUT, name: "Scout", bot: true, activity: { at: new Date(input.now - 50 * 60000).toISOString(), channelId: ch, threadId: th, summary: "Stuck", running: true } });
  input.members.push(stuck(HB, "ch-hb", "th-hb"), stuck(HS, "ch-hs", "th-hs"));
  input.device[0].relays.push(HB, HS);
  const view = fleetView(buildFleet(input));
  const issues = view.attention.filter((i) => i.agentPubkey === SCOUT && /^Scout in Harbor/.test(i.title));
  assert.deepEqual(issues.map((i) => i.title).sort(), ["Scout in Harbor Bakery", "Scout in Harbor Supply"]);
  const supply = issues.find((i) => i.title === "Scout in Harbor Supply");
  assert.deepEqual(supply.jump, { communityId: HS, channelId: "ch-hs", threadId: "th-hs" });
  assert.deepEqual(fleetOpenTarget(supply.jump, VIEWER).threadRootId, "th-hs");
});

const tileRows = (view, communityId) => view.agents.flatMap((agent) => agent.deployments.filter((d) => d.communityId === communityId).map((d) => ({ agent, d })));

test("Needs you keeps each incident in its community: Scout stuck in Bravo doesn't put Alpha on the list", () => {
  const view = fleetView(buildFleet(fleetReviewInput()));
  const places = fleetIssuePlaces(view.attention);
  assert.ok(places.has(`${SCOUT}@${B}`));
  assert.ok(!places.has(`${SCOUT}@${A}`), "Scout is working normally in Alpha");
});

test("a tile names who needs a look and why, counts down apart from warnings, and is never green with a missing reading", () => {
  const view = fleetView(buildFleet(fleetReviewInput()));
  const bravo = view.communities.find((c) => c.id === B);
  const rows = tileRows(view, B);
  assert.match(fleetTileHeadline(rows), /^Scout: .*50 minutes/);
  const ok = (name, state = "idle") => ({ agent: { name }, d: { health: "ok", state, evidence: [] } });
  const unknown = (name) => ({ agent: { name }, d: { health: "unknown", state: "unknown", evidence: [] } });
  const down = (name, text) => ({ agent: { name }, d: { health: "down", state: "stopped", evidence: [{ health: "down", text }] } });
  const warn = (name) => ({ agent: { name }, d: { health: "warning", state: "idle", evidence: [{ health: "warning", text: "Quiet for 3 hours" }] } });
  const live = { session: "live" };
  assert.deepEqual(fleetTileStatus(live, [ok("Ada"), unknown("Bo")]), { tone: "unknown", text: "1 not checked yet" });
  assert.deepEqual(fleetTileStatus(live, [ok("Ada", "working"), unknown("Bo"), unknown("Cy")]), { tone: "unknown", text: "2 not checked yet" }, "a missing reading outranks working, in plain words");
  assert.deepEqual(fleetTileStatus(live, [ok("Ada", "working"), ok("Bo")]), { tone: "working", text: "1 working" });
  assert.deepEqual(fleetTileStatus(live, [ok("Ada"), ok("Bo")]), { tone: "ok", text: "All quiet" });
  assert.deepEqual(fleetTileStatus(live, [down("Quarry Helper", "Stopped on Commerce Mac"), warn("Bo"), warn("Cy")]), { tone: "down", text: "1 down · 2 warnings" });
  assert.deepEqual(fleetTileStatus(live, [warn("Bo")]), { tone: "warning", text: "1 warning" });
  assert.equal(fleetTileHeadline([down("Quarry Helper", "Stopped on Commerce Mac"), warn("Bo")]), "Quarry Helper: Stopped on Commerce Mac (+1 more)");
  assert.equal(fleetTileHeadline([ok("Ada")]), null);
  assert.ok(bravo);
});

test("opening an agent from a community leads with its work there, not an incident elsewhere", () => {
  const fleet = buildFleet(fleetReviewInput());
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh: () => {} };
  const fromAlpha = walkText(fleetScreens(stubReact(), store, { memory: { selectedPubkey: SCOUT, focusCommunity: A, view: "agents" } }).CommandCenterPage({})).join(" ");
  assert.doesNotMatch(fromAlpha, /Needs a look in Bravo Goods/);
  assert.match(fromAlpha, /Open in Alpha Supply/);
  const fromIssue = walkText(fleetScreens(stubReact(), store, { memory: { selectedPubkey: SCOUT, focusCommunity: B, view: "agents" } }).CommandCenterPage({})).join(" ");
  assert.match(fromIssue, /Needs a look in Bravo Goods/);
});

function findButton(node, label) {
  if (node == null || typeof node !== "object") return null;
  if (Array.isArray(node)) { for (const c of node) { const f = findButton(c, label); if (f) return f; } return null; }
  if (typeof node.type === "function") {
    if (node.props?.onClick && walkText(node.props.children ?? []).join("") === label) return node;
    return findButton(node.type(node.props ?? {}), label);
  }
  return findButton(node.props?.children ?? [], label);
}

test("Edit from a community opens the editor in that community, not the agent's first deployment", async () => {
  const fleet = buildFleet(fleetReviewInput());
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh: () => {} };
  const edits = [];
  const page = fleetScreens(stubReact(), store, { memory: { selectedPubkey: SCOUT, focusCommunity: A, view: "agents" }, editAgent: async (agent, communityId) => { edits.push(communityId); } }).CommandCenterPage({});
  const edit = findButton(page, "Edit");
  assert.ok(edit, "Scout is editable from this computer");
  await edit.props.onClick();
  assert.deepEqual(edits, [A]);
});

test("an overview row leads with the agent that needs a look", () => {
  const at = Date.parse("2026-12-05T08:00:00Z");
  const C = "wss://cedar.communities.example.org";
  const agent = (pubkey, name, health, seen) => ({ pubkey, name, runs: "local", deployments: [{ communityId: C, health, state: "idle",
    evidence: health === "warning" ? [{ health: "warning", source: "buzz", text: "Quiet for 2 hours" }] : [], lastSeen: { at: seen, source: "buzz" } }] });
  const fleet = { at: new Date(at).toISOString(), communities: [{ id: C, name: "Cedar Goods", session: "live" }], attention: [],
    agents: [agent("b".repeat(64), "Older", "warning", "2026-12-05T06:00:00Z"), agent("c".repeat(64), "Newer", "ok", "2026-12-05T07:59:30Z")] };
  const view = fleetView(fleet);
  assert.equal(tileRows(view, C).length, 2);
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh: () => {} };
  const text = walkText(fleetScreens(stubReact(), store, { memory: {} }).CommandCenterPage({})).join(" ");
  assert.match(text, /Cedar Goods Older: Quiet for 2 hours/, "the warning agent leads its community's line");
  assert.match(text, /1 warning 2 agents/);
});

/** The first element (before it is drawn) that `pred` accepts, expanding function components on the way down. */
function findElement(node, pred) {
  if (node == null || typeof node !== "object") return null;
  if (Array.isArray(node)) { for (const c of node) { const hit = findElement(c, pred); if (hit) return hit; } return null; }
  if (pred(node)) return node;
  if (typeof node.type === "function") return findElement(node.type(node.props ?? {}), pred);
  for (const c of node.props?.children ?? []) { const hit = findElement(c, pred); if (hit) return hit; }
  return null;
}

test("Overview lands first: one line per community with who is working and what is down, a line per provider", () => {
  const at = Date.parse("2026-12-05T08:00:00Z");
  const K = "wss://black4.communities.example.org", C = "wss://cedar.communities.example.org";
  const deployment = (communityId, health, state, extra = {}) => ({ communityId, health, state, evidence: [], lastSeen: { at: "2026-12-05T07:59:00Z", source: "buzz" }, ...extra });
  const fleet = { at: new Date(at).toISOString(), attention: [],
    communities: [{ id: K, name: "Black 4", session: "live" }, { id: C, name: "Cedar Goods", session: "live", business: { id: "c", name: "Cedar Goods Inc" } }],
    agents: [
      { pubkey: "d".repeat(64), name: "Black 4 Chief", runs: "local", deployments: [deployment(K, "ok", "working", { current: { channelId: "ch-k", summary: "Working", since: "2026-12-05T07:50:00Z" } })] },
      { pubkey: "e".repeat(64), name: "Black 4 Ops", runs: "unknown", deployments: [deployment(K, "down", "stopped", { evidence: [{ health: "down", source: "host", text: "Stopped on the Mac" }] })] },
      { pubkey: "g".repeat(64), name: "Cedar Helper", runs: "local", deployments: [deployment(C, "ok", "idle")] },
    ] };
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh: () => {} };
  const text = walkText(fleetScreens(stubReact(), store, { memory: {} }).CommandCenterPage({})).join(" ");
  assert.match(text, /Overview Agents Waiting on you Subscriptions/);
  assert.match(text, /Black 4 Black 4 Ops: Stopped on the Mac 1 down 1 working 2 agents/);
  assert.match(text, /Cedar Goods Cedar Goods Inc 1 agent/);
  assert.match(text, /Waiting on you Nothing waiting Nothing is waiting on you/, "nothing waiting reads plainly, first");
  assert.doesNotMatch(text, /Needs you/, "no alerts, no alerts section");
  assert.doesNotMatch(text, /in Needs you|Healthy/, "the status chips live on Agents, not the landing view");
});

test("a stuck turn Buzz couldn't place offers Open in the community, never Open the conversation", () => {
  const input = fleetReviewInput();
  const C = "wss://cedar.communities.example.org";
  input.communities.push({ id: C, name: "Cedar Goods", session: "live", roster: "read" });
  input.device[0].relays.push(C);
  input.members.push({ communityId: C, pubkey: SCOUT, name: "Scout", bot: true, activity: { at: new Date(input.now - 50 * 60000).toISOString(), summary: "Stuck", running: true } });
  const fleet = buildFleet(input);
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh: () => {} };
  const page = fleetScreens(stubReact(), store, { memory: { selectedPubkey: SCOUT, focusCommunity: C, view: "agents" } }).CommandCenterPage({});
  const text = walkText(page).join(" ");
  assert.match(text, /Needs a look in Cedar Goods/);
  assert.equal(findButton(page, "Open the conversation"), null);
  assert.ok(findButton(page, "Open in Cedar Goods"));
});

test("Ask in #channel opens the scoped conversation, pre-addresses via insertMention({pubkey,name}), checks return value, matches existing recipients by pubkey, focuses, and never sends", async () => {
  let clock = 1_000_000;
  let openStatus = "opened";
  const openedTargets = [];
  const registeredTools = [];
  const ctx = {
    react: stubReact(),
    relay: { snapshot: () => ({ viewer: VIEWER, origin: A, session: null }) },
    navigation: {
      open: async (target) => {
        openedTargets.push(target);
        return { status: openStatus };
      },
    },
    conversation: {
      registerTool: (tool) => {
        registeredTools.push(tool);
        return () => {};
      },
    },
  };
  const notices = [];
  const handoff = fleetCreateAskHandoff(ctx, { ttlMs: 15_000, now: () => clock, onNotice: (n) => notices.push(n) });
  assert.equal(registeredTools.length, 1);
  assert.equal(registeredTools[0].id, "black4-ask-agent");

  // 1. Happy path: opens conversation, inserts mention, focuses, never sends, consumes once.
  const res = await handoff.ask({ agent: { pubkey: SCOUT, name: "Scout" }, target: { communityId: A, channelId: "ch-sales", channelName: "#sales" } });
  assert.equal(res.ok, true);
  assert.deepEqual(openedTargets[0], { version: 1, kind: "conversation", scope: { viewer: VIEWER, communityOrigin: A }, channelId: "ch-sales" });

  // Wrong channel / thread / viewer / community fail closed (request stays pending until matching target renders).
  assert.equal(handoff.tryConsume({ channelId: "ch-other", threadRootId: null, scope: `${A}:${VIEWER}`, recipients: [], insertMention: () => true, focus: () => {} }), false);
  assert.equal(handoff.tryConsume({ channelId: "ch-sales", threadRootId: "t1", scope: `${A}:${VIEWER}`, recipients: [], insertMention: () => true, focus: () => {} }), false);
  assert.equal(handoff.tryConsume({ channelId: "ch-sales", threadRootId: null, scope: `${A}:${"2".repeat(64)}`, recipients: [], insertMention: () => true, focus: () => {} }), false);
  assert.equal(handoff.tryConsume({ channelId: "ch-sales", threadRootId: null, scope: `${B}:${VIEWER}`, recipients: [], insertMention: () => true, focus: () => {} }), false);

  // Accepted insertMention with another recipient already in the draft inserts Scout, focuses, never calls send, and consumes once.
  const OTHER = "f".repeat(64);
  let focused = 0;
  const inserted = [];
  let sent = 0;
  const ok = handoff.tryConsume({
    channelId: "ch-sales",
    threadRootId: null,
    scope: `${A}:${VIEWER}`,
    recipients: [{ pubkey: OTHER, name: "Other" }],
    insertMention: (arg) => { inserted.push(arg); return true; },
    focus: () => { focused += 1; },
    send: () => { sent += 1; },
  });
  assert.equal(ok, true);
  assert.deepEqual(inserted, [{ pubkey: SCOUT, name: "Scout" }]);
  assert.equal(focused, 1);
  assert.equal(sent, 0, "never sends on the customer's behalf");
  assert.equal(handoff.peek(), null, "consumed once");

  // 2. Declined insertMention (false) clears pending immediately, tells customer to mention manually, and a second render without another click does NOT retry.
  await handoff.ask({ agent: { pubkey: SCOUT, name: "Scout" }, target: { communityId: A, channelId: "ch-sales", channelName: "#sales" } });
  let declineCalls = 0;
  assert.equal(handoff.tryConsume({ channelId: "ch-sales", threadRootId: null, scope: `${A}:${VIEWER}`, recipients: [], insertMention: () => { declineCalls += 1; return false; }, focus: () => { focused += 1; } }), false);
  assert.equal(handoff.peek(), null, "cleared immediately on decline");
  assert.equal(focused, 1, "does not focus on decline");
  assert.equal(notices.length, 1);
  assert.equal(notices[0].message, "Channel opened. Mention Scout to ask.");
  // Second render without another click must NOT call insertMention again.
  assert.equal(handoff.tryConsume({ channelId: "ch-sales", threadRootId: null, scope: `${A}:${VIEWER}`, recipients: [], insertMention: () => { declineCalls += 1; return true; }, focus: () => { focused += 1; } }), false);
  assert.equal(declineCalls, 1);

  // 3. Throwing insertMention also clears pending immediately, notifies customer, and never retries on a second render.
  await handoff.ask({ agent: { pubkey: SCOUT, name: "Scout" }, target: { communityId: A, channelId: "ch-sales", channelName: "#sales" } });
  let throwCalls = 0;
  assert.equal(handoff.tryConsume({ channelId: "ch-sales", threadRootId: null, scope: `${A}:${VIEWER}`, recipients: [], insertMention: () => { throwCalls += 1; throw new Error("boom"); }, focus: () => { focused += 1; } }), false);
  assert.equal(handoff.peek(), null, "cleared immediately on exception");
  assert.equal(notices.length, 2);
  assert.equal(handoff.tryConsume({ channelId: "ch-sales", threadRootId: null, scope: `${A}:${VIEWER}`, recipients: [], insertMention: () => { throwCalls += 1; return true; }, focus: () => { focused += 1; } }), false);
  assert.equal(throwCalls, 1);

  // 4. Already-addressed draft with another recipient + Scout (case-insensitive pubkey): skip insertMention, still focus.
  await handoff.ask({ agent: { pubkey: SCOUT, name: "Scout" }, target: { communityId: A, channelId: "ch-sales" } });
  let duplicateCalls = 0;
  const deduped = handoff.tryConsume({
    channelId: "ch-sales",
    threadRootId: null,
    scope: `${A}:${VIEWER}`,
    recipients: [{ pubkey: OTHER, name: "Other" }, { pubkey: SCOUT.toUpperCase(), name: "Scout" }],
    insertMention: () => { duplicateCalls += 1; return true; },
    focus: () => { focused += 1; },
  });
  assert.equal(deduped, true);
  assert.equal(duplicateCalls, 0);
  assert.equal(focused, 2);

  // 5. Cancelled, superseded, and undefined opens all fail closed and clear pending immediately so later visits never inject a stale mention.
  openStatus = "cancelled";
  await assert.rejects(() => handoff.ask({ agent: { pubkey: SCOUT, name: "Scout" }, target: { communityId: A, channelId: "ch-sales" } }), /cancelled/i);
  assert.equal(handoff.peek(), null);
  openStatus = "superseded";
  await assert.rejects(() => handoff.ask({ agent: { pubkey: SCOUT, name: "Scout" }, target: { communityId: A, channelId: "ch-sales" } }), /opened first/i);
  assert.equal(handoff.peek(), null);
  openStatus = undefined;
  await assert.rejects(() => handoff.ask({ agent: { pubkey: SCOUT, name: "Scout" }, target: { communityId: A, channelId: "ch-sales" } }), /confirm/i);
  assert.equal(handoff.peek(), null);

  // 6. TTL expiry fails closed.
  openStatus = "opened";
  await handoff.ask({ agent: { pubkey: SCOUT, name: "Scout" }, target: { communityId: A, channelId: "ch-sales" } });
  clock += 20_000;
  assert.equal(handoff.tryConsume({ channelId: "ch-sales", threadRootId: null, scope: `${A}:${VIEWER}`, recipients: [], insertMention: () => true, focus: () => {} }), false);
  assert.equal(fleetMatchesAskTarget(null, null, null), false);
  handoff.dispose();
});

test("Ask in #channel matches real Buzz ComposerToolProps `scope` (`${origin}:${viewer}`) exactly, rejecting prefix collisions", async () => {
  const ctx = {
    react: stubReact(),
    relay: { snapshot: () => ({ viewer: VIEWER, origin: A, session: null }) },
    navigation: { open: async () => ({ status: "opened" }) },
    conversation: { registerTool: () => () => {} },
  };
  const handoff = fleetCreateAskHandoff(ctx, { viewerKey: () => VIEWER });
  await handoff.ask({ agent: { pubkey: SCOUT, name: "Scout" }, target: { communityId: A, channelId: "ch-sales" } });

  const inserted = [];
  // Prefix-collision origin must NOT match (real ComposerToolProps have only `scope`, no `viewer`/`communityOrigin`).
  assert.equal(handoff.tryConsume({
    channelId: "ch-sales",
    threadRootId: null,
    scope: `${A}.other:${VIEWER}`,
    recipients: [],
    insertMention: (m) => { inserted.push(m); return true; },
    focus: () => {},
  }), false);
  assert.equal(handoff.tryConsume({
    channelId: "ch-sales",
    threadRootId: null,
    scope: "disconnected",
    recipients: [],
    insertMention: (m) => { inserted.push(m); return true; },
    focus: () => {},
  }), false);
  assert.equal(inserted.length, 0);

  // Exact `${origin}:${viewer}` matches and inserts once.
  assert.equal(handoff.tryConsume({
    channelId: "ch-sales",
    threadRootId: null,
    scope: `${A}:${VIEWER}`,
    recipients: [],
    insertMention: (m) => { inserted.push(m); return true; },
    focus: () => {},
  }), true);
  assert.deepEqual(inserted, [{ pubkey: SCOUT, name: "Scout" }]);
  handoff.dispose();
});

test("pins stay put: leaving the page keeps them, and a restart reads them back for the same person only", () => {
  const fleet = buildFleet(fleetReviewInput());
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh: () => {} };
  // A React stub whose setters run their updater, so the page's own toggle code runs.
  const react = () => ({ ...stubReact(), useState: (init) => { let v = typeof init === "function" ? init() : init; return [v, (next) => { v = typeof next === "function" ? next(v) : next; }]; } });
  const findLabel = (node, label) => {
    if (node == null || typeof node !== "object") return null;
    if (Array.isArray(node)) { for (const c of node) { const f = findLabel(c, label); if (f) return f; } return null; }
    if (node.props?.label === label || node.props?.["aria-label"] === label) return node;
    if (typeof node.type === "function") return findLabel(node.type(node.props ?? {}), label);
    return findLabel(node.props?.children ?? [], label);
  };
  const disk = new Map();
  const storage = () => ({ getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v), removeItem: (k) => disk.delete(k) });
  const pinsFor = (who) => fleetPins(() => who, storage);
  const memory = { view: "agents" };
  const page = (mem, pins) => fleetScreens(react(), store, { memory: { view: "agents", ...mem }, pins }).CommandCenterPage({});

  const first = page(memory, pinsFor(VIEWER));
  const pin = findLabel(first, "Pin Bravo Goods");
  assert.ok(pin, "each community offers Pin");
  pin.props.onClick({ stopPropagation() {} });

  assert.ok(findLabel(page(memory, pinsFor(VIEWER)), "Unpin Bravo Goods"), "coming back to the page keeps the pin");
  assert.ok(findLabel(page({}, pinsFor(VIEWER)), "Unpin Bravo Goods"), "a restart reads the pin back from this computer");
  assert.ok(findLabel(page({}, pinsFor("2".repeat(64))), "Pin Bravo Goods"), "another Buzz identity on the same computer starts clean");

  findLabel(page({}, pinsFor(VIEWER)), "Unpin Bravo Goods").props.onClick({ stopPropagation() {} });
  assert.ok(findLabel(page({}, pinsFor(VIEWER)), "Pin Bravo Goods"), "unpinning is saved too");
  assert.equal(disk.size, 0, "no pins leaves nothing on disk");
});

test("Add to community names the destination before joining and explains unavailable agents in their drawer", async () => {
  const input = fleetReviewInput();
  const destination = "wss://delta.example.org";
  input.communities.push({ id: destination, name: "Delta Market", session: "live", roster: "read" });
  const fleet = buildFleet(input);
  const store = { snapshot: () => ({ snapshot: fleet }), subscribe: () => () => {}, refresh() {} };
  const memory = { selectedPubkey: SCOUT };
  const requests = [];
  const { CommandCenterPage } = fleetScreens(stubReact(), store, {
    memory,
    deployAgent: async (agent, communityId) => {
      requests.push([agent.pubkey, communityId]);
      return { confirmed: true };
    },
  });
  const button = (label) => findButton(CommandCenterPage({}), label);
  button("Add to community").props.onClick();
  const picker = CommandCenterPage({});
  assert.match(walkText(picker).join(" "), /Add Scout to a community/);
  assert.equal(requests.length, 0, "opening the picker never joins a community");
  const add = findButton(picker, "Add");
  assert.equal(add.props["aria-label"], "Add Scout to Delta Market");
  add.props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(requests, [[SCOUT, destination]]);

  memory.selectedPubkey = "b".repeat(64);
  assert.equal(button("Add to community"), null);
  assert.match(walkText(CommandCenterPage({})).join(" "), /owner manages community access/);
});

/** A React stub that keeps the page's own state across renders (hooks by call order), so clicks change what renders. */
function statefulPage(store, bridge) {
  const slots = [];
  let index = 0;
  let live = false;
  const react = {
    ...stubReact(),
    useState: (init) => {
      if (!live) return [typeof init === "function" ? init() : init, () => {}]; // kit parts: not under test
      const i = index++;
      if (!(i in slots)) slots[i] = typeof init === "function" ? init() : init;
      return [slots[i], (next) => { slots[i] = typeof next === "function" ? next(slots[i]) : next; }];
    },
  };
  const { CommandCenterPage } = fleetScreens(react, store, bridge);
  return () => { index = 0; live = true; try { return CommandCenterPage({}); } finally { live = false; } };
}
function findNode(node, test) {
  if (node == null || typeof node !== "object") return null;
  if (Array.isArray(node)) { for (const c of node) { const f = findNode(c, test); if (f) return f; } return null; }
  if (test(node)) return node;
  if (typeof node.type === "function") return findNode(node.type(node.props ?? {}), test);
  return findNode(node.props?.children ?? [], test);
}
function commandCenterInput() {
  const input = fleetReviewInput();
  const at = new Date(input.now - 10 * 60000).toISOString();
  input.members.push({ communityId: A, pubkey: "e".repeat(64), name: "Ledger", bot: true, presence: "online", activity: { at, channelId: "ch-l", summary: "Filed the report", running: false } });
  input.hosts = [{ id: "cloud-h", label: "Harbor Cloud", kind: "cloud", healthy: null, needsApproval: true, checkedAt: at,
    agents: [{ pubkey: "f".repeat(64), name: "Porter", running: true, relays: [A] }] }];
  return input;
}

test("every count in the strip is what clicking it shows, in the community you picked", () => {
  const fleet = buildFleet(commandCenterInput());
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh() {} };
  const render = statefulPage(store, { memory: { view: "agents" } });
  const strip = () => findNode(render(), (n) => Array.isArray(n.props?.segments));
  const shown = () => {
    const line = walkText(render()).find((t) => /^Showing \d+ of \d+/.test(t));
    const m = line?.match(/^Showing (\d+) of (\d+)( in [^·]+)?/);
    return m ? { rows: Number(m[1]), of: Number(m[2]), scope: m[3]?.trim() ?? null } : null;
  };
  const check = (where) => {
    const { lead, segments, onSelect } = strip().props;
    for (const seg of segments) {
      onSelect(seg.id);
      const after = shown();
      assert.ok(after, `clicking ${seg.label} shows the agents`);
      assert.equal(after.rows, seg.count, `${where}: ${seg.label} says ${seg.count} and shows ${after.rows}`);
      assert.equal(lead, `${after.of} agent${after.of === 1 ? "" : "s"}${after.scope ? ` ${after.scope}` : ""}`, `${where}: the strip says what it counts`);
      strip().props.onSelect(null);
    }
    return Object.fromEntries(segments.map((s) => [s.id, s.count]));
  };
  const everywhere = check("all communities");
  assert.equal(everywhere.ok, 2);
  // Picking a community (its row in the rail) scopes the counts with the list.
  findNode(render(), (n) => n.props?.label === "Bravo Goods" && typeof n.props?.onClick === "function").props.onClick();
  const bravo = check("Bravo Goods");
  assert.equal(bravo.ok, 0, "the healthy agents are elsewhere, so Bravo's strip says 0, not 2");
  assert.match(strip().props.lead, /in Bravo Goods$/);
});

test("Needs you counts alerts, and each alert leads somewhere: approve, see the agent, open the community", async () => {
  const fleet = buildFleet(commandCenterInput());
  let approvals = 0;
  const opened = [];
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh() {}, approve: async () => { approvals += 1; return true; } };
  const memory = { view: "agents" };
  const render = statefulPage(store, { memory, openTarget: (target) => { opened.push(target); } });
  const lane = () => findNode(render(), (n) => n.props?.title === "Needs you" && Array.isArray(n.props?.items));
  const { items, countLabel } = lane().props;
  assert.equal(countLabel(items.length), "3 alerts");
  const strip = findNode(render(), (n) => Array.isArray(n.props?.segments)).props;
  assert.equal(strip.segments.find((s) => s.id === "attention").label, "in Needs you", "the strip's number is agents, named so");
  const approval = items.find((i) => i.approval);
  assert.equal(approval.title, "Harbor Cloud needs your approval");
  assert.equal(approval.action, "Approve in browser");
  assert.ok(!items.some((i) => /isn't answering/.test(i.title)), "a host waiting for approval is never called down");
  lane().props.onAction(approval);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(approvals, 1);

  const stuck = lane().props.items.find((i) => i.agentPubkey === SCOUT);
  assert.equal(stuck.action, "See agent");
  lane().props.onSelect(stuck);
  assert.equal(memory.selectedPubkey, SCOUT, "the card opens the agent");

  const offline = lane().props.items.find((i) => /isn't connected/.test(i.title));
  assert.equal(offline.action, "Open in Buzz");
  assert.match(offline.detail, /reconnect/);
  lane().props.onSelect(offline);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(opened, [{ communityId: "wss://charlie.communities.example.org" }], "the card opens the community, not nothing");
});

test("Runs on is one label, and grouping by community lists an agent under every community it is in", () => {
  const fleet = buildFleet(commandCenterInput());
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh() {} };
  const render = statefulPage(store, { memory: { view: "agents" } });
  const table = () => findNode(render(), (n) => n.props?.label === "Fleet agents" && Array.isArray(n.props?.columns));
  const runs = table().props.columns.find((c) => c.key === "runs");
  const porter = fleetView(fleet).agents.find((a) => a.name === "Porter");
  const cell = walkText(runs.render({ agent: porter }));
  assert.deepEqual(cell.filter((t) => t.trim()), ["Harbor Cloud"], "one label, not the place twice");
  const scout = fleetView(fleet).agents.find((a) => a.name === "Scout");
  assert.deepEqual(walkText(runs.render({ agent: scout })).filter((t) => t.trim()), ["This Mac"], "This Mac once, not This Mac / This Mac");
  const group = findNode(render(), (n) => n.props?.label === "Group by");
  assert.ok(group.props.options.some((o) => o.id === "host" && o.label === "Group: Runs on"));
  group.props.onChange("community");
  const groups = table().props.groups;
  const scoutIn = groups.filter((g) => g.rows.some((r) => r.id === SCOUT)).map((g) => g.label).sort();
  assert.deepEqual(scoutIn, ["Alpha Supply", "Bravo Goods"]);
  const keys = groups.flatMap((g) => g.rows.map((r) => r.key ?? r.id));
  assert.equal(new Set(keys).size, keys.length, "row keys stay unique when an agent is in two groups");
});

test("agents nobody runs or has heard from in 30 days are retired: off the counts, tiles and alerts until asked for", () => {
  const input = commandCenterInput();
  const day = 24 * 60 * 60 * 1000;
  const OLD = "1a".repeat(32), NEVER = "1b".repeat(32), FRESH_HOST = "1c".repeat(32);
  input.members.push(
    { communityId: A, pubkey: OLD, name: "Old Helper", bot: true, presence: "offline", activity: { at: new Date(input.now - 60 * day).toISOString(), channelId: "ch-o", summary: "Long ago", running: true } },
    { communityId: A, pubkey: NEVER, name: "Never Used", bot: true, presence: "offline" },
    { communityId: A, pubkey: FRESH_HOST, name: "New On Host", bot: true, presence: "offline" },
  );
  input.hosts.push({ id: "m1", label: "Machine One", kind: "hardware", healthy: true, checkedAt: new Date(input.now).toISOString(), agents: [{ pubkey: FRESH_HOST, name: "New On Host", running: true, relays: [A] }] });
  const fleet = buildFleet(input);
  const byName = (name) => fleet.agents.find((a) => a.name === name);
  assert.ok(byName("Old Helper").retired, "60 days quiet, nothing running it");
  assert.match(byName("Old Helper").retired.since, /T/);
  assert.deepEqual(byName("Never Used").retired, { since: null }, "never heard from, nothing running it");
  assert.equal(byName("New On Host").retired, undefined, "a host running it keeps it active, even with no turn yet");
  assert.equal(byName("Ledger").retired, undefined);
  assert.ok(!fleet.attention.some((i) => i.agentPubkey === OLD), "an ancient turn that never ended is not a call on anyone's time");
  const alpha = fleet.communities.find((c) => c.id === A);
  assert.equal(alpha.counts.agents, fleet.agents.filter((a) => !a.retired && a.deployments.some((d) => d.communityId === A)).length);

  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh() {} };
  const render = statefulPage(store, { memory: { view: "agents" } });
  // Grouped by team by default: the rows sit in the team sections.
  const names = () => { const t = findNode(render(), (n) => n.props?.label === "Fleet agents").props; return [...t.rows, ...(t.groups ?? []).flatMap((g) => g.rows)].map((r) => r.agent.name); };
  assert.ok(!names().includes("Old Helper") && !names().includes("Never Used"), "hidden by default");
  assert.ok(names().includes("New On Host"));
  const strip = findNode(render(), (n) => Array.isArray(n.props?.segments)).props;
  assert.equal(strip.lead, `${fleet.agents.length - 2} agents`, "the strip leaves them out");
  findButton(render(), "Show 2 retired").props.onClick();
  assert.ok(names().includes("Old Helper"), "one switch brings them back");
  const table = findNode(render(), (n) => n.props?.label === "Fleet agents");
  const health = table.props.columns.find((c) => c.key === "health");
  const old = fleetView(fleet).agents.find((a) => a.name === "Old Helper");
  assert.ok(walkText(health.render({ agent: old })).includes("Retired"));
  assert.ok(findButton(render(), "Hide 2 retired"));
});

test("agent drawer shows per-community edit confirmation and flags stale community profiles", () => {
  const input = commandCenterInput();
  const scoutDev = input.device.find((d) => d.pubkey === SCOUT);
  scoutDev.name = "Scout v2";
  scoutDev.relays.push("wss://charlie.communities.example.org");
  input.members.find((m) => m.pubkey === SCOUT && /alpha/.test(m.communityId)).name = "Scout v2";
  input.members.find((m) => m.pubkey === SCOUT && /bravo/.test(m.communityId)).name = "Scout";
  const fleet = buildFleet(input);
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh() {} };
  const render = statefulPage(store, { memory: { selectedPubkey: SCOUT }, editAgent: () => {} });
  const text = walkText(render()).join(" ");
  assert.match(text, /Confirmed in Alpha Supply/);
  assert.match(text, /Still shows "Scout" in Bravo Goods/);
  assert.match(text, /Open Charlie Farms to confirm/);
  assert.match(text, /Profile confirmed/);
  assert.match(text, /Shows "Scout" instead of "Scout v2"/);
});

test("host deploy creates a per-community agent with config.definition and definition.apply fans out across separate VMs", async () => {
  const alphaKey = "d".repeat(64);
  const bravoKey = "e".repeat(64);
  const charlieKey = "f".repeat(64);
  const C = "wss://charlie.communities.example.org";
  const hosts = [
    { id: "vm-alpha", label: "Alpha Cloud VM", kind: "cloud" },
    { id: "vm-bravo", label: "Bravo Cloud VM", kind: "cloud" },
  ];
  const input = commandCenterInput();
  input.hosts.push(
    {
      id: "vm-alpha", label: "Alpha Cloud VM", kind: "cloud", healthy: true, checkedAt: new Date(input.now - 10_000).toISOString(),
      agents: [{ pubkey: alphaKey, name: "Specialist", harness: "claude", model: "claude-opus-5-5", running: true, relays: [A],
        definition: { id: "def-spec", revision: 1, appliedRevision: 1 } }],
    },
    {
      id: "vm-bravo", label: "Bravo Cloud VM", kind: "cloud", healthy: true, checkedAt: new Date(input.now - 10_000).toISOString(),
      agents: [{ pubkey: bravoKey, name: "Specialist", harness: "claude", model: "claude-opus-5-5", running: true, relays: [B],
        definition: { id: "def-spec", revision: 1, appliedRevision: 1 } }],
    },
  );
  const fleet = buildFleet(input);
  const alphaAgent = fleet.agents.find((a) => a.pubkey === alphaKey);
  const calls = [];
  const createdCalls = [];
  let selected = A;
  const ctx = {
    reflect: { get: (name) => name === "communityReader" ? { snapshot: () => ({ selected, viewer: VIEWER }) } : name === "navigation" ? { open: async (target) => { selected = target.scope.communityOrigin; return { status: "opened" }; } } : null },
    agents: {
      types: () => [{ key: "black4/cloud-vm-alpha" }],
      create: async (args) => { createdCalls.push(args); return { pubkey: charlieKey }; },
    },
  };
  const askMachine = async (host, req) => {
    calls.push({ host: host.id, req });
    if (req.op === "instructions.get") return { ok: true, instructions: "Initial instructions" };
    if (req.op === "definition.apply") {
      return host.id === "vm-alpha"
        ? { ok: true, applied: "now", profilePublished: true, definition: { ...req.definition, appliedRevision: req.definition.revision } }
        : { ok: true, applied: "after-turn", definition: { ...req.definition, appliedRevision: 1 } };
    }
    return { ok: true };
  };

  // 1. Deploy alphaAgent to Charlie -> creates a new per-community agent with config.definition (never community.add)
  const joins = fleetJoins();
  const deployed = await fleetDeployHost(ctx, { hosts, askMachine, viewerKey: () => VIEWER, joins }, alphaAgent, C);
  assert.equal(deployed.confirmed, true);
  assert.equal(deployed.agent, charlieKey, "new community gets its own agent key");
  assert.equal(createdCalls.length, 1);
  assert.equal(createdCalls[0].type, "black4/cloud-vm-alpha");
  assert.deepEqual(createdCalls[0].config.definition, { id: "def-spec", revision: 1 });
  assert.equal(createdCalls[0].config.instructions, "Initial instructions");
  assert.ok(!calls.some((c) => c.req.op === "community.add"), "never uses legacy community.add");

  // 2. Edit instructions once on alphaAgent -> calls definition.apply with integer revision 2 on BOTH separate VMs
  const receipts = fleetReceipts();
  const saved = await fleetSaveHostEdit({ hosts, askMachine, receipts, snapshot: fleet }, alphaAgent, { instructions: "Always verify inventory first." });
  assert.equal(saved.revision, 2, "integer revision increments from 1 to 2");
  assert.equal(saved.targetCount, 2, "separate VMs sharing definition.id both receive definition.apply");
  const applyCalls = calls.filter((c) => c.req.op === "definition.apply");
  assert.equal(applyCalls.length, 2);
  assert.deepEqual(applyCalls[0].req.definition, { id: "def-spec", revision: 2 });
  assert.equal(receipts.forCommunity(alphaKey, A).state, "confirmed");
  assert.equal(receipts.forCommunity(alphaKey, B).state, "after-turn");

  // 3. Drawer renders per-community receipts from both hosts
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh() {} };
  const render = statefulPage(store, {
    memory: { selectedPubkey: alphaKey },
    saveHostEdit: async () => saved,
    syncReceipts: (pk) => receipts.get(pk),
    receiptFor: (pk, cid) => receipts.forCommunity(pk, cid),
  });
  const text = walkText(render()).join(" ");
  assert.match(text, /Updated in Alpha Supply/);
  assert.match(text, /After its turn in Bravo Goods/);
});

test("offline VM stays pending across full Buzz quit/reopen, waits on profilePending, and catches up automatically when it returns", async () => {
  const alphaKey = "8".repeat(64);
  const bravoKey = "9".repeat(64);
  const hosts = [
    { id: "vm-alpha", label: "Alpha Cloud VM", kind: "cloud" },
    { id: "vm-bravo", label: "Bravo Cloud VM", kind: "cloud" },
  ];
  const backing = new Map();
  const storage = () => ({
    getItem: (k) => backing.get(k) ?? null,
    setItem: (k, v) => backing.set(k, String(v)),
    removeItem: (k) => backing.delete(k),
  });

  const makeSnap = ({ bravoHealthy, alphaDef, bravoDef }) => {
    const input = commandCenterInput();
    input.hosts.push(
      {
        id: "vm-alpha", label: "Alpha Cloud VM", kind: "cloud", healthy: true, checkedAt: new Date(input.now - 10_000).toISOString(),
        agents: [{ pubkey: alphaKey, name: "Specialist", harness: "claude", running: true, relays: [A], definition: alphaDef }],
      },
      {
        id: "vm-bravo", label: "Bravo Cloud VM", kind: "cloud", healthy: bravoHealthy, checkedAt: new Date(input.now - 10_000).toISOString(),
        ...(bravoHealthy ? {} : { error: "Host offline" }),
        agents: [{ pubkey: bravoKey, name: "Specialist", harness: "claude", running: bravoHealthy, relays: [B], definition: bravoDef }],
      },
    );
    return buildFleet(input);
  };

  // 1. Bravo is offline when Joey edits once (r1 -> r2)
  const snapOffline = makeSnap({
    bravoHealthy: false,
    alphaDef: { id: "def-spec", revision: 1, appliedRevision: 1 },
    bravoDef: { id: "def-spec", revision: 1, appliedRevision: 1 },
  });
  const alphaAgent = snapOffline.agents.find((a) => a.pubkey === alphaKey);
  const appliedByHost = new Map();
  const askMachine = async (host, req) => {
    if (req.op === "definition.apply") {
      appliedByHost.set(host.id, { instructions: req.instructions, definition: req.definition });
      return { ok: true, applied: "now", profilePublished: true, definition: { ...req.definition, appliedRevision: req.definition.revision } };
    }
    return { ok: true };
  };
  const desiredBeforeReopen = fleetDesiredEdits(() => VIEWER, storage);
  const saved = await fleetSaveHostEdit({ hosts, askMachine, receipts: fleetReceipts(), desiredEdits: desiredBeforeReopen, snapshot: snapOffline }, alphaAgent, { instructions: "Always check stock first." });
  assert.equal(saved.revision, 2);
  assert.deepEqual(appliedByHost.get("vm-alpha")?.definition, { id: "def-spec", revision: 2 });
  assert.equal(appliedByHost.has("vm-bravo"), false, "offline Bravo was not called yet");

  // 2. Full quit & reopen: fresh desiredEdits + fresh empty receipts read back Alpha updated · Bravo pending
  const desiredAfterReopen = fleetDesiredEdits(() => VIEWER, storage);
  const snapReopen = makeSnap({
    bravoHealthy: false,
    alphaDef: { id: "def-spec", revision: 2, appliedRevision: 2 },
    bravoDef: { id: "def-spec", revision: 1, appliedRevision: 1 },
  });
  const reopenedAlpha = snapReopen.agents.find((a) => a.pubkey === alphaKey);
  const reopenedReceipts = fleetRevisionReceipts(desiredAfterReopen, snapReopen, reopenedAlpha);
  assert.equal(reopenedReceipts.find((r) => r.communityId === A).state, "confirmed");
  assert.equal(reopenedReceipts.find((r) => r.communityId === B).state, "pending");
  const storeReopen = { snapshot: () => ({ snapshot: snapReopen, loading: false, error: null }), subscribe: () => () => {}, refresh() {} };
  const textReopen = walkText(statefulPage(storeReopen, {
    memory: { selectedPubkey: alphaKey },
    syncReceipts: (pk, ag) => fleetRevisionReceipts(desiredAfterReopen, snapReopen, ag),
    receiptFor: (pk, cid, ag) => fleetRevisionReceipts(desiredAfterReopen, snapReopen, ag).find((r) => r.communityId === cid) ?? null,
  })()).join(" ");
  assert.match(textReopen, /Updated in Alpha Supply/);
  assert.match(textReopen, /Pending in Bravo Goods/);

  // 3. Bring Bravo back online: reconciler sends definition.apply(r2) without re-entering the edit
  const snapBravoBack = makeSnap({
    bravoHealthy: true,
    alphaDef: { id: "def-spec", revision: 2, appliedRevision: 2 },
    bravoDef: { id: "def-spec", revision: 1, appliedRevision: 1 },
  });
  const caughtUp = await fleetReconcilePendingEdits({ hosts, askMachine, receipts: fleetReceipts(), desiredEdits: desiredAfterReopen, snapshot: snapBravoBack });
  assert.equal(caughtUp.length, 1);
  assert.equal(appliedByHost.get("vm-bravo")?.instructions, "Always check stock first.");
  assert.deepEqual(appliedByHost.get("vm-bravo")?.definition, { id: "def-spec", revision: 2 });

  // 4. While Bravo is running r2 with profilePending: true, drawer does NOT call Bravo current yet
  const snapProfilePending = makeSnap({
    bravoHealthy: true,
    alphaDef: { id: "def-spec", revision: 2, appliedRevision: 2 },
    bravoDef: { id: "def-spec", revision: 2, appliedRevision: 2, profilePending: true },
  });
  const pendingReceipts = fleetRevisionReceipts(desiredAfterReopen, snapProfilePending, snapProfilePending.agents.find((a) => a.pubkey === alphaKey));
  assert.equal(pendingReceipts.find((r) => r.communityId === B).state, "pending");
  assert.match(pendingReceipts.find((r) => r.communityId === B).text, /Instructions updated · name pending/);

  // 4b. When Bravo is stopped (saved revision 2, appliedRevision null), drawer says Saved for next start
  const snapStopped = makeSnap({
    bravoHealthy: true,
    alphaDef: { id: "def-spec", revision: 2, appliedRevision: 2 },
    bravoDef: { id: "def-spec", revision: 2, appliedRevision: null },
  });
  const stoppedReceipts = fleetRevisionReceipts(desiredAfterReopen, snapStopped, snapStopped.agents.find((a) => a.pubkey === alphaKey));
  assert.equal(stoppedReceipts.find((r) => r.communityId === B).state, "pending");
  assert.match(stoppedReceipts.find((r) => r.communityId === B).text, /Saved for next start/);

  // 5. Once profilePending clears -> Updated in Alpha Supply · Updated in Bravo Goods,
  // even if Buzz stayed open with a stale in-memory "Pending" receipt from the initial offline save.
  const snapCaughtUp = makeSnap({
    bravoHealthy: true,
    alphaDef: { id: "def-spec", revision: 2, appliedRevision: 2 },
    bravoDef: { id: "def-spec", revision: 2, appliedRevision: 2 },
  });
  const staleInMemory = fleetReceipts();
  staleInMemory.record(alphaKey, [
    { communityId: A, state: "confirmed", text: "Updated (r2)" },
    { communityId: B, state: "pending", text: "Pending — host offline (r1 of r2)" },
  ]);
  const liveMerged = fleetEffectiveReceipts(staleInMemory, desiredAfterReopen, snapCaughtUp, alphaKey, snapCaughtUp.agents.find((a) => a.pubkey === alphaKey));
  assert.equal(liveMerged.find((r) => r.communityId === B).state, "confirmed", "live appliedRevision supersedes stale in-memory pending receipt while Buzz stays open");
  const storeDone = { snapshot: () => ({ snapshot: snapCaughtUp, loading: false, error: null }), subscribe: () => () => {}, refresh() {} };
  const textDone = walkText(statefulPage(storeDone, {
    memory: { selectedPubkey: alphaKey },
    syncReceipts: (pk, ag) => fleetEffectiveReceipts(staleInMemory, desiredAfterReopen, snapCaughtUp, pk, ag),
    receiptFor: (pk, cid, ag) => fleetEffectiveReceipts(staleInMemory, desiredAfterReopen, snapCaughtUp, pk, ag).find((r) => r.communityId === cid) ?? null,
  })()).join(" ");
  assert.match(textDone, /Updated in Alpha Supply/);
  assert.match(textDone, /Updated in Bravo Goods/);
  assert.doesNotMatch(textDone, /Pending in Bravo Goods/);
});

test("host deploy refuses to create an agent when reading instructions fails, and supports targeting a second VM", async () => {
  const alphaKey = "4".repeat(64);
  const newBravoKey = "5".repeat(64);
  const input = commandCenterInput();
  input.hosts.push(
    {
      id: "vm-alpha", label: "Alpha Cloud VM", kind: "cloud", healthy: true, checkedAt: new Date(input.now - 10_000).toISOString(),
      agents: [{ pubkey: alphaKey, name: "Specialist", harness: "claude", running: true, relays: [A] }],
    },
    {
      id: "vm-bravo", label: "Bravo Cloud VM", kind: "cloud", healthy: true, checkedAt: new Date(input.now - 10_000).toISOString(),
      agents: [],
    },
  );
  const fleet = buildFleet(input);
  const alphaAgent = fleet.agents.find((a) => a.pubkey === alphaKey);
  const hosts = [
    { id: "vm-alpha", label: "Alpha Cloud VM", kind: "cloud" },
    { id: "vm-bravo", label: "Bravo Cloud VM", kind: "cloud" },
  ];

  // 1. Add to community subview offers a host picker when multiple healthy hosts exist
  const store = { snapshot: () => ({ snapshot: fleet, loading: false, error: null }), subscribe: () => () => {}, refresh() {} };
  const addText = walkText(statefulPage(store, {
    memory: { selectedPubkey: alphaKey, addingFor: alphaKey },
    deployAgent: async () => ({ confirmed: true }),
  })()).join(" ");
  assert.match(addText, /Deploy on host/);
  assert.match(addText, /Alpha Cloud VM/);
  assert.match(addText, /Bravo Cloud VM/);

  // 2. If instructions.get fails, fleetDeployHost rejects and NEVER creates an empty-instructions agent
  let createdCalls = [];
  const ctx = {
    relay: { snapshot: () => ({ origin: B, viewer: VIEWER }) },
    reflect: { get: (k) => k === "communityReader" ? { snapshot: () => ({ selected: B }) } : null },
    navigation: { open: async () => ({ status: "opened" }) },
    agents: {
      types: () => [
        { key: "ai.black4/cloud-vm-alpha" },
        { key: "ai.black4/cloud-vm-bravo" },
      ],
      create: async (payload) => { createdCalls.push(payload); return { pubkey: newBravoKey }; },
    },
  };
  await assert.rejects(
    () => fleetDeployHost(ctx, {
      hosts,
      askMachine: async () => ({ ok: false, error: "Host timeout" }),
      viewerKey: () => VIEWER,
      joins: fleetJoins(),
    }, alphaAgent, B, "vm-bravo"),
    /Couldn't read Specialist's instructions/,
  );
  assert.equal(createdCalls.length, 0, "no agent is created when source instructions cannot be read");

  // 3. When instructions.get succeeds, deploying Alpha to Bravo on vm-bravo creates the agent on vm-bravo with Alpha's instructions
  const backing = new Map();
  const storage = () => ({
    getItem: (k) => backing.get(k) ?? null,
    setItem: (k, v) => backing.set(k, String(v)),
    removeItem: (k) => backing.delete(k),
  });
  const desiredEdits = fleetDesiredEdits(() => VIEWER, storage);
  const hostCalls = [];
  const res = await fleetDeployHost(ctx, {
    hosts,
    askMachine: async (host, req) => {
      hostCalls.push({ host: host.id, req });
      if (req.op === "instructions.get") return { ok: true, instructions: "Always quote net price." };
      return { ok: true, applied: "now" };
    },
    viewerKey: () => VIEWER,
    joins: fleetJoins(),
    desiredEdits,
  }, alphaAgent, B, "vm-bravo");
  assert.equal(res.hostId, "vm-bravo");
  assert.equal(createdCalls.length, 1);
  assert.equal(createdCalls[0].type, "ai.black4/cloud-vm-bravo");
  assert.equal(createdCalls[0].config.machine, "vm-bravo");
  assert.equal(createdCalls[0].config.instructions, "Always quote net price.");
  assert.deepEqual(createdCalls[0].config.definition, { id: res.definitionId, revision: 1 });
  assert.equal(hostCalls.find((c) => c.req.op === "definition.apply")?.host, "vm-alpha", "source agent on vm-alpha is stamped with the shared definition");
  const stored = desiredEdits.get(alphaAgent);
  assert.equal(stored.targets.find((t) => t.pubkey === alphaKey)?.hostId, "vm-alpha");
  assert.equal(stored.targets.find((t) => t.pubkey === newBravoKey)?.hostId, "vm-bravo");
});
