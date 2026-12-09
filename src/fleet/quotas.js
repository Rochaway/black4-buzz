const FLEET_QUOTA_PROVIDERS = ["codex", "claude", "antigravity", "grok", "qwen", "muse"];
const FLEET_QUOTA_FRESH_MS = 15 * 60_000;
const fleetQuotaProvider = (provider) => provider === "gemini" ? "antigravity" : provider;
const fleetQuotaSource = (kind, id, owner, provider) => JSON.stringify([kind, id, owner, fleetQuotaProvider(provider)]);
/** Readings from other staff devices and the account registry arrive over the network: draw only well-formed windows. */
const fleetQuotaWindowOk = (window) => typeof window?.id === "string" && typeof window.label === "string"
  && Number.isFinite(window.remainingPercent) && window.remainingPercent >= 0 && window.remainingPercent <= 100
  && (window.resetsAt == null || typeof window.resetsAt === "string");

/** A provider account key proves a match. A slot, device or creator name alone never does. */
function fleetQuotaAccounts({ rows, devices = [], localId, local = [], hosted = {}, records = [] }) {
  const sources = new Map();
  const accounts = new Map();
  const aliases = new Map();
  function source(key) {
    if (sources.has(key)) return sources.get(key);
    const [kind, id, owner, provider] = JSON.parse(key);
    const entry = { key, kind, id, owner, provider, location: kind === "device" ? "This device" : id, rows: [], quota: null };
    sources.set(key, entry);
    return entry;
  }
  function account(id, provider, record) {
    if (!accounts.has(id)) accounts.set(id, { id, provider, record, sources: [], rows: [], quota: null });
    return accounts.get(id);
  }
  function observe(key, quota) {
    const entry = source(key);
    if (quota?.provider !== entry.provider || !Array.isArray(quota.windows) || !fleetMs(quota.observedAt)) return;
    quota = { ...quota, windows: quota.windows.filter(fleetQuotaWindowOk) };
    if (!quota.windows.length) return;
    if (!entry.quota || fleetMs(quota.observedAt) >= fleetMs(entry.quota.observedAt)) entry.quota = quota;
  }
  for (const record of records) {
    account(record.accountKey, record.provider, record);
    for (const key of record.sourceKeys) aliases.set(key, record);
  }
  for (const row of rows) {
    if (row.billing !== "subscription" || !FLEET_QUOTA_PROVIDERS.includes(fleetQuotaProvider(row.provider))) continue;
    const key = row.quotaSource ?? fleetQuotaSource("device", localId, null, row.provider);
    const entry = source(key);
    entry.rows.push(row);
    entry.location = row.location;
  }
  for (const device of devices) {
    for (const quota of device.quotas ?? []) {
      const key = fleetQuotaSource("device", device.id, null, quota.provider);
      observe(key, quota);
      source(key).location = device.label;
    }
  }
  for (const quota of local) observe(fleetQuotaSource("device", localId, null, quota.provider), quota);
  for (const [key, quota] of Object.entries(hosted)) {
    if (sources.has(key)) observe(key, quota);
  }
  // One sign-in owner on one provider is one subscription wherever it runs. A provider reading
  // that names a different account splits it; a machine with no reading joins the owner's only proven account.
  // Reset times are per account, to the second: a reading without an account key whose windows reset exactly when
  // a keyed reading's do is that account (this Mac's Antigravity names no account; the hosts' does).
  const resets = (quota) => {
    const marks = (quota?.windows ?? []).filter(window => window.resetsAt).map(window => `${window.id}@${window.resetsAt}`).sort();
    return marks.length ? JSON.stringify(marks) : null;
  };
  const byResets = new Map();
  for (const entry of sources.values()) {
    const key = entry.quota?.accountKey, mark = resets(entry.quota);
    if (FLEET_KEY.test(key ?? "") && mark) byResets.set(`${entry.provider}\n${mark}`, key);
  }
  const canonicalOf = (entry) => FLEET_KEY.test(entry.quota?.accountKey ?? "") ? entry.quota.accountKey
    : resets(entry.quota) ? byResets.get(`${entry.provider}\n${resets(entry.quota)}`) ?? null : null;
  const ownerKey = (entry) => entry.owner ? JSON.stringify(["owner", entry.provider, entry.owner.toLowerCase()]) : null;
  const proven = new Map();
  for (const entry of sources.values()) {
    const owner = ownerKey(entry);
    if (owner && canonicalOf(entry)) proven.set(owner, new Set([...(proven.get(owner) ?? []), canonicalOf(entry)]));
  }
  for (const entry of sources.values()) {
    const canonical = canonicalOf(entry);
    const alias = aliases.get(entry.key);
    const owner = ownerKey(entry);
    const only = owner && proven.get(owner)?.size === 1 ? [...proven.get(owner)][0] : null;
    const id = canonical ?? (alias?.provider === entry.provider ? alias.accountKey : only ?? owner ?? entry.key);
    const target = account(id, entry.provider);
    target.sources.push(entry);
    target.rows.push(...entry.rows);
    if (entry.quota && (!target.quota || fleetMs(entry.quota.observedAt) > fleetMs(target.quota.observedAt))) target.quota = entry.quota;
  }
  return [...accounts.values()].map((entry) => {
    const [first] = entry.sources;
    const windows = new Map();
    const manual = entry.record?.manualQuota?.windows;
    for (const window of Array.isArray(manual) ? manual.filter(fleetQuotaWindowOk) : []) {
      windows.set(window.id, { ...window, observedAt: window.observedAt ?? entry.record.manualQuota.observedAt, manual: true });
    }
    for (const window of entry.quota?.windows ?? []) windows.set(window.id, { ...window, observedAt: entry.quota.observedAt });
    const owner = entry.sources.find(source => source.owner)?.owner;
    const locations = [...new Set(entry.sources.filter(source => source.rows.length || source.quota).map(source => source.location))].sort();
    const label = entry.record?.label ?? [fleetSlotLabel(entry.provider), owner ?? first?.location].filter(Boolean).join(" · ");
    // `name` is the subscription within its provider (the sign-in email, or the saved label): the view groups by provider.
    const name = entry.record?.label ?? owner ?? first?.location ?? fleetSlotLabel(entry.provider);
    return { ...entry, windows: [...windows.values()], label, name, payer: entry.record?.payer ?? null, plan: entry.quota?.plan ?? null, locations };
  }).sort((a, b) => a.provider.localeCompare(b.provider) || a.label.localeCompare(b.label));
}

