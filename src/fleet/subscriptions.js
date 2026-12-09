const FLEET_LOCAL_SUBSCRIPTION_PROVIDERS = new Set(["claude", "codex", "gemini", "grok"]);

/** The subscription plugin type describes the configured billing mode. It never identifies the provider account. */
function fleetLocalSubscription(type) {
  if (typeof type !== "string") return null;
  const [plugin, provider, extra] = type.split("/");
  if (extra !== undefined || !FLEET_LOCAL_SUBSCRIPTION_PROVIDERS.has(provider)) return null;
  return plugin === "ai.black4.subscriptions" || plugin === `black4.${provider}-subscription` ? provider : null;
}

/** Inventory is based on agent processes, not on community memberships or specialist definitions. */
function fleetSubscriptionUsage(hosts, device, businessNames) {
  const rows = [];
  for (const host of hosts) {
    const agents = new Map(host.agents?.map((agent) => [agent.pubkey, agent]));
    for (const agent of agents.values()) {
      const seat = agent.vitals?.seat;
      const provider = seat?.slot?.replace(/-key$/, "") ?? agent.harness ?? null;
      const health = agent.vitals?.health;
      const businessIds = new Set([host.businessId, agent.businessId, ...(agent.communities ?? []).map((c) => c.businessId)].filter(Boolean));
      rows.push({
        id: JSON.stringify(["host", host.id, agent.pubkey]), pubkey: agent.pubkey, name: agent.name || `${agent.pubkey.slice(0, 8)}…`,
        location: host.label ?? host.id, locationId: host.id, provider, owner: seat?.owner ?? null,
        billing: seat?.slot?.endsWith("-key") ? "key" : seat?.slot && seat.owner ? "subscription" : "unknown",
        quotaSource: seat?.owner && seat.slot && !seat.slot.endsWith("-key") ? fleetQuotaSource("host", host.id, seat.owner, provider) : null,
        model: agent.model ?? null,
        companies: [...new Set([...businessIds].map((id) => businessNames.get(id)).filter(Boolean))].sort(),
        observedAt: host.lastReadAt ?? null, live: host.healthy === true,
        running: host.healthy === true ? agent.running : null,
        turns: health?.turns ?? null, tokens: health?.tokens ?? null, limited: health?.lastHour?.rateLimited ?? null,
      });
    }
  }

  for (const agent of device.device) {
    if (agent.place !== "here") continue;
    rows.push({
      id: JSON.stringify(["device", agent.pubkey]), pubkey: agent.pubkey, name: agent.name || `${agent.pubkey.slice(0, 8)}…`,
      location: "This device", locationId: null, provider: agent.subscriptionProvider ?? agent.harness ?? null,
      owner: null, billing: agent.subscriptionProvider ? "subscription" : "unknown", companies: [],
      model: agent.model ?? null,
      observedAt: null, live: device.state === "live",
      running: device.state === "live" && agent.configProblem ? false : null,
      turns: fleetUsageCount(agent.usage?.turns), tokens: fleetUsageCount(agent.usage?.tokens), limited: null,
    });
  }

  return {
    rows,
    hosts: hosts.map(({ id, label, kind, healthy }) => ({ id, label: label ?? id, kind, live: healthy === true })),
    unavailableHosts: hosts.filter((host) => host.healthy !== true).map(({ label, id, needsApproval }) => ({
      id, label: label ?? id, needsApproval: needsApproval === true,
    })),
    deviceLive: device.state === "live",
  };
}

/** Community membership and Platform Control activity identify an agent, but cannot identify its sign-in. */
function fleetUnreportedUsage(agents, rows, communities) {
  const reported = new Set(rows.map((row) => row.pubkey));
  const companyByCommunity = new Map(communities.map((community) => [community.id, community.business?.name]));
  return agents.filter((agent) => !reported.has(agent.pubkey) && (!agent.retired || agent.deployments.some((deployment) => deployment.member)))
    .map((agent) => ({
      id: JSON.stringify(["unreported", agent.pubkey]), pubkey: agent.pubkey, name: agent.name,
      location: agent.runs === "someone-else" ? "Other device" : agent.runs === "hosted" ? "Buzz hosted" : "Host unknown",
      locationId: null, provider: null, owner: null, billing: "unknown", unreported: true,
      companies: [...new Set(agent.deployments.map((deployment) => companyByCommunity.get(deployment.communityId)).filter(Boolean))].sort(),
      observedAt: null, live: false, running: null, turns: null, tokens: null, limited: null,
    }));
}

const fleetUsageLocation = (row) => JSON.stringify([row.locationId, row.location]);

function fleetUsageGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
    const id = JSON.stringify([row.locationId, row.location, row.billing, row.provider, row.owner]);
    if (!groups.has(id)) groups.set(id, { id, ...row, rows: [] });
    groups.get(id).rows.push(row);
  }
  return [...groups.values()].map((group) => {
    const counts = group.rows.reduce((totals, row) => {
      if (row.live && row.limited != null) {
        totals.limited += row.limited;
        totals.reporting += 1;
      }
      return totals;
    }, { limited: 0, reporting: 0 });
    const rows = group.rows.toSorted((a, b) => a.name.localeCompare(b.name));
    return { ...group, ...counts, rows };
  }).sort((a, b) => b.limited - a.limited || a.location.localeCompare(b.location) || (a.provider ?? "").localeCompare(b.provider ?? ""));
}

const FLEET_REPORT_EVERY = 60_000;
const FLEET_REPORT_STALE = 3 * FLEET_REPORT_EVERY;
const FLEET_DEVICE_PREFS = "black4.fleet.device-reporting.v1:";
const fleetUsageCount = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;

