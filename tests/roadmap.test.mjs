import assert from "node:assert/strict";
import test from "node:test";
import { apply, createStore, createWorkStarter } from "../plugins/roadmap/plugin.js";

const hex = (char) => char.repeat(64);
const viewer = hex("a");
const agent = hex("b");
const origin = "wss://community.example";
const time = Math.floor(Date.now() / 1000);
const roadmap = { name: "roadmap", id: "roadmap-channel", viewerRole: "member", channelType: "stream", visibility: "public" };
const product = { ...roadmap, name: "product", id: "product-channel" };
const dm = { ...roadmap, name: "DM", id: "dm-channel", channelType: "dm", visibility: "private", private: true };
const original = { id: hex("e"), content: "# Existing notes\n\nKeep this text.\n", created_at: 1 };
const boardHeader = "<!-- black4.roadmap v1 -->";

function message(id, channel, content, tags = [], from = viewer) {
  return {
    id: hex(id), kind: 9, pubkey: from, created_at: time, content,
    tags: [["h", channel.id], ...tags],
  };
}

function fixture() {
  const relay = {
    head: original,
    events: [],
    deliveries: 0,
    posted: [],
    waiters: new Map(),
  };
  const channels = new Map([roadmap, product, dm].map((channel) => [channel.id, channel]));
  let observer, live, cleanup;
  const tools = new Map();
  const recovery = new Map();
  const writes = [];
  const published = new Map();
  const roles = { list: () => ({ status: "ready", channels: [...channels.values()] }), get: (id) => channels.get(id) };
  const session = {
    scope: `${origin}:${viewer}`,
    channels: roles,
    canvas: {
      available: true,
      read: async () => relay.head,
      async save(_channel, content, expected, options) {
        assert.equal(options.preserveApproval, true);
        if (relay.head?.id !== expected) throw Object.assign(new Error("stale"), { name: "CanvasConflictError" });
        relay.head = { id: crypto.randomUUID(), content, created_at: 1 };
        writes.push(relay.head);
      },
    },
    async readRemote(filters) {
      return [...relay.events, ...published.values()].filter((event) => filters.some((filter) =>
        filter.kinds.includes(event.kind) && filter["#h"].some((id) => event.tags.some(([name, value]) => name === "h" && id === value))
        && (!filter.ids || filter.ids.includes(event.id))));
    },
    subscribeLive(listener) {
      live = listener;
      return () => { live = undefined; };
    },
    outbox: {
      observeSend(listener) {
        observer = listener;
        return () => { observer = undefined; };
      },
      supports: (kind) => kind === 9,
      recovery: async (key) => recovery.get(key),
      snapshot: () => [...recovery.values()],
      sendHeld(input, hold, receipt, active) {
        assert.equal(active(), true);
        const id = (++relay.deliveries).toString(16).padStart(64, "0");
        const event = { ...input, id, pubkey: viewer, created_at: time };
        recovery.set(receipt.key, { event, recovery: receipt, delivery: "pending" });
        const task = Promise.resolve().then(async () => {
          await hold(id);
          assert.match(relay.head.content, new RegExp(id));
          published.set(id, event);
          relay.posted.push(event);
        });
        task.catch(() => {});
        relay.waiters.set(id, task);
        return id;
      },
      async dismiss(_id, receipt) { recovery.delete(receipt.key); },
      async acknowledge() {},
    },
    channelWrites: {
      async delivered(id, active, _addition, retry) {
        assert.equal(active(), true);
        assert.equal(retry, false);
        await relay.waiters.get(id);
      },
    },
  };
  const ctx = {
    react: {},
    effect(setup) { cleanup = setup(); },
    reflect: { get: () => undefined },
    relay: { snapshot: () => ({ origin, viewer, session, status: "ready" }), subscribe: () => () => {} },
    pages: { register() {} },
    panels: { register() {} },
    conversation: { registerMessageAction() {}, registerAccessory() {} },
    agents: {
      addTool: (value) => tools.set(value.name, value),
      addInstructions() {},
      snapshot: () => ({ running: [{ key: agent, relay: origin }] }),
    },
  };
  const lifetime = new AbortController();
  const store = createStore(session, () => true, lifetime.signal);
  const client = { key: agent, owner: viewer, query: (filters) => session.readRemote(filters) };
  return {
    relay, channels, session, store, writes,
    start: () => createWorkStarter(store, session, lifetime.signal),
    activate: () => apply(ctx),
    stop: () => cleanup(),
    intercept: (event) => observer(event, lifetime.signal),
    seen: (event) => live({ events: [event] }),
    call: (command, channel) => tools.get("roadmap_capture").call(client, { channel: channel.id }, { command_id: command.id }),
    search: (args, channel = roadmap, who = client) => tools.get("roadmap_search").call(who, { channel: channel.id }, args),
  };
}

