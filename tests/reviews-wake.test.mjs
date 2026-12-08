// A decision made in Buzz wakes the agent that posted the review, in the
// review's thread, so nobody has to tell it "approved". Fake MCP answers, a
// fake agents service and a hand-turned clock; fictional businesses only.
import assert from "node:assert/strict";
import test from "node:test";
import { freshPlugin, settle } from "./fakes.mjs";

const { reviewData, reviewWaker, reviewWakeText, reviewWakePlace, reviewWakeAgent, REVIEW_UNDO_MS } = await freshPlugin();

const OWNER = "a".repeat(64);
const AGENT = "b".repeat(64);
const OTHER = "c".repeat(64);
const ROOT = "d".repeat(64);
const MESSAGE = "e".repeat(64);
const ORIGIN = "https://crumb.communities.example";
const token = (n) => `b4rd_${String(n).padEnd(43, "x")}`;
const tool = (data, meta) => ({ structuredContent: { data }, content: [{ type: "text", text: JSON.stringify({ data }) }], ...(meta ? { _meta: { "ai.black4/review-card": meta } } : {}) });

/** A fictional review: a bakery's menu change with two items, decidable in the card. */
function bakery() {
  const item = (key) => ({ key, version: 1, threadId: ROOT, producer: { agentKey: AGENT, verified: { agentKey: true } }, title: `Change ${key}`, workType: "storefront_content", status: "awaiting_decision", decidable: true, decision: null,
    card: { question: `Change the ${key}?` } });
  return { kind: "black4_review", businessId: "business-crumb", businessName: "Crumb & Co", assetId: "rv_bakery", title: "Menu", version: 1,
    items: [item("hero"), item("price")], decideIn: "card" };
}

/** The store and the waker over a scripted MCP, fake agents and a manual clock. */
function rig({ running = [{ key: AGENT, pubkey: AGENT, owner: OWNER, relay: `wss://crumb.communities.example` }], wakeThrows = false, rootChannel = "chan-ads", reviewOf = bakery, beforeRootRead } = {}) {
  let clock = 1_000_000;
  const timers = new Map();
  let serial = 0;
  let minted = 0;
  const setTimer = (fn, ms) => { const id = ++serial; timers.set(id, { fn, at: clock + ms }); return id; };
  const clearTimer = (id) => timers.delete(id);
  const call = async (name, args) => {
    if (name === "open_review") {
      const value = reviewOf();
      const tokens = Object.fromEntries(value.items.map((item) => [item.key, { token: token(++minted), version: 1, expiresAt: new Date(clock + 15 * 60 * 1000).toISOString() }]));
      return tool(value, { decisionTokens: tokens, previews: {}, beforePreviews: {} });
    }
    if (name === "decide_review_item") return tool({ decision: { id: `d-${args.itemKey}`, itemKey: args.itemKey, verdict: args.verdict, reviewer: "Pat",
      executionStatus: args.verdict === "approved" ? "pending" : "not_applicable" } });
    throw new Error(`unexpected ${name}`);
  };
  const store = reviewData(call, { now: () => clock, setTimer, clearTimer });
  const wakes = [];
  const agents = { snapshot: () => ({ running }), wake: (key, wake) => { if (wakeThrows) throw new Error("queue full"); wakes.push({ key, ...wake }); } };
  const session = { readRemote: async () => { beforeRootRead?.(); return [{ id: ROOT, tags: [["h", rootChannel]] }]; } };
  const relay = { snapshot: () => ({ status: "ready", session, viewer: OWNER, origin: ORIGIN }) };
  const waker = reviewWaker({ agents: () => agents, relay: () => relay, setTimer, clearTimer });
  store.onDecided((saved) => waker.decided(saved));
  const advance = async (ms) => {
    clock += ms;
    for (const [id, timer] of [...timers]) if (timer.at <= clock) { timers.delete(id); timer.fn(); }
    await settle();
  };
  const decide = async (key, verdict = "approved", feedback = "") => {
    const review = await store.open({ assetId: "rv_bakery", businessId: "business-crumb" });
    const item = review.items.find((entry) => entry.key === key);
    assert.ok(store.propose({ review, item, verdict, feedback }), `proposed ${key}`);
  };
  /** Past the Undo window, then past the wake's batch window. */
  const finish = async () => { await advance(REVIEW_UNDO_MS); await advance(1500); };
  return { store, waker, wakes, advance, decide, finish };
}
const posted = (authorId = AGENT) => ({ id: MESSAGE, channelId: "chan-ads", authorId, threadRootId: ROOT, content: "https://app.black4.ai/r/rv_bakery" });

