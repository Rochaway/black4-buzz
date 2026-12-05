import assert from "node:assert/strict";
import test from "node:test";
import { activityDestination, communityActivityRows, communityActivitySlot, observeCommunityActivity } from "../plugins/black4/plugin.js";

const viewer = "a".repeat(64);
const other = "b".repeat(64);
const garden = { id: "https://garden.example", name: "Garden" };
const field = { id: "https://field.example", name: "Field" };
const channel = (id, overrides = {}) => ({ id, name: id, channelType: "stream", viewerMembership: { pubkey: viewer, joined: true }, ...overrides });

function signal() {
  const listeners = new Set();
  return {
    listeners,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    emit() { for (const listener of listeners) listener(); },
  };
}

function fixture(community, channels, items, status = "ready") {
  const roster = signal();
  const inbox = signal();
  const feed = signal();
  const calls = { demand: 0, release: 0, ensure: 0 };
  const snapshot = {
    origin: community.id,
    status,
    viewer,
    session: {
      channels: {
        list: () => ({ status: "ready", activityStatus: "ready", channels }),
        subscribeList: roster.subscribe,
        demandActivity() { calls.demand++; return () => calls.release++; },
      },
      unread: { inbox: () => ({ items }), subscribeInbox: inbox.subscribe },
      inboxFeed: {
        snapshot: () => ({ status: "ready", incomplete: [] }),
        ensure() { calls.ensure++; return Promise.resolve(); },
        subscribe: feed.subscribe,
      },
    },
  };
  return { snapshot, roster, inbox, calls };
}

test("Activity opens an exact mention in its own community and shows recent channel activity", () => {
  const parent = "c".repeat(64);
  const mention = "d".repeat(64);
  const reply = "e".repeat(64);
  const { snapshot } = fixture(garden, [
    channel("product", { lastActivityAt: 43 }),
    channel("support", { lastActivityAt: 50, preview: "New message" }),
    channel("revoked", { lastActivityAt: 60, viewerMembership: { pubkey: viewer, joined: false }, members: [viewer] }),
    channel("cached", { cached: true, lastActivityAt: 60 }),
  ], [{
    id: parent, channelId: "product", messageId: reply, rootId: parent, previewMessageId: reply,
    createdAt: 43, mentioned: true, preview: "A later reply",
    mention: { id: parent, messageId: mention, rootId: parent, preview: "Your mention", createdAt: 40, unreadCount: 1 },
  }]);
  const rows = communityActivityRows(garden, snapshot);
  const selected = rows.find((row) => row.exactMention);
  assert.equal(selected.preview, "Your mention");
  assert.equal(selected.unread, true);
  assert.deepEqual(activityDestination(selected), {
    version: 1, kind: "conversation", scope: { communityOrigin: garden.id, viewer },
    channelId: "product", messageId: mention, threadRootId: parent,
  });
  assert.deepEqual(rows.map((row) => row.preview), ["Your mention", "A later reply", "New message"]);
});

test("Activity merges authorized communities, reports missing coverage and drops departed sessions", async () => {
  const signals = signal();
  const recent = fixture(garden, [channel("product", { lastActivityAt: 10 })], []);
  const remote = fixture(field, [channel("product", { lastActivityAt: 20 })], []);
  const offline = { id: "https://offline.example", name: "Offline" };
  const mismatch = { id: "https://mismatch.example", name: "Other identity" };
  const retained = new Map([
    [garden.id, recent.snapshot],
    [field.id, remote.snapshot],
    [mismatch.id, { ...remote.snapshot, viewer: other }],
  ]);
  const inventory = { memberships: [garden, field, offline, mismatch], viewer, status: "ready" };
  let view;
  const stop = observeCommunityActivity({
    snapshot: () => inventory,
    subscribe: signals.subscribe,
    retained: ({ communityOrigin }) => retained.get(communityOrigin),
  }, (next) => { view = next; });
  try {
    assert.deepEqual(view.rows.map((row) => row.community), ["Field", "Garden"]);
    assert.deepEqual(view.fleet.map((entry) => entry.connected), [true, true, false, false]);
    assert.equal(remote.calls.demand, 1);
    assert.equal(remote.calls.ensure, 1);
    inventory.memberships = [garden];
    signals.emit();
    assert.deepEqual(view.rows.map((row) => row.community), ["Garden"]);
    assert.equal(remote.calls.release, 1);
    assert.equal(remote.inbox.listeners.size, 0);
  } finally { stop(); }
  await Promise.resolve();
  assert.equal(recent.calls.demand, 1);
  assert.equal(recent.calls.release, 1);
  assert.equal(recent.roster.listeners.size, 0);
});

test("Only an authenticated staff session registers Community activity", () => {
  const auth = signal();
  let allowed = false;
  let created = 0;
  let disposed = 0;
  let cleanup;
  communityActivitySlot({
    plugin() { created++; return { dispose() { disposed++; } }; },
    effect(start) { cleanup = start(); },
  }, {
    allowed: () => allowed, subscribe: auth.subscribe,
    reader: { retained() {} }, navigation: { open() {} },
  });
  assert.equal(created, 0);
  allowed = true;
  auth.emit();
  auth.emit();
  assert.equal(created, 1);
  allowed = false;
  auth.emit();
  assert.equal(disposed, 1);
  cleanup();
  assert.equal(auth.listeners.size, 0);
});