test("an accepted human chat command and agent capture save one linked card", async () => {
  const f = fixture();
  f.activate();
  const previous = message("1", product, "Ship a shared accessibility checklist.", [["ms", String(time * 1000 + 1)]]);
  const command = message("2", product, "@Helper Add that to the roadmap.", [["p", agent], ["ms", String(time * 1000 + 2)]]);
  f.relay.events.push(previous, command);
  const onAccepted = f.intercept(command);
  assert.equal(typeof onAccepted, "function");
  assert.deepEqual(await f.store.read(), []);
  onAccepted([]);
  f.seen(command);
  assert.match(await f.call(command, product), /Saved to Roadmap · Later/);
  const [card] = await f.store.read();
  assert.equal(card.title, previous.content);
  assert.deepEqual(card.source, { channel: product.id, id: previous.id });
  assert.equal(f.writes.length, 1);
  assert.ok(f.relay.head.content.startsWith(original.content));
  assert.ok(f.relay.head.content.includes(boardHeader));
  f.stop();
});

test("private commands add a card without serializing the conversation or its source", async () => {
  const f = fixture();
  f.activate();
  const privateMessage = message("3", dm, "A detail for this DM only", [["ms", String(time * 1000 + 1)]]);
  const command = message("4", dm, "Add that to the roadmap", [["ms", String(time * 1000 + 2)]]);
  f.relay.events.push(privateMessage, command);
  assert.match(await f.call(command, dm), /Idea from a private chat/);
  let cards = await f.store.read();
  assert.equal(cards[0].privateSource, true);
  assert.equal(cards[0].source, undefined);
  assert.equal(cards[0].details, "");
  const titled = message("5", dm, "Add that to the roadmap: Review the checklist", [["e", privateMessage.id, "", "reply"]]);
  f.relay.events.push(titled);
  await f.call(titled, dm);
  cards = await f.store.read();
  assert.equal(cards[1].title, "Review the checklist");
  assert.doesNotMatch(f.relay.head.content, /dm-channel|A detail for this DM only/);
  f.stop();
});

test("ignores other people's requests, quotes, and text that only discusses the command", async () => {
  const f = fixture();
  f.activate();
  const unrelated = message("6", product, "Should we add that to the roadmap?");
  const quoted = message("7", product, "> Add that to the roadmap");
  const other = message("8", product, "Add that to the roadmap", [], hex("c"));
  f.relay.events.push(other);
  f.seen(other);
  assert.equal(f.intercept(unrelated), undefined);
  assert.equal(f.intercept(quoted), undefined);
  await assert.rejects(f.call(other, product), /signed Roadmap request/);
  assert.deepEqual(await f.store.read(), []);
  f.stop();
});

test("reapplies a card edit over a competing Canvas revision and preserves unrelated text", async () => {
  const f = fixture();
  const card = await f.store.add({ title: "Quiet onboarding", details: "", column: "later" });
  const save = f.session.canvas.save;
  let calls = 0;
  f.session.canvas.save = (...args) => {
    if (++calls === 1) f.relay.head = { ...f.relay.head, id: crypto.randomUUID(), content: "New preface\n" + f.relay.head.content };
    return save(...args);
  };
  await f.store.update(card.id, (item) => ({ ...item, column: "now" }));
  assert.equal(calls, 2);
  assert.equal((await f.store.read())[0].column, "now");
  assert.ok(f.relay.head.content.startsWith("New preface\n" + original.content));
});