function fleetOwnSubscriptionAgents(device) {
  if (device.state !== "live") return null;
  return device.device.filter((agent) => agent.place === "here" && agent.subscriptionProvider).map((agent) => ({
    pubkey: agent.pubkey, name: (agent.name?.trim() || agent.pubkey.slice(0, 8)).slice(0, 120), provider: agent.subscriptionProvider,
    turns: fleetUsageCount(agent.usage?.turns), tokens: fleetUsageCount(agent.usage?.tokens),
  }));
}

/** The staff member opts this device in. An opted-out device stops sending immediately, even if removal must retry. */
function fleetDeviceReporting({ scope, call, readDevice, readQuotas = () => [], storage = () => globalThis.localStorage, makeId = () => crypto.randomUUID(),
  repeat = setInterval, clear = clearInterval } = {}) {
  let identity = null;
  let prefs = null;
  let timer = null;
  let reporting = null;
  let result = null;
  const listeners = new Set();
  const notify = () => { for (const listener of listeners) listener(); };
  const storageKey = (who) => `${FLEET_DEVICE_PREFS}${who}`;
  const read = (who) => {
    if (!who) return null;
    try {
      const value = JSON.parse(storage()?.getItem(storageKey(who)) ?? "null");
      if (typeof value?.id === "string" && typeof value.label === "string" && typeof value.enabled === "boolean") return value;
    } catch {}
    return null;
  };
  const save = (who, value) => {
    const local = storage();
    if (!local) throw new Error("Buzz can't save this device's reporting preference.");
    if (value) local.setItem(storageKey(who), JSON.stringify(value));
    else local.removeItem(storageKey(who));
  };
  function publish() {
    if (reporting) return reporting;
    const who = identity;
    const config = prefs;
    if (!who || !config || scope() !== who) return Promise.resolve();
    const agents = config.enabled ? fleetOwnSubscriptionAgents(readDevice()) : null;
    if (config.enabled && agents === null) return Promise.resolve();
    const quotas = config.enabled ? readQuotas() : [];
    const inventory = config.enabled ? { label: config.label, agents, ...(quotas.length ? { quotas } : {}) } : null;
    reporting = (async () => {
      try {
        const answer = await Promise.resolve().then(() => {
          if (identity !== who || scope() !== who || prefs !== config) return null;
          return call("report_staff_fleet_device", { deviceId: config.id, inventory });
        });
        if (identity !== who || scope() !== who || prefs !== config) return;
        if (config.enabled && !fleetMs(answer?.reportedAt)) throw new Error("Black 4 didn't confirm the device report.");
        result = { error: null, reportedAt: answer?.reportedAt ?? null };
        if (!config.enabled) {
          save(who, null);
          prefs = null;
        }
      } catch (error) {
        if (identity === who && scope() === who && prefs === config) result = { error: fleetText(error), reportedAt: result?.reportedAt ?? null };
      } finally {
        reporting = null;
        notify();
      }
    })();
    return reporting;
  }
  function sync() {
    const who = scope();
    if (who === identity) return;
    if (timer !== null) clear(timer);
    timer = null;
    identity = who;
    prefs = read(who);
    result = null;
    if (who) {
      timer = repeat(() => void publish(), FLEET_REPORT_EVERY);
      void publish();
    }
    notify();
  }
  return {
    sync,
    publish,
    snapshot: () => ({ available: !!identity, prefs, ...result, sending: !!reporting }),
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    async set(label) {
      const who = identity;
      if (reporting) await reporting;
      if (!who || identity !== who || scope() !== who) throw new Error("Staff device reporting is unavailable.");
      const name = label?.trim();
      if (label !== null && (!name || name.length > 80)) throw new Error("Enter a device name of up to 80 characters.");
      if (label === null && !prefs) return;
      const next = { id: prefs?.id ?? makeId(), label: name ?? prefs?.label, enabled: label !== null };
      save(who, next);
      prefs = next;
      result = null;
      notify();
      await publish();
    },
    async list() {
      const who = identity;
      if (!who || scope() !== who) return null;
      const answer = await call("list_staff_fleet_devices");
      return identity === who && scope() === who ? answer : null;
    },
    saveAccount: (input) => call("save_staff_subscription_account", input),
    dispose() {
      if (timer !== null) clear(timer);
      timer = null;
      identity = null;
      listeners.clear();
    },
  };
}

function fleetSharedSubscriptionRows(devices, myDeviceId, now) {
  const rows = [];
  for (const device of devices ?? []) {
    if (!FLEET_KEY.test(device?.id ?? "") || (myDeviceId && device.ownDeviceId === myDeviceId) || !Array.isArray(device.agents)) continue;
    const reported = fleetMs(device.reportedAt);
    if (!reported || reported > now + FLEET_REPORT_EVERY) continue;
    const live = now - reported <= FLEET_REPORT_STALE;
    for (const agent of device.agents) {
      if (!FLEET_KEY.test(agent?.pubkey ?? "") || !FLEET_LOCAL_SUBSCRIPTION_PROVIDERS.has(agent.provider)) continue;
      rows.push({
        id: JSON.stringify(["reported-device", device.id, agent.pubkey]), pubkey: agent.pubkey, name: agent.name,
        location: device.label, locationId: device.id, provider: agent.provider, owner: device.owner,
        billing: "subscription", companies: [], observedAt: device.reportedAt, live, running: null,
        quotaSource: fleetQuotaSource("device", device.id, null, agent.provider),
        turns: fleetUsageCount(agent.turns), tokens: fleetUsageCount(agent.tokens), limited: null,
      });
    }
  }
  return rows;
}

export { fleetLocalSubscription, fleetSubscriptionUsage, fleetUnreportedUsage, fleetUsageLocation, fleetUsageGroups, fleetDeviceReporting, fleetSharedSubscriptionRows };
