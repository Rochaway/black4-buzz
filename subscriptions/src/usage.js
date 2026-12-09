// Counts from completed Buzz turns only. Provider quota, billing and account identity live outside these counters.
const LOCAL_USAGE_HOUR = 3600_000;
const LOCAL_USAGE_HOURS = 24;
const LOCAL_USAGE_PREFIX = "black4.subscriptions.usage.v1:";
const localUsageCount = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;

function localUsageTokens(provider, usage) {
  if (provider === "claude" || provider === "codex") {
    const input = localUsageCount(usage?.input_tokens);
    const output = localUsageCount(usage?.output_tokens);
    if (input === null || output === null) return null;
    // Claude reports uncached, cache reads and cache writes separately. Codex includes cached input in input_tokens.
    const cache = provider === "claude" ? (localUsageCount(usage?.cache_read_input_tokens) ?? 0) + (localUsageCount(usage?.cache_creation_input_tokens) ?? 0) : 0;
    return localUsageCount(input + cache + output);
  }
  return localUsageCount(usage?.totalTokens);
}

function subscriptionUsageStore({ storage = () => globalThis.localStorage, now = () => Date.now() } = {}) {
  const key = (agent, provider) => /^[0-9a-f]{64}$/.test(agent?.owner ?? "") && /^[0-9a-f]{64}$/.test(agent?.pubkey ?? "")
    && ["claude", "codex", "gemini", "grok"].includes(provider) ? `${LOCAL_USAGE_PREFIX}${agent.owner}:${agent.pubkey}:${provider}` : null;
  const currentHour = () => Math.floor(now() / LOCAL_USAGE_HOUR);
  function read(id, hour) {
    const bins = JSON.parse(storage()?.getItem(id) ?? "{}");
    return Object.fromEntries(Object.entries(bins).filter(([h, bin]) => Number.isInteger(Number(h)) && Number(h) > hour - LOCAL_USAGE_HOURS && Number(h) <= hour
      && localUsageCount(bin?.turns) !== null && localUsageCount(bin?.tokens) !== null && localUsageCount(bin?.counted) !== null && bin.counted <= bin.turns));
  }
  return {
    record(agent, provider, usage) {
      const id = key(agent, provider);
      if (!id) return;
      try {
        const hour = currentHour();
        const bins = read(id, hour);
        const bin = bins[hour] ?? { turns: 0, tokens: 0, counted: 0 };
        const tokens = localUsageTokens(provider, usage);
        bin.turns += 1;
        if (tokens !== null) { bin.tokens += tokens; bin.counted += 1; }
        storage()?.setItem(id, JSON.stringify({ ...bins, [hour]: bin }));
      } catch { /* Telemetry never affects agent turns. */ }
    },
    snapshot(agent, provider) {
      const id = key(agent, provider);
      if (!id) return null;
      try {
        const bins = Object.values(read(id, currentHour()));
        if (!bins.length) return null;
        const totals = bins.reduce((sum, bin) => ({ turns: sum.turns + bin.turns, tokens: sum.tokens + bin.tokens, counted: sum.counted + bin.counted }),
          { turns: 0, tokens: 0, counted: 0 });
        return { turns: totals.turns, tokens: totals.turns === totals.counted ? totals.tokens : null };
      } catch { return null; }
    },
  };
}