test("refuses a private channel transition before publishing a capture", async () => {
  const f = fixture();
  f.activate();
  const source = message("6", product, "Original product context", [["ms", String(time * 1000 + 1)]]);
  const command = message("7", product, "Add that to the roadmap", [["ms", String(time * 1000 + 2)]]);
  f.relay.events.push(source, command);
  const read = f.session.canvas.read;
  f.session.canvas.read = async () => {
    f.channels.set(product.id, { ...product, visibility: "private", private: true });
    return read();
  };
  await assert.rejects(f.call(command, product), /Access to the source changed/);
  assert.deepEqual(f.writes, []);
  f.stop();
});

test("concurrent starts reserve one work thread and existing cards reopen it", async () => {
  const f = fixture();
  const source = { channel: product.id, id: hex("9") };
  const card = await f.store.add({ title: "Tighten the handoff", details: "Include the buyer's criteria.", source });
  const first = f.start();
  const second = f.start();
  const [one, two] = await Promise.all([first(card), second(card)]);
  assert.deepEqual(one, two);
  assert.equal(f.relay.posted.length, 1);
  assert.match(f.relay.posted[0].content, /Include the buyer's criteria\./);
  assert.match(f.relay.posted[0].content, /Open the source conversation/);
  assert.deepEqual(await first(card), one);
  assert.equal(f.relay.posted.length, 1);
});

test("refuses to overwrite a manually changed Roadmap section", async () => {
  const f = fixture();
  const card = await f.store.add({ title: "Onboarding", details: "", column: "later" });
  f.relay.head.content = f.relay.head.content.replace("- Onboarding", "- Manual edit");
  await assert.rejects(f.store.update(card.id, (item) => ({ ...item, column: "next" })), /changed manually/);
  assert.match(f.relay.head.content, /Manual edit/);
});

test("concurrent same-title additions reuse one card across source threads and columns", async () => {
  const f = fixture();
  const other = createStore(f.session, () => true, new AbortController().signal);
  const first = { title: "Make status visible", details: "First report", column: "done", source: { channel: product.id, id: hex("1") } };
  const second = { title: " Ｍake STATUS visible ", details: "A repeat", source: { channel: roadmap.id, id: hex("2") } };
  const [one, two] = await Promise.all([f.store.add(first), other.add(second)]);
  assert.equal(one.id, two.id);
  assert.equal(f.writes.length, 1);
  assert.deepEqual(await f.store.read(), [one]);
  const separate = await f.store.add({ title: "Separate work", details: "" });
  await assert.rejects(f.store.update(separate.id, (current) => ({ ...current, title: one.title })), /already has that title/);
});

test("Roadmap search includes Done, fetches full details by ID, and checks conversation and agent scope", async () => {
  const f = fixture();
  f.activate();
  const details = "Full context about enrollment. ".repeat(30).trim();
  const card = await f.store.add({ title: "Restore Windows sign-in", details, column: "done" });
  const request = message("5", roadmap, "Find this on the roadmap.");
  const unrelated = message("6", roadmap, "How is enrollment going?");
  const otherAuthor = message("7", roadmap, "Read the roadmap.", [], hex("c"));
  f.relay.events.push(request, unrelated, otherAuthor);
  const scope = { request_id: request.id };
  const results = JSON.parse(await f.search({ ...scope, query: "windows enrollment" }));
  assert.equal(results.total, 1);
  assert.equal(results.cards[0].column, "done");
  assert.equal(results.cards[0].detailsTruncated, true);
  assert.equal(JSON.parse(await f.search({ ...scope, query: card.id })).cards[0].details, details);
  assert.equal(JSON.parse(await f.search({ ...scope, column: "next" })).total, 0);
  await assert.rejects(f.search(scope, product), /roadmap channel/);
  await assert.rejects(f.search(scope, roadmap, { key: agent, owner: hex("c") }), /current Buzz community/);
  await assert.rejects(f.search({}), /owner's recent, signed Roadmap request/);
  await assert.rejects(f.search({ request_id: unrelated.id }), /owner's recent, signed Roadmap request/);
  await assert.rejects(f.search({ request_id: otherAuthor.id }), /owner's recent, signed Roadmap request/);
  f.stop();
});

test("unnamed private cards can both be created", async () => {
  const f = fixture();
  for (const id of ["1", "2"]) {
    await f.store.add({ title: "Idea from a private chat", details: "", command: hex(id), privateSource: true });
  }
  const cards = await f.store.read();
  assert.equal(cards.length, 2);
  assert.ok(cards.every((card) => !card.source));
});
