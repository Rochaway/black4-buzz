function quotaDate(value) {
  const time = typeof value === "number" ? value * 1000 : typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(time) && time >= Date.UTC(2000, 0, 1) && time < Date.UTC(2200, 0, 1) ? new Date(time).toISOString() : null;
}

function providerQuota(provider, plan, accountKey, windows) {
  return windows.length ? { provider, plan: typeof plan === "string" ? plan.slice(0, 80) : null, accountKey,
    observedAt: new Date().toISOString(), windows: windows.slice(0, 24) } : null;
}

function quotaWindow(id, label, remainingPercent, reset) {
  return Number.isFinite(remainingPercent) && remainingPercent >= 0 && remainingPercent <= 100
    ? [{ id: id.slice(0, 120), label: label.slice(0, 120), remainingPercent, resetsAt: quotaDate(reset) }]
    : [];
}

async function codexQuotaData(identity, limits) {
  if (identity?.account?.type !== "chatgpt" || !limits) return null;
  const workspace = limits.accountId || identity.workspaceRouting?.chatgptAccountId;
  let accountKey = null;
  if (typeof workspace === "string" && typeof identity.userId === "string") {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`codex\n${workspace}\n${identity.userId}`));
    accountKey = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  }
  const groups = Object.entries(limits.rateLimitsByLimitId ?? { codex: limits.rateLimits });
  const windows = groups.flatMap(([pool, group]) => ["primary", "secondary"].flatMap(slot => {
    const window = group?.[slot];
    if (!window || !Number.isFinite(window.usedPercent)) return [];
    const minutes = window.windowDurationMins;
    const period = minutes === 300 ? "5 hours" : minutes === 10080 ? "Weekly" : minutes ? `${minutes} minutes` : slot;
    return quotaWindow(`${pool}/${slot}`, groups.length > 1 ? `${group.limitName || pool} · ${period}` : period, 100 - window.usedPercent, window.resetsAt);
  }));
  return providerQuota("codex", identity.account.planType, accountKey, windows);
}

// The same names agentctl gives a managed host's reading.
const AGY_GROUPS = { "Gemini Models": "Gemini", "Claude and GPT models": "Claude and GPT" };
const AGY_WINDOWS = { weekly: "Weekly", "5h": "5 hours" };

function antigravityQuotaData(reply) {
  const groups = reply?.command?.data?.groups;
  if (!Array.isArray(groups)) return null;
  const windows = groups.flatMap(group => typeof group?.name === "string" && group.name && Array.isArray(group.buckets)
    ? group.buckets.flatMap(bucket => typeof bucket?.window === "string" && Number.isFinite(bucket.remaining_fraction)
      ? quotaWindow(`${group.name}/${bucket.window}`, `${AGY_GROUPS[group.name] ?? group.name} · ${AGY_WINDOWS[bucket.window] ?? bucket.window}`,
        100 * bucket.remaining_fraction, bucket.reset_time) : []) : []);
  return providerQuota("antigravity", null, null, windows);
}

/** Grok's `_x.ai/billing` answer: the share of the current period's credits used, and when the period ends. */
async function grokQuotaData(billing, meta) {
  const config = billing?.config;
  const used = config?.creditUsagePercent;
  if (typeof used !== "number" || !Number.isFinite(used) || used < 0 || used > 100) return null;
  const period = { USAGE_PERIOD_TYPE_WEEKLY: "Weekly", USAGE_PERIOD_TYPE_MONTHLY: "Monthly", USAGE_PERIOD_TYPE_DAILY: "Daily" }[config.currentPeriod?.type] ?? "Plan";
  let accountKey = null;
  if (typeof meta?.team_id === "string" && meta.team_id) {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`grok\n${meta.team_id}`));
    accountKey = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  }
  return providerQuota("grok", billing.subscription_tier, accountKey, quotaWindow("grok/credits", period, Math.round((100 - used) * 10) / 10, config.currentPeriod?.end));
}

function claudeQuotaData(report, plan) {
  const limits = report?.rate_limits?.limits;
  if (!Array.isArray(limits)) return null;
  const windows = limits.flatMap((row, index) => {
    if (typeof row?.kind !== "string" || !Number.isFinite(row.percent)) return [];
    const scope = row.scope?.model?.display_name || row.scope?.surface?.display_name;
    const period = row.group === "weekly" ? "Weekly" : row.group === "session" ? "Session" : row.kind;
    return quotaWindow(`${row.kind}/${scope || index}`, scope ? `${scope} · ${period}` : period, 100 - row.percent, row.resets_at);
  });
  return providerQuota("claude", plan, null, windows);
}

/** OpenAI's local control protocol, with no model turn and no login action. */
async function readCodexQuota(spawn) {
  let proc;
  let buffer = "";
  let next = 0;
  const replies = new Map();
  const rejectAll = error => {
    for (const reply of replies.values()) reply.reject(error);
    replies.clear();
  };
  const timer = setTimeout(() => {
    rejectAll(new Error("Quota read timed out"));
    void proc?.kill();
  }, 12_000);
  try {
    proc = await spawn(["app-server", "--listen", "stdio://"], { onStdout(chunk) {
      buffer += chunk;
      if (buffer.length > 128_000) { rejectAll(new Error("Quota reply too large")); void proc?.kill(); return; }
      for (let end = buffer.indexOf("\n"); end >= 0; end = buffer.indexOf("\n")) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        try {
          const message = JSON.parse(line);
          const reply = replies.get(message.id);
          if (!reply) continue;
          replies.delete(message.id);
          if (message.error) reply.reject(new Error("Codex quota unavailable"));
          else reply.resolve(message.result);
        } catch { /* CLI diagnostics are not protocol replies. */ }
      }
    } });
    void proc.exited.then(() => rejectAll(new Error("Codex quota unavailable")), rejectAll);
    const request = (method, params) => new Promise((resolve, reject) => {
      const id = ++next;
      replies.set(id, { resolve, reject });
      proc.write(JSON.stringify({ id, method, params }) + "\n").catch(reject);
    });
    await request("initialize", { clientInfo: { name: "black4-subscriptions", version: "1" } });
    await proc.write('{"method":"initialized"}\n');
    const identity = await request("account/read", { refreshToken: false });
    if (identity?.account?.type !== "chatgpt") return null;
    return await codexQuotaData(identity, await request("account/rateLimits/read", {}));
  } finally {
    clearTimeout(timer);
    await proc?.kill();
  }
}