test("a review message's place: its author, channel and thread root (the message itself when it opens the thread)", () => {
  assert.deepEqual(reviewWakePlace(posted()), { agent: AGENT, channel: "chan-ads", root: ROOT });
  assert.deepEqual(reviewWakePlace({ ...posted(), threadRootId: undefined }), { agent: AGENT, channel: "chan-ads", root: MESSAGE });
  assert.equal(reviewWakePlace({ ...posted(), authorId: "not-a-key" }), null);
  assert.equal(reviewWakePlace({ ...posted(), channelId: "" }), null);
  assert.equal(reviewWakePlace(null), null);
});

test("only the viewer's own agent, running here in this community, is woken", () => {
  const mine = { key: AGENT, pubkey: AGENT, owner: OWNER, relay: "wss://crumb.communities.example" };
  assert.equal(reviewWakeAgent([mine], AGENT, OWNER, ORIGIN), AGENT);
  assert.equal(reviewWakeAgent([{ ...mine, owner: OTHER }], AGENT, OWNER, ORIGIN), null, "someone else's agent");
  assert.equal(reviewWakeAgent([{ ...mine, relay: "wss://elsewhere.example" }], AGENT, OWNER, ORIGIN), null, "running for another community");
  assert.equal(reviewWakeAgent([mine], OTHER, OWNER, ORIGIN), null, "not running here");
});

test("approving in Buzz wakes the agent that posted the review, in its thread, once for a bulk approval", async () => {
  const { waker, wakes, advance, decide } = rig();
  waker.note("rv_bakery", posted());
  await decide("hero");
  await decide("price");
  await advance(REVIEW_UNDO_MS);
  assert.equal(wakes.length, 0, "decisions in one burst wait to go together");
  await advance(1500);
  assert.equal(wakes.length, 1);
  const [wake] = wakes;
  assert.equal(wake.key, AGENT);
  assert.equal(wake.channel, "chan-ads");
  assert.equal(wake.root, ROOT);
  assert.match(wake.text, /^Pat decided in Black 4 Reviews/);
  assert.match(wake.text, /approved “Change the hero\?”/);
  assert.match(wake.text, /approved “Change the price\?”/);
  assert.match(wake.text, /review rv_bakery, item hero/);
  assert.match(wake.text, /Read each decision back from Black 4 first/);
  assert.match(wake.text, /apply_approved_change/);
  assert.doesNotMatch(wake.text, /new version/);
  await advance(60_000);
  assert.equal(wakes.length, 1, "never twice");
});

test("Undo sends nothing and wakes nobody", async () => {
  const { store, waker, wakes, advance, decide } = rig();
  waker.note("rv_bakery", posted());
  await decide("hero");
  store.undo(store.receipts()[0].id);
  await advance(REVIEW_UNDO_MS + 5000);
  assert.equal(wakes.length, 0);
});

test("asking for changes passes their note on and asks for a new version", async () => {
  const { waker, wakes, decide, finish } = rig();
  waker.note("rv_bakery", posted());
  await decide("hero", "changes_requested", "Keep rye on weekends.");
  await finish();
  assert.equal(wakes.length, 1);
  assert.match(wakes[0].text, /asked for changes on “Change the hero\?”/);
  assert.match(wakes[0].text, /Their note: Keep rye on weekends\./);
  assert.match(wakes[0].text, /new version/);
  assert.doesNotMatch(wakes[0].text, /apply_approved_change/);
});

test("no wake for a review a person posted, an agent not running here, or a review never seen in a chat", async () => {
  for (const [label, setup] of [
    ["a person posted it", (waker) => waker.note("rv_bakery", posted(OWNER))],
    ["never seen in a chat", () => {}],
  ]) {
    const { waker, wakes, decide, finish } = rig();
    setup(waker);
    await decide("hero");
    await finish();
    assert.equal(wakes.length, 0, label);
  }
  const stopped = rig({ running: [] });
  stopped.waker.note("rv_bakery", posted());
  await stopped.decide("hero");
  await stopped.finish();
  assert.equal(stopped.wakes.length, 0, "not running here");
});

