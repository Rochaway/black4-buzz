const FLEET_QUOTA_PROVIDERS = ["codex", "claude", "antigravity", "grok", "qwen", "muse"];
const FLEET_QUOTA_FRESH_MS = 15 * 60_000;
const fleetQuotaProvider = (provider) => provider === "gemini" ? "antigravity" : provider;
const fleetQuotaSource = (kind, id, owner, provider) => JSON.stringify([kind, id, owner, fleetQuotaProvider(provider)]);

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
    if (quota?.provider !== entry.provider || !quota.windows?.length || !fleetMs(quota.observedAt)) return;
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
  for (const entry of sources.values()) {
    const canonical = FLEET_KEY.test(entry.quota?.accountKey ?? "") ? entry.quota.accountKey : null;
    const alias = aliases.get(entry.key);
    const id = canonical ?? (alias?.provider === entry.provider ? alias.accountKey : entry.key);
    const target = account(id, entry.provider);
    target.sources.push(entry);
    target.rows.push(...entry.rows);
    if (entry.quota && (!target.quota || fleetMs(entry.quota.observedAt) > fleetMs(target.quota.observedAt))) target.quota = entry.quota;
  }
  return [...accounts.values()].map((entry) => {
    const [first] = entry.sources;
    const windows = new Map();
    for (const window of entry.record?.manualQuota?.windows ?? []) {
      windows.set(window.id, { ...window, observedAt: window.observedAt ?? entry.record.manualQuota.observedAt, manual: true });
    }
    for (const window of entry.quota?.windows ?? []) windows.set(window.id, { ...window, observedAt: entry.quota.observedAt });
    const label = entry.record?.label ?? [fleetSlotLabel(entry.provider), entry.quota?.plan, first?.location, first?.owner].filter(Boolean).join(" · ");
    return { ...entry, windows: [...windows.values()], label, payer: entry.record?.payer ?? null };
  }).sort((a, b) => a.provider.localeCompare(b.provider) || a.label.localeCompare(b.label));
}

function fleetQuotaWindowState(window, now) {
  const reset = fleetMs(window.resetsAt);
  if (reset && reset <= now) return "Reset passed";
  if (window.manual) return "Entered";
  return now - fleetMs(window.observedAt) > FLEET_QUOTA_FRESH_MS ? "Stale" : "Provider";
}

export { fleetQuotaAccounts, fleetQuotaWindowState };
