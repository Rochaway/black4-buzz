import test from "node:test";
import assert from "node:assert/strict";
import { antigravityQuotaData, claudeQuotaData, codexQuotaData, grokQuotaData, subscriptionUsageStore } from "../../plugins/subscriptions/plugin.js";

test("provider quota reads preserve real reset windows and scoped model allowances", async () => {
  const reset = "2026-12-04T12:00:00.000Z";
  const epoch = Date.parse(reset) / 1000;
  const identity = { account: { type: "chatgpt", planType: "pro" }, userId: "example", workspaceRouting: { chatgptAccountId: "workspace" } };
  const codex = await codexQuotaData(identity, { rateLimits: { secondary: { usedPercent: 100, windowDurationMins: 10080, resetsAt: epoch } } });
  assert.match(codex.accountKey, /^[0-9a-f]{64}$/);
  assert.deepEqual(codex.windows, [{ id: "codex/secondary", label: "Weekly", remainingPercent: 0, resetsAt: reset }]);
  assert.equal(await codexQuotaData({ account: { type: "apiKey" } }, { rateLimits: {} }), null);
  const claude = claudeQuotaData({ rate_limits: { limits: [
    { kind: "weekly_all", group: "weekly", percent: 30, resets_at: reset },
    { kind: "weekly_scoped", group: "weekly", percent: 75, resets_at: reset, scope: { model: { display_name: "Fable" } } },
  ] } }, "max");
  assert.deepEqual(claude.windows.map(window => [window.label, window.remainingPercent]), [["Weekly", 70], ["Fable · Weekly", 25]]);
  const google = antigravityQuotaData({ command: { data: { groups: [
    { name: "Gemini", buckets: [{ window: "weekly", remaining_fraction: 0.33, reset_time: reset }, { window: "5h", remaining_fraction: 0, reset_time: reset }] },
  ] } } });
  assert.deepEqual(google.windows.map(window => window.remainingPercent), [33, 0]);
});

test("Grok's billing call reads as its weekly credits, keyed by its team", async () => {
  const grok = await grokQuotaData({ subscription_tier: "SuperGrok Heavy", config: { creditUsagePercent: 3,
    currentPeriod: { type: "USAGE_PERIOD_TYPE_WEEKLY", end: "2026-12-11T04:35:55.964+00:00" } } }, { team_id: "team-1" });
  assert.deepEqual(grok.windows, [{ id: "grok/credits", label: "Weekly", remainingPercent: 97, resetsAt: "2026-12-11T04:35:55.964Z" }]);
  assert.equal(grok.plan, "SuperGrok Heavy");
  assert.match(grok.accountKey, /^[0-9a-f]{64}$/);
  assert.equal(await grokQuotaData({ config: { creditUsagePercent: "3" } }, {}), null);
});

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