function fleetQuotaWindowState(window, now) {
  const reset = fleetMs(window.resetsAt);
  if (reset && reset <= now) return "Reset passed";
  if (window.manual) return "Entered";
  return now - fleetMs(window.observedAt) > FLEET_QUOTA_FRESH_MS ? "Stale" : "Provider";
}

/** The account's agents, heaviest first. A share is only given when every agent on the account reported its tokens,
 * so an agent that didn't report can never make another look like the whole subscription. */
function fleetAccountAgents(account) {
  const agents = [...new Map(account.rows.map(row => [row.id, row])).values()];
  const known = agents.filter(row => row.live && row.tokens != null);
  const total = known.reduce((sum, row) => sum + row.tokens, 0);
  const complete = known.length === agents.length && total > 0;
  return {
    tokens: known.length ? total : null,
    complete,
    agents: agents.map(row => ({ ...row, share: complete ? row.tokens / total : null }))
      .sort((a, b) => ((b.live && b.tokens != null ? b.tokens : -1) - (a.live && a.tokens != null ? a.tokens : -1)) || a.name.localeCompare(b.name)),
  };
}

/** The window closest to running out, among fresh provider readings and entered ones. */
function fleetAccountLowest(account, now) {
  return account.windows.filter(window => ["Provider", "Entered"].includes(fleetQuotaWindowState(window, now)))
    .reduce((low, window) => !low || window.remainingPercent < low.remainingPercent ? window : low, null);
}

export { fleetQuotaAccounts, fleetQuotaWindowState, fleetAccountAgents, fleetAccountLowest };
