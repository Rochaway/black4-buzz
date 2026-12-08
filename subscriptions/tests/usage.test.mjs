import test from "node:test";
import assert from "node:assert/strict";
import { subscriptionUsageStore } from "../../plugins/subscriptions/plugin.js";

test("completed turns count per device owner, agent and provider without double counting cached Codex input", () => {
  const data = new Map();
  let now = Date.parse("2026-12-01T06:00:00Z");
  const store = subscriptionUsageStore({ now: () => now,
    storage: () => ({ getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }) });
  const agent = { owner: "a".repeat(64), pubkey: "b".repeat(64) };
  assert.equal(store.snapshot(agent, "codex"), null);
  store.record(agent, "codex", { input_tokens: 30, output_tokens: 20, cached_input_tokens: 25 });
  store.record(agent, "claude", { input_tokens: 5, output_tokens: 10, cache_read_input_tokens: 30, cache_creation_input_tokens: 15 });
  assert.deepEqual(store.snapshot(agent, "codex"), { turns: 1, tokens: 50 });
  assert.deepEqual(store.snapshot(agent, "claude"), { turns: 1, tokens: 60 });
  assert.equal(store.snapshot({ ...agent, owner: "c".repeat(64) }, "codex"), null);
  store.record(agent, "codex", {});
  assert.deepEqual(store.snapshot(agent, "codex"), { turns: 2, tokens: null });
  now += 24 * 3600_000;
  assert.equal(store.snapshot(agent, "codex"), null);
  store.record(agent, "codex", { input_tokens: 12, output_tokens: 0 });
  assert.deepEqual(store.snapshot(agent, "codex"), { turns: 1, tokens: 12 });
});