test("an agent that stopped after its card showed is not woken, and a refused wake breaks nothing", async () => {
  const running = [{ key: AGENT, pubkey: AGENT, owner: OWNER, relay: "wss://crumb.communities.example" }];
  const { waker, wakes, decide, store, finish } = rig({ running });
  waker.note("rv_bakery", posted());
  running.length = 0;
  await decide("hero");
  await finish();
  assert.equal(wakes.length, 0);
  assert.equal(store.receipts()[0].state, "saved");

  const refused = rig({ wakeThrows: true });
  refused.waker.note("rv_bakery", posted());
  await refused.decide("hero");
  await refused.finish();
  assert.equal(refused.store.receipts()[0].state, "saved", "the decision stands");
});

test("the wake's words: the reviewer's name, each item, and only the steps its verdicts need", () => {
  const text = reviewWakeText([{ businessId: "business-crumb", businessName: "Crumb & Co", assetId: "rv_bakery", key: "hero", verdict: "rejected",
    title: "Change the hero?", feedback: "Not this season.", decision: { reviewer: "Pat" } }]);
  assert.match(text, /^Pat decided/);
  assert.match(text, /rejected “Change the hero\?” \(business Crumb & Co \(business-crumb\), review rv_bakery, item hero\)/);
  assert.match(text, /Rejected: don't carry it out/);
  assert.doesNotMatch(text, /Approved:/);
});

test("the same decision heard twice (a recheck after an unsure answer) wakes once", async () => {
  const { waker, wakes, advance } = rig();
  waker.note("rv_bakery", posted());
  const saved = { wakeOrigin: { agent: AGENT, root: ROOT }, businessId: "business-crumb", businessName: "Crumb & Co", assetId: "rv_bakery", key: "hero", verdict: "approved", title: "Change the hero?",
    decision: { id: "d-hero", reviewer: "Pat" } };
  waker.decided(saved);
  await advance(1500);
  waker.decided(saved);
  await advance(1500);
  assert.equal(wakes.length, 1);
});

test("a second thread showing the link leaves delivery in the recorded thread", async () => {
  const { waker, wakes, decide, finish } = rig();
  waker.note("rv_bakery", posted());
  waker.note("rv_bakery", { ...posted(), threadRootId: MESSAGE, channelId: "chan-design" });
  await decide("hero");
  await finish();
  assert.deepEqual(wakes.map(({ channel, root }) => [channel, root]), [["chan-ads", ROOT]]);
});

test("a saved decision needs the recorded thread in its current channel", async () => {
  const { waker, wakes, store, decide, finish } = rig({ rootChannel: "chan-design" });
  waker.note("rv_bakery", posted());
  await decide("hero");
  await finish();
  assert.equal(wakes.length, 0);
  assert.equal(store.receipts()[0].state, "saved");
});

test("absent or different author and thread records send no notification", async () => {
  const { waker, wakes, advance } = rig();
  waker.note("rv_bakery", posted());
  for (const wakeOrigin of [null, { agent: OTHER, root: ROOT }, { agent: AGENT, root: MESSAGE }]) {
    waker.decided({ wakeOrigin, assetId: "rv_bakery", verdict: "approved" });
    await advance(1500);
  }
  assert.equal(wakes.length, 0);
});

test("an older card or a customer card without an origin still saves the decision", async () => {
  for (const missing of ["verified", "threadId"]) {
    const review = bakery();
    const item = review.items[0];
    if (missing === "verified") item.producer.verified.agentKey = false;
    else delete item.threadId;
    const { store, waker, wakes, decide, finish } = rig({ reviewOf: () => review });
    waker.note("rv_bakery", posted());
    await decide("hero");
    await finish();
    assert.equal(store.receipts()[0].state, "saved");
    assert.equal(wakes.length, 0);
  }
});

test("an agent that stops during the thread lookup receives nothing", async () => {
  const running = [{ key: AGENT, pubkey: AGENT, owner: OWNER, relay: ORIGIN }];
  const { waker, wakes, decide, finish } = rig({ running, beforeRootRead: () => running.pop() });
  waker.note("rv_bakery", posted());
  await decide("hero");
  await finish();
  assert.equal(wakes.length, 0);
});
