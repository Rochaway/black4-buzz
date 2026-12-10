// ---- Command Center: page, live data, navigation, edit and deploy -----------
// Staff open "Black 4 Agents" in the dock and land here: every agent in every community, live. Data comes only from
// fleetCollector (src/fleet/data.js); fixtures never ship. Opens use Buzz's own navigation contract and report failure.

const FLEET_INJECT = Object.freeze(["react", "pages"]);
const FLEET_PAGE = "black4-command-center";
const FLEET_TITLE = "Command Center";
const FLEET_SWITCH_MS = 8000;

/** Joins this page asked for, by viewer, agent and destination, kept across remounts and navigation: "pending" until
 * Buzz lists the agent there, then "confirmed". A pending join is never repeated. */
function fleetJoins() {
  const joins = new Map();
  const listeners = new Set();
  const key = (viewer, pubkey, communityId) => `${viewer ?? ""}|${pubkey}|${communityId}`;
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch {} } };
  return {
    get: (viewer, pubkey, communityId) => joins.get(key(viewer, pubkey, communityId)) ?? null,
    set: (viewer, pubkey, communityId, state) => {
      if (state) joins.set(key(viewer, pubkey, communityId), state); else joins.delete(key(viewer, pubkey, communityId));
      emit();
    },
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

const fleetSelected = (ctx) => { try { return ctx.reflect?.get?.("communityReader")?.snapshot?.()?.selected ?? null; } catch { return null; } };

/** Resolves once Buzz's selected community is `origin`, or throws after `ms`. */
function fleetAwaitSelected(ctx, origin, { ms = FLEET_SWITCH_MS, wait = (n) => new Promise((r) => setTimeout(r, n)) } = {}) {
  const deadline = Date.now() + ms;
  const step = async () => {
    if (fleetSelected(ctx) === origin) return true;
    if (Date.now() > deadline) throw new Error("Buzz didn't switch to that community, so nothing was added");
    await wait(150);
    return step();
  };
  return step();
}

/** Adds one of this computer's agents to another community, the way Buzz's Agents page does, and proves it.
 * 1. switch Buzz to the destination and wait until it is selected; 2. ask Buzz there whether it can join, and use
 * the key Buzz returns; 3. join once; 4. confirm (community, agent) membership. A join that succeeded without a
 * confirmation reports `confirmed: false`, so the screen offers Check membership instead of joining again. */
async function fleetDeploy(ctx, { viewerKey, wait, switchMs, joins } = {}, agent, communityId) {
  const agents = ctx.agents;
  if (typeof agents?.join !== "function" || typeof agents?.joinable !== "function") throw new Error("This Buzz can't add agents to communities from a plugin");
  const viewer = fleetViewer(ctx, viewerKey);
  const prior = joins?.get(viewer, agent.pubkey, communityId);
  if (prior === "adding") throw new Error(`${agent.name} is already being added there`);
  if (prior) throw new Error(`${agent.name} was already added there: check its membership instead`);
  // Reserved before the first wait, so a second Add (another click, or a remounted page) can't reach Buzz.
  joins?.set(viewer, agent.pubkey, communityId, "adding");
  let joined = false;
  try {
    if (fleetSelected(ctx) !== communityId) {
      await fleetOpen(ctx, fleetOpenTarget({ communityId, agentPubkey: agent.pubkey }, viewer), { strict: true });
      await fleetAwaitSelected(ctx, communityId, { wait, ...(switchMs ? { ms: switchMs } : {}) });
    }
    const entry = (agents.joinable() ?? []).find((candidate) => candidate.pubkey === agent.pubkey);
    if (!entry) throw new Error(`Buzz won't add ${agent.name} here: it may already be in it, or belong to another account`);
    if (fleetSelected(ctx) !== communityId) throw new Error("Buzz switched away before joining, so nothing was added");
    joined = true;
    await agents.join(entry.key);
  } catch (error) {
    // Before Buzz was asked, nothing changed: release. After, Buzz may have joined and thrown anyway ("added but isn't
    // shown yet"): listed there is confirmed; Add comes back only when Buzz, still in that community, offers the agent
    // as joinable again (a refusal); anything else stays on Check membership.
    let next = null;
    if (joined) {
      let eligible = false;
      try { eligible = fleetSelected(ctx) === communityId && (agents.joinable() ?? []).some((c) => c.pubkey === agent.pubkey); } catch { eligible = false; }
      // Buzz saying it added the agent outranks an eligibility list that may be stale after a failed refresh.
      const added = /\bwas added\b/i.test(String(error?.message ?? ""));
      next = fleetMember(ctx, agent.pubkey, communityId) ? "confirmed" : eligible && !added ? null : "pending";
    }
    joins?.set(viewer, agent.pubkey, communityId, next);
    throw error;
  }
  const confirmed = fleetMember(ctx, agent.pubkey, communityId);
  joins?.set(viewer, agent.pubkey, communityId, confirmed ? "confirmed" : "pending");
  return { agent: agent.pubkey, communityId, confirmed };
}

/** Whether Buzz lists this agent as running in that community now. */
function fleetMember(ctx, pubkey, communityId) {
  try {
    const running = ctx.agents?.snapshot?.()?.running ?? [];
    const host = (value) => { const text = String(value ?? "").replace(/^relay:/, ""); try { return new URL(text.includes("://") ? text : `wss://${text}`).host.toLowerCase(); } catch { return null; } };
    const want = host(communityId);
    return !!want && running.some((row) => row.pubkey === pubkey && host(row.relay) === want);
  } catch { return false; }
}

/** Opens Buzz's own agent editor for this agent (name, instructions, model, workspace), in the community picked. */
function fleetEdit(ctx, { viewerKey } = {}, agent, communityId) {
  const viewer = fleetViewer(ctx, viewerKey);
  const where = communityId ?? agent.deployments?.[0]?.communityId ?? null;
  const target = where
    ? fleetOpenTarget({ communityId: where, agentPubkey: agent.pubkey }, viewer)
    : { version: 1, kind: "page", pluginId: "buzz.agents", pageId: "agents", route: { version: 1, params: { agent: agent.pubkey } } };
  return fleetOpen(ctx, target);
}

/** Per-community edit receipts from Black 4 hosts, kept across remounts so the drawer confirms every community. */
function fleetReceipts() {
  const byAgent = new Map(); // pubkey -> Map(communityKey -> receipt)
  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch {} } };
  const norm = (value) => {
    const text = String(value ?? "").replace(/^relay:/, "").trim();
    if (!text) return "";
    try { return new URL(text.includes("://") ? text : `wss://${text}`).host.toLowerCase(); } catch { return text.toLowerCase(); }
  };
  return {
    get: (pubkey) => {
      const map = byAgent.get(String(pubkey ?? "").toLowerCase());
      return map ? [...map.values()] : [];
    },
    forCommunity: (pubkey, communityId) => {
      const map = byAgent.get(String(pubkey ?? "").toLowerCase());
      if (!map) return null;
      return map.get(norm(communityId)) ?? null;
    },
    record: (pubkey, entries) => {
      const key = String(pubkey ?? "").toLowerCase();
      const map = new Map();
      for (const entry of entries ?? []) {
        const ck = norm(entry.communityId ?? entry.community);
        if (!ck) continue;
        map.set(ck, entry);
      }
      byAgent.set(key, map);
      emit();
    },
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

function fleetResolveHost(hosts, hostId) {
  const list = typeof hosts === "function" ? hosts() : hosts;
  return Array.isArray(list) ? list.find((h) => h && h.id === hostId) ?? null : null;
}

/** Stable definition id for a specialist, valid for agentctl (1..80 of [A-Za-z0-9_.:-]). */
function fleetDefinitionId(agent) {
  if (agent?.definition?.id) return agent.definition.id;
  if (agent?.pubkey) return `def-${String(agent.pubkey).toLowerCase().slice(0, 12)}`;
  return null;
}

/** Resolves Buzz's registered agent type key for a Black 4 hardware or cloud host. */
function fleetHostTypeKey(ctx, host) {
  let types = [];
  try { types = ctx.agents?.types?.() ?? ctx.agents?.snapshot?.()?.types ?? []; } catch { types = []; }
  const suffix = host?.kind === "cloud" ? `cloud-${host.id}` : "hardware";
  const found = Array.isArray(types)
    ? types.find((t) => {
      const key = String(t?.key ?? t?.id ?? "");
      return key === suffix || key.endsWith(`/${suffix}`);
    })
    : null;
  return found?.key ?? `ai.black4/${suffix}`;
}

/** Deploys a specialist to another community as its own per-community agent (own key, folder, memory and audience)
 * under the same definition id and revision via Buzz's `agents.create` (which calls provision + NIP-OA activate).
 * Supports deploying onto the source host or another healthy Black 4 host (`targetHostId`, e.g. a customer VM). */
async function fleetDeployHost(ctx, { hosts, askMachine, viewerKey, joins, desiredEdits, wait, switchMs } = {}, agent, communityId, targetHostId) {
  if (typeof askMachine !== "function") throw new Error("This Buzz can't reach Black 4 hosts from the plugin");
  if (typeof ctx.agents?.create !== "function") throw new Error("This Buzz can't create host agents from a plugin");
  const sourceHostId = agent.can?.deploy?.hostId ?? agent.host?.id;
  const sourceHost = fleetResolveHost(hosts, sourceHostId);
  if (!sourceHost) throw new Error(`Can't find host ${sourceHostId ?? "for this agent"} right now`);
  const targetHost = targetHostId ? fleetResolveHost(hosts, targetHostId) : sourceHost;
  if (!targetHost) throw new Error(`Can't find target host ${targetHostId} right now`);
  const viewer = fleetViewer(ctx, viewerKey);
  const prior = joins?.get(viewer, agent.pubkey, communityId);
  if (prior === "adding") throw new Error(`${agent.name} is already being added there`);
  joins?.set(viewer, agent.pubkey, communityId, "adding");
  try {
    const definitionId = fleetDefinitionId(agent);
    const saved = desiredEdits?.get?.(agent);
    const revision = Math.max(
      1,
      Number.isInteger(saved?.revision) ? saved.revision : 0,
      Number.isInteger(agent.definition?.revision) ? agent.definition.revision : 0,
      Number.isInteger(agent.definition?.appliedRevision) ? agent.definition.appliedRevision : 0,
    );
    let instructions = typeof saved?.changes?.instructions === "string" ? saved.changes.instructions : null;
    if (instructions === null) {
      try {
        instructions = await fleetReadHostInstructions({ hosts, askMachine }, agent);
      } catch (error) {
        throw new Error(`Couldn't read ${agent.name}'s instructions from ${sourceHost.label ?? sourceHost.id} — deployment stays pending until they can be read (${error?.message ?? error})`);
      }
    }
    // Stamp the source agent with the shared definition id if it wasn't linked to one yet.
    if (!agent.definition?.id && definitionId) {
      const stamp = await askMachine(sourceHost, {
        op: "definition.apply",
        pubkey: agent.pubkey,
        definition: { id: definitionId, revision },
        name: agent.name,
        ...(instructions ? { instructions } : {}),
      });
      if (stamp?.ok === false) throw new Error(stamp.error || `${sourceHost.label ?? sourceHost.id} couldn't link ${agent.name} to a definition`);
    }
    if (fleetSelected(ctx) !== communityId) {
      await fleetOpen(ctx, fleetOpenTarget({ communityId, agentPubkey: agent.pubkey }, viewer), { strict: true });
      await fleetAwaitSelected(ctx, communityId, { wait, ...(switchMs ? { ms: switchMs } : {}) });
    }
    const dest = (agent.can?.deploy?.destinations ?? []).find((d) => d.communityId === communityId);
    // A copy answers whom its original answers. Only a customer-facing original (it answers a business) answers the
    // destination's business; a staff agent stays a staff agent in a customer's community (agentctl refuses a
    // full-access agent that answers a business).
    const audience = agent.respondTo ?? (agent.deployments ?? []).map((d) => d.respondTo).find(Boolean) ?? null;
    const customerFacing = audience === "business" || agent.access === "platform";
    const answers = customerFacing
      ? (dest?.businessId ? { respondTo: "business", businessId: dest.businessId } : {})
      : audience ? { respondTo: audience } : {};
    const created = await ctx.agents.create({
      type: fleetHostTypeKey(ctx, targetHost),
      name: agent.name,
      ...(agent.picture ? { picture: agent.picture } : {}),
      config: {
        machine: targetHost.id,
        harness: agent.harness || "claude",
        ...(agent.model ? { model: agent.model } : {}),
        ...(instructions ? { instructions } : {}),
        ...answers,
        definition: { id: definitionId, revision },
      },
    });
    const newPubkey = typeof created?.pubkey === "string" ? created.pubkey.toLowerCase() : null;
    if (desiredEdits && definitionId) {
      const scopeKey = `def:${definitionId}`;
      const existingTargets = Array.isArray(saved?.targets) ? [...saved.targets] : [{
        pubkey: agent.pubkey,
        hostId: sourceHost.id,
        hostLabel: sourceHost.label ?? sourceHost.id,
        communityIds: (agent.deployments ?? []).map((d) => d.communityId),
      }];
      if (newPubkey && !existingTargets.some((t) => t.pubkey === newPubkey)) {
        existingTargets.push({ pubkey: newPubkey, hostId: targetHost.id, hostLabel: targetHost.label ?? targetHost.id, communityIds: [communityId] });
      }
      desiredEdits.put({
        scopeKey,
        definitionId,
        revision,
        changes: {
          name: agent.name,
          instructions,
          ...(agent.model ? { model: agent.model } : {}),
        },
        targets: existingTargets,
        savedAt: Date.now(),
      });
    }
    joins?.set(viewer, agent.pubkey, communityId, "confirmed");
    return { agent: newPubkey ?? agent.pubkey, sourceAgent: agent.pubkey, hostId: targetHost.id, definitionId, revision, communityId, confirmed: true };
  } catch (error) {
    joins?.set(viewer, agent.pubkey, communityId, null);
    throw error;
  }
}

/** "Also join new communities", per viewer and definition, on this device: `{ [definitionId]: { since, known: [communityId] } }`.
 * `known` is every community the viewer had when they turned it on: those are left to an explicit Add, so switching it on
 * never puts an agent into an existing community (a customer's, say) by surprise. */
function fleetEverywhere(viewer, storage = () => globalThis.localStorage) {
  const key = () => { const who = typeof viewer === "function" ? viewer() : viewer; return who ? `black4.fleet.everywhere.v1:${who}` : null; };
  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch {} } };
  const readAll = () => {
    const k = key(); if (!k) return {};
    try { const raw = JSON.parse(storage()?.getItem(k) ?? "{}"); return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}; } catch { return {}; }
  };
  const writeAll = (all) => {
    const k = key(); if (!k) return;
    try { if (Object.keys(all).length) storage()?.setItem(k, JSON.stringify(all)); else storage()?.removeItem(k); } catch {}
    emit();
  };
  return {
    get: (definitionId) => { const entry = definitionId ? readAll()[definitionId] : null; return entry && Array.isArray(entry.known) ? entry : null; },
    all: () => Object.entries(readAll()).filter(([, e]) => e && Array.isArray(e.known)).map(([definitionId, e]) => ({ definitionId, ...e })),
    set: (definitionId, on, knownIds = []) => {
      if (!definitionId) return;
      const all = readAll();
      if (on) all[definitionId] = { since: Date.now(), known: [...new Set(knownIds)] };
      else delete all[definitionId];
      writeAll(all);
    },
    /** Marks a community handled for this definition (added, or tried and failed): it is never tried twice on its own. */
    know: (definitionId, communityId) => {
      const all = readAll();
      const entry = all[definitionId];
      if (!entry || !Array.isArray(entry.known) || entry.known.includes(communityId)) return;
      entry.known.push(communityId);
      writeAll(all);
    },
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/** When the viewer opens a community they joined after switching "Also join new communities" on for an agent, adds the
 * agent there: Buzz creates agents only in the selected community, so this never switches communities itself.
 * Only when every Black 4 host answered (a copy on a silent host would otherwise look missing) and Buzz has the
 * community live. Each community is tried once; a failure is reported and left to the Add button. */
async function fleetAutoAdd(ctx, { everywhere, deploy, selected = () => fleetSelected(ctx), report } = {}, snapshot) {
  if (!everywhere || typeof deploy !== "function" || !snapshot?.agents?.length) return [];
  const here = selected();
  if (!here) return [];
  const community = (snapshot.communities ?? []).find((c) => c.id === here);
  if (!community || community.session !== "live") return [];
  if ((snapshot.hosts ?? []).some((h) => h.healthy !== true)) return [];
  const done = [];
  for (const entry of everywhere.all()) {
    if (entry.known.includes(here)) continue;
    // The original isn't stamped with its definition until its first copy is made: its pubkey names it until then.
    const copies = snapshot.agents.filter((a) => (a.definition?.id ?? `def-${a.pubkey.slice(0, 12)}`) === entry.definitionId);
    if (!copies.length) continue;
    if (copies.some((a) => (a.deployments ?? []).some((d) => d.communityId === here))) { everywhere.know(entry.definitionId, here); continue; }
    const lead = copies.find((a) => entry.definitionId === `def-${a.pubkey.slice(0, 12)}`) ?? copies[0];
    if (lead.can?.deploy?.via !== "host" || !(lead.can.deploy.destinations ?? []).some((d) => d.communityId === here)) continue;
    everywhere.know(entry.definitionId, here);
    try {
      done.push(await deploy(lead, here));
    } catch (error) {
      report?.(lead, here, error);
    }
  }
  return done;
}

/** Reads a machine or cloud agent's current instructions from its Black 4 host. */
async function fleetReadHostInstructions({ hosts, askMachine } = {}, agent) {
  if (typeof askMachine !== "function") throw new Error("This Buzz can't reach Black 4 hosts from the plugin");
  const hostId = agent.can?.edit?.hostId ?? agent.host?.id;
  const host = fleetResolveHost(hosts, hostId);
  if (!host) throw new Error(`Can't find host ${hostId ?? "for this agent"} right now`);
  const res = await askMachine(host, { op: "instructions.get", pubkey: agent.pubkey });
  if (res?.ok === false) throw new Error(res.error || "Couldn't read this agent's instructions");
  return String(res?.instructions ?? "");
}

function fleetNormalizeDefinitionReply(reply, communityId, host, revision) {
  const hostLabel = host?.label ?? host?.id ?? "host";
  if (reply?.ok === false || reply?.error) {
    const err = String(reply?.error ?? "Update failed");
    return { communityId, hostLabel, state: "error", error: err, text: `Failed: ${err}` };
  }
  const applied = reply?.applied ?? "now";
  const profilePending = reply?.profilePublished === false || reply?.definition?.profilePending === true;
  if (applied === "after-turn") {
    return { communityId, hostLabel, state: "after-turn", applied: "after-turn", text: `Applies after its current turn (r${revision})` };
  }
  if (applied === "saved") {
    return { communityId, hostLabel, state: "pending", applied: "saved", text: reply?.applies ? `Saved — ${reply.applies} (r${revision})` : `Saved for next start (r${revision})` };
  }
  if (profilePending) {
    return { communityId, hostLabel, state: "pending", applied, text: `Instructions updated · name pending (r${revision})` };
  }
  return { communityId, hostLabel, state: "confirmed", applied, text: `Updated (r${revision})` };
}

/** Durable desired edits per viewer, persisted in localStorage so offline hosts show as pending across Buzz reopens
 * and automatically catch up via `definition.apply` when they come back online without re-entering the edit. */
function fleetDesiredEdits(viewer, storage = () => globalThis.localStorage) {
  const key = () => { const who = typeof viewer === "function" ? viewer() : viewer; return who ? `black4.fleet.definitions.v1:${who}` : null; };
  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch {} } };
  const readAll = () => {
    const k = key(); if (!k) return {};
    try { const raw = JSON.parse(storage()?.getItem(k) ?? "{}"); return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}; } catch { return {}; }
  };
  const writeAll = (map) => {
    const k = key(); if (!k) return;
    try {
      if (Object.keys(map).length) storage()?.setItem(k, JSON.stringify(map));
      else storage()?.removeItem(k);
    } catch {}
    emit();
  };
  const scopeOf = (agent) => {
    const defId = fleetDefinitionId(agent);
    return defId ? `def:${defId}` : null;
  };
  return {
    scopeOf,
    get: (agent) => {
      const map = readAll();
      const s = scopeOf(agent);
      if (s && map[s]) return map[s];
      const pk = agent?.pubkey ? String(agent.pubkey).toLowerCase() : null;
      if (!pk) return null;
      return Object.values(map).find((rec) => Array.isArray(rec?.targets) && rec.targets.some((t) => t.pubkey === pk)) ?? null;
    },
    all: () => Object.values(readAll()),
    put: (record) => {
      if (!record?.scopeKey) return;
      const map = readAll();
      map[record.scopeKey] = record;
      writeAll(map);
    },
    clear: (scopeKey) => {
      const map = readAll();
      if (!(scopeKey in map)) return;
      delete map[scopeKey];
      writeAll(map);
    },
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/** Compares a persisted desired definition revision against each target's live `definition` from `list`,
 * so reopening Buzz immediately proves which communities are current, which are publishing profiles,
 * and which are still pending (e.g. offline host). */
function fleetRevisionReceipts(desiredEdits, snapshot, agent) {
  const desired = desiredEdits?.get?.(agent);
  if (!desired?.definitionId || !Number.isInteger(desired.revision) || !Array.isArray(desired.targets)) return [];
  const byPubkey = new Map((snapshot?.agents ?? []).map((a) => [a.pubkey, a]));
  const targets = new Map(desired.targets.map((t) => [t.pubkey, t]));
  // Include any live peers sharing this definition id that weren't in the stored list yet.
  for (const live of snapshot?.agents ?? []) {
    if (live.definition?.id === desired.definitionId && !targets.has(live.pubkey)) {
      targets.set(live.pubkey, {
        pubkey: live.pubkey,
        hostId: live.host?.id ?? null,
        hostLabel: live.host?.label ?? null,
        communityIds: (live.deployments ?? []).map((d) => d.communityId),
      });
    }
  }
  const out = [];
  for (const target of targets.values()) {
    const live = byPubkey.get(target.pubkey);
    const ids = target.communityIds?.length ? target.communityIds : (live?.deployments ?? []).map((d) => d.communityId);
    for (const communityId of ids) {
      const dep = (live?.deployments ?? []).find((d) => d.communityId === communityId);
      const liveDef = dep?.definition ?? live?.definition ?? null;
      const sameDef = liveDef?.id === desired.definitionId;
      const applied = sameDef && Number.isInteger(liveDef?.appliedRevision) ? liveDef.appliedRevision : null;
      const savedRev = sameDef && Number.isInteger(liveDef?.revision) ? liveDef.revision : null;
      const profilePending = sameDef && liveDef?.profilePending === true;
      const hostLabel = target.hostLabel ?? live?.host?.label ?? target.hostId ?? "host";
      if (!live || live.host?.healthy === false) {
        out.push({ communityId, hostLabel, state: "pending", text: applied != null ? `Pending — host offline (r${applied} of r${desired.revision})` : `Pending — host offline (r${desired.revision})` });
      } else if (applied != null && applied >= desired.revision && !profilePending) {
        out.push({ communityId, hostLabel, state: "confirmed", applied: "now", text: `Updated (r${applied})` });
      } else if (applied != null && applied >= desired.revision && profilePending) {
        out.push({ communityId, hostLabel, state: "pending", text: `Instructions updated · name pending (r${applied})` });
      } else if (savedRev != null && savedRev >= desired.revision && applied !== desired.revision) {
        out.push({ communityId, hostLabel, state: applied != null ? "after-turn" : "pending",
          text: applied != null ? `Applies after its turn (r${applied} → r${desired.revision})` : `Saved for next start (r${desired.revision})` });
      } else {
        out.push({ communityId, hostLabel, state: "pending", text: applied != null ? `Pending (r${applied} of r${desired.revision})` : `Pending (r${desired.revision})` });
      }
    }
  }
  return out;
}

/** Edits a machine or cloud specialist via `agentctl definition.apply` across every peer sharing its definition id.
 * Increments the integer revision and persists `{definitionId, revision, changes, targets}` in `desiredEdits` so
 * offline hosts show as pending across Buzz reopens and automatically catch up when they reconnect. */
async function fleetSaveHostEdit({ hosts, askMachine, receipts, desiredEdits, snapshot, revision: forcedRevision, onlyPubkeys } = {}, agent, changes = {}) {
  if (typeof askMachine !== "function") throw new Error("This Buzz can't reach Black 4 hosts from the plugin");
  const snap = typeof snapshot === "function" ? snapshot() : snapshot;
  const prior = desiredEdits?.get?.(agent) ?? null;
  const definitionId = prior?.definitionId ?? fleetDefinitionId(agent);
  const byPubkey = new Map((snap?.agents ?? []).map((a) => [a.pubkey, a]));
  const livePeers = definitionId && Array.isArray(snap?.agents)
    ? snap.agents.filter((a) => a.definition?.id === definitionId && (a.can?.edit?.hostId ?? a.host?.id))
    : [];
  const merged = new Map();
  for (const t of livePeers.length ? livePeers : [agent]) merged.set(t.pubkey, t);
  for (const remembered of prior?.targets ?? []) {
    if (!merged.has(remembered.pubkey)) {
      const live = byPubkey.get(remembered.pubkey);
      merged.set(remembered.pubkey, live ?? {
        pubkey: remembered.pubkey,
        name: agent.name,
        host: { id: remembered.hostId, label: remembered.hostLabel ?? remembered.hostId, healthy: false },
        deployments: (remembered.communityIds ?? []).map((communityId) => ({ communityId })),
      });
    }
  }
  const allTargets = [...merged.values()];
  const maxKnown = Math.max(
    0,
    Number.isInteger(prior?.revision) ? prior.revision : 0,
    ...allTargets.map((t) => Math.max(
      Number.isInteger(t.definition?.revision) ? t.definition.revision : 0,
      Number.isInteger(t.definition?.appliedRevision) ? t.definition.appliedRevision : 0,
    )),
  );
  const revision = Number.isInteger(forcedRevision) ? forcedRevision : (maxKnown + 1);
  const scopeKey = definitionId ? `def:${definitionId}` : null;
  const nextName = typeof changes.name === "string" ? changes.name.trim() : "";
  const nextModel = typeof changes.model === "string" ? changes.model.trim() : undefined;
  if (desiredEdits && scopeKey && !onlyPubkeys) {
    desiredEdits.put({
      scopeKey,
      definitionId,
      revision,
      changes: {
        ...(nextName ? { name: nextName } : {}),
        ...(typeof changes.instructions === "string" ? { instructions: changes.instructions } : {}),
        ...(nextModel !== undefined ? { model: nextModel } : {}),
      },
      targets: allTargets.map((t) => ({
        pubkey: t.pubkey,
        hostId: t.can?.edit?.hostId ?? t.host?.id ?? null,
        hostLabel: t.host?.label ?? null,
        communityIds: (t.deployments ?? []).map((d) => d.communityId),
      })),
      savedAt: Date.now(),
    });
  }
  const targets = onlyPubkeys ? allTargets.filter((t) => onlyPubkeys.has(t.pubkey)) : allTargets;
  const allReceipts = [];

  for (const target of targets) {
    const hostId = target.can?.edit?.hostId ?? target.host?.id;
    const host = fleetResolveHost(hosts, hostId);
    const offline = !host || target.host?.healthy === false;
    const targetCommunities = (target.deployments ?? []).map((d) => d.communityId);
    if (offline) {
      const applied = Number.isInteger(target.definition?.appliedRevision) ? target.definition.appliedRevision : null;
      const pending = targetCommunities.map((communityId) => ({
        communityId, hostLabel: target.host?.label ?? hostId ?? "host",
        state: "pending", text: applied != null ? `Pending — host offline (r${applied} of r${revision})` : `Pending — host offline (r${revision})`,
      }));
      receipts?.record(target.pubkey, pending);
      allReceipts.push(...pending);
      continue;
    }
    const req = {
      op: "definition.apply",
      pubkey: target.pubkey,
      definition: { id: definitionId, revision },
      ...(nextName ? { name: nextName } : {}),
      ...(typeof changes.instructions === "string" ? { instructions: changes.instructions } : {}),
      ...(nextModel !== undefined ? { model: nextModel } : {}),
    };
    let list;
    try {
      const res = await askMachine(host, req);
      list = targetCommunities.map((communityId) => fleetNormalizeDefinitionReply(res, communityId, host, revision));
    } catch (error) {
      const msg = String(error?.message ?? error ?? "Host request failed");
      const unreachable = /unreachable|offline|timeout|econn|fetch|answer/i.test(msg);
      list = targetCommunities.map((communityId) => unreachable
        ? { communityId, hostLabel: host.label ?? host.id, state: "pending", text: `Pending — host offline (r${revision})` }
        : { communityId, hostLabel: host.label ?? host.id, state: "error", error: msg, text: `Failed: ${msg}` });
    }
    receipts?.record(target.pubkey, list);
    allReceipts.push(...list);
  }
  if (targets.length > 1 && !onlyPubkeys) receipts?.record(agent.pubkey, allReceipts);
  return { definitionId, revision, receipts: allReceipts, targetCount: targets.length };
}

/** Automatically replays `definition.apply` onto any host that has come back healthy with a lagging revision.
 * Safe to repeat because agentctl's `definition.apply` is idempotent (`already` when at or above `revision`). */
async function fleetReconcilePendingEdits({ hosts, askMachine, receipts, desiredEdits, snapshot, inFlight = new Set(), onReconciled } = {}) {
  if (!desiredEdits || typeof askMachine !== "function" || !snapshot?.agents?.length) return [];
  const byPubkey = new Map(snapshot.agents.map((a) => [a.pubkey, a]));
  const caughtUp = [];
  for (const desired of desiredEdits.all()) {
    if (!desired?.definitionId || !Number.isInteger(desired.revision) || !Array.isArray(desired.targets)) continue;
    const lagging = new Set();
    let sampleAgent = null;
    for (const target of desired.targets) {
      const live = byPubkey.get(target.pubkey);
      if (!live) continue;
      sampleAgent ??= live;
      if (live.host?.healthy === false) continue;
      const liveDef = live.definition ?? null;
      const sameDef = liveDef?.id === desired.definitionId;
      const savedRev = sameDef && Number.isInteger(liveDef?.revision) ? liveDef.revision : 0;
      const appliedRev = sameDef && Number.isInteger(liveDef?.appliedRevision) ? liveDef.appliedRevision : 0;
      // Already saved at desired.revision (e.g. waiting for turn or next start) or already running it: nothing to resend.
      if (sameDef && (appliedRev >= desired.revision || savedRev >= desired.revision)) continue;
      const key = `${desired.definitionId}@${desired.revision}|${target.pubkey}`;
      if (inFlight.has(key)) continue;
      inFlight.add(key);
      lagging.add(target.pubkey);
    }
    if (!lagging.size || !sampleAgent) continue;
    try {
      const res = await fleetSaveHostEdit({ hosts, askMachine, receipts, desiredEdits, snapshot, revision: desired.revision, onlyPubkeys: lagging }, sampleAgent, desired.changes);
      caughtUp.push({ scopeKey: desired.scopeKey, definitionId: desired.definitionId, revision: desired.revision, receipts: res.receipts });
      onReconciled?.();
    } finally {
      for (const pk of lagging) inFlight.delete(`${desired.definitionId}@${desired.revision}|${pk}`);
    }
  }
  return caughtUp;
}

/** Combines live revision-vs-applied status from `desiredEdits` + `snapshot` with in-memory `receipts`,
 * so catching up while Buzz stays open immediately supersedes stale pending receipts while keeping
 * immediate transient error details until the host catches up. */
function fleetEffectiveReceipts(receipts, desiredEdits, snapshot, pubkey, agent) {
  const fromRevisions = agent ? fleetRevisionReceipts(desiredEdits, snapshot, agent) : [];
  const inMemory = receipts?.get?.(pubkey) ?? [];
  if (!fromRevisions.length) return inMemory;
  if (!inMemory.length) return fromRevisions;
  const byCommunity = new Map(inMemory.map((r) => [r.communityId, r]));
  return fromRevisions.map((rev) => {
    const mem = byCommunity.get(rev.communityId);
    if (!mem) return rev;
    if (rev.state === "confirmed") return rev;
    if (mem.state === "error") return mem;
    return rev;
  });
}

/** The collector as the screens read it: the last real fleet, never a sample. */
function fleetStore(collector, joins, receipts, desiredEdits, onSnapshot, everywhere) {
  return {
    snapshot: () => ({ snapshot: collector.snapshot(), loading: !collector.snapshot(), error: null }),
    subscribe: (fn) => {
      const off = collector.subscribe((nextSnap) => {
        try { onSnapshot?.(nextSnap); } catch {}
        fn();
      });
      const offJoins = joins?.subscribe?.(fn);
      const offReceipts = receipts?.subscribe?.(fn);
      const offDesired = desiredEdits?.subscribe?.(fn);
      const offEverywhere = everywhere?.subscribe?.(fn);
      return () => { off(); offJoins?.(); offReceipts?.(); offDesired?.(); offEverywhere?.(); };
    },
    refresh: (options) => collector.refresh(options),
    approve: () => collector.approve?.() ?? Promise.resolve(false),
    dispose: () => collector.dispose(),
  };
}

/** Pinned communities on this computer, per Buzz identity: the device's localStorage, quietly absent when blocked. */
function fleetPins(viewer, storage = () => globalThis.localStorage) {
  const key = () => { const who = viewer(); return who ? `black4.fleet.pins.v1:${who}` : null; };
  return {
    get() {
      const k = key(); if (!k) return [];
      try { const list = JSON.parse(storage()?.getItem(k) ?? "[]"); return Array.isArray(list) ? list.filter((id) => typeof id === "string") : []; } catch { return []; }
    },
    set(ids) {
      const k = key(); if (!k) return;
      try { if (ids.length) storage()?.setItem(k, JSON.stringify(ids)); else storage()?.removeItem(k); } catch {}
    },
  };
}

function fleetPart(child, bridge = {}) {
  const ctx = bridge.ctx ?? child; // data and navigation from the plugin; only the page lives in the child scope
  const React = child.react;
  const ui = buzzUi(React);
  const collector = fleetCollector(ctx, { call: bridge.call, hosts: bridge.hosts ?? [], refreshHosts: bridge.refreshHosts, askMachine: bridge.askMachine, viewerKey: bridge.viewerKey,
    readDevice: bridge.readDevice, teams: bridge.teams ?? null });
  const joins = bridge.joins ?? fleetJoins();
  const receipts = bridge.receipts ?? fleetReceipts();
  const viewer = () => fleetViewer(ctx, bridge.viewerKey);
  const desiredEdits = bridge.desiredEdits ?? fleetDesiredEdits(viewer);
  const everywhere = bridge.everywhere ?? fleetEverywhere(viewer);
  const autoNotes = new Map(); // definitionId -> { communityId, text, tone }
  const deployHost = (agent, communityId, targetHostId) => fleetDeployHost(ctx, { ...bridge, joins, desiredEdits }, agent, communityId, targetHostId);
  const reconcileInFlight = new Set();
  const store = fleetStore(collector, joins, receipts, desiredEdits, (nextSnap) => {
    void fleetReconcilePendingEdits({
      hosts: bridge.hosts, askMachine: bridge.askMachine, receipts, desiredEdits,
      snapshot: nextSnap, inFlight: reconcileInFlight, onReconciled: () => collector.refresh({ remote: true }),
    });
    void fleetAutoAdd(ctx, {
      everywhere,
      deploy: async (agent, communityId) => {
        const result = await deployHost(agent, communityId);
        autoNotes.set(result.definitionId, { communityId, tone: "ok", text: "Added on its own when you opened it" });
        collector.refresh({ remote: true });
        return result;
      },
      report: (agent, communityId, error) => {
        autoNotes.set(fleetDefinitionId(agent), { communityId, tone: "danger", text: `Couldn't add it on its own: ${error?.message ?? error}` });
        bridge.report?.(error);
      },
    }, nextSnap);
  }, everywhere);
  // What the page had open, so leaving for Buzz and coming back lands on the same agent.
  const memory = bridge.memory ?? { selectedPubkey: null, focusCommunity: null };
  // Another surface (the sidebar's Waiting on you card) asks the page to show a tab, whether or not it is mounted.
  const viewRequests = { listeners: new Set(), request(view) { memory.view = view; for (const fn of this.listeners) { try { fn(view); } catch {} } } };
  const screens = fleetScreens(React, store, {
    memory,
    viewRequests,
    callPlatform: bridge.call,
    deviceReporting: bridge.deviceReporting,
    readLocalQuotas: bridge.readLocalQuotas,
    async refreshLocalQuotas(providers) {
      const result = await bridge.readLocalProviderQuotas?.(providers);
      void bridge.deviceReporting?.publish?.();
      return result ?? [];
    },
    canSaveSubscriptionAccount: bridge.canSaveSubscriptionAccount,
    saveSubscriptionAccount: (input) => bridge.deviceReporting?.saveAccount(input),
    readHostQuota: (hostId, owner, provider, cached) => bridge.askMachine?.(hostId, { op: "quota.read", owner, provider, cached }, { timeoutMs: 22_000 }),
    pins: bridge.pins ?? fleetPins(viewer),
    openTarget: (target) => fleetOpen(ctx, fleetOpenTarget(target, viewer())),
    editAgent: (agent, communityId) => fleetEdit(ctx, bridge, agent, communityId),
    readHostInstructions: (agent) => fleetReadHostInstructions(bridge, agent),
    saveHostEdit: (agent, changes) => fleetSaveHostEdit({ ...bridge, receipts, desiredEdits, snapshot: () => collector.snapshot() }, agent, changes),
    syncReceipts: (pubkey, agent) => fleetEffectiveReceipts(receipts, desiredEdits, collector.snapshot(), pubkey, agent),
    receiptFor: (pubkey, communityId, agent) => fleetEffectiveReceipts(receipts, desiredEdits, collector.snapshot(), pubkey, agent)
      .find((r) => r.communityId === communityId) ?? null,
    deployAgent: (agent, communityId, targetHostId) => agent.can?.deploy?.via === "host"
      ? deployHost(agent, communityId, targetHostId)
      : fleetDeploy(ctx, { ...bridge, joins }, agent, communityId),
    // "Also join new communities": only for agents a Black 4 host makes copies of.
    everywhere: (agent) => {
      const definitionId = fleetDefinitionId(agent);
      const entry = everywhere.get(definitionId);
      return entry ? { on: true, note: autoNotes.get(definitionId) ?? null } : { on: false, note: autoNotes.get(definitionId) ?? null };
    },
    setEverywhere: (agent, on) => everywhere.set(fleetDefinitionId(agent), on, (collector.snapshot()?.communities ?? []).map((c) => c.id)),
    selectedCommunity: () => fleetSelected(ctx),
    joinState: (pubkey, communityId) => joins.get(viewer(), pubkey, communityId),
    checkJoin: (pubkey, communityId) => {
      const member = fleetMember(ctx, pubkey, communityId);
      if (member) joins.set(viewer(), pubkey, communityId, "confirmed");
      return member;
    },
  });
  const { CommandCenterPage } = screens;

  /** The dock's count: agents that are down plus conversations waiting on the viewer across every community Buzz has
   * open here, read from the snapshot the page already keeps (Buzz's own Activity badge counts the same way). */
  function FleetBadge() {
    const [, setTick] = React.useState(0);
    React.useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
    const fleet = store.snapshot()?.snapshot;
    const down = (fleet?.attention ?? []).filter((i) => i.severity === "down").length;
    const waiting = fleet?.waiting?.items?.length ?? 0;
    const count = down + waiting;
    const label = [down ? `${down} ${down === 1 ? "agent is" : "agents are"} down` : null, waiting ? `${waiting} waiting on you` : null].filter(Boolean).join(" · ");
    return count ? ui.CountBadge({ count, label }) : null;
  }

  const disposers = [];
  const reg = child.pages?.register?.({
    id: FLEET_PAGE,
    title: FLEET_TITLE,
    primary: true,
    icon: bridge.icon ?? ui.glyphImage("radar"),
    placement: "dock",
    layout: "workspace",
    badge: FleetBadge,
    component: CommandCenterPage,
  });
  if (typeof reg === "function") disposers.push(reg);
  else if (reg?.dispose) disposers.push(() => reg.dispose());

  // Every community in the sidebar, so moving between them is one click from anywhere (Joey, 2026-12-08).
  // What waits on you, from every community, one click from anywhere (Joey, 2026-12-09: "three clicks to get there").
  try { fleetWaitingCard(child, React, store, viewer, () => viewRequests.request("waiting")); } catch (error) { bridge.report?.(error); }
  try { fleetCommunitiesCard(child, React, store, viewer); } catch (error) { bridge.report?.(error); }

  return {
    store,
    CommandCenterPage,
    dispose() {
      for (const fn of disposers.splice(0)) { try { fn(); } catch {} }
      try { store.dispose(); } catch {}
    },
  };
}

/** Rows for the sidebar's Communities card: each community Buzz has, with what is wrong in it, if anything. */
function fleetCommunityRows(fleet, viewer) {
  if (!viewer) return [];
  const waiting = new Map();
  for (const item of fleet?.waiting?.items ?? []) waiting.set(item.communityId, (waiting.get(item.communityId) ?? 0) + 1);
  return (fleet?.communities ?? []).map((community) => {
    const down = community.counts?.unhealthy ?? 0;
    const asks = waiting.get(community.id) ?? 0;
    return {
      id: community.id, label: community.name || community.id, icon: typeof community.icon === "string" ? community.icon : null,
      trailing: down ? `${down} down` : asks ? `${asks} waiting` : undefined,
      destination: { version: 1, kind: "page", pluginId: "buzz.channels", pageId: "channels", scope: { viewer, communityOrigin: community.id } },
    };
  });
}

const FLEET_WAITING_CARD_ROWS = 8;
const fleetWaitingMs = (value) => typeof value === "number" ? value : Date.parse(value ?? "") || 0;

/** Rows for the sidebar's Waiting on you card, newest first: who, the start of what they said, where and when, and the
 * conversation to open. */
function fleetWaitingRows(fleet, viewer, now = Date.now()) {
  if (!viewer) return { rows: [], total: 0, notCounted: 0 };
  const items = [...(fleet?.waiting?.items ?? [])].sort((a, b) => fleetWaitingMs(b.createdAt) - fleetWaitingMs(a.createdAt));
  const agents = new Map((fleet?.agents ?? []).map((agent) => [agent.pubkey, agent]));
  const rows = [];
  for (const item of items) {
    if (rows.length >= FLEET_WAITING_CARD_ROWS) break;
    let destination;
    try { destination = fleetOpenTarget({ communityId: item.communityId, ...(item.open ?? { channelId: item.channelId }) }, viewer); } catch { continue; }
    const at = fleetWaitingMs(item.createdAt);
    rows.push({
      id: `${item.communityId}|${item.id}`,
      sender: item.sender?.name ?? agents.get(item.authorId)?.name ?? "Someone",
      // The community leads the second line: across communities, where it is matters as much as what it says.
      preview: [item.communityName, fleetPreviewText(item.preview, 80)].filter(Boolean).join(" · "),
      meta: at ? fleetFormatAge(at, now) : "",
      destination,
    });
  }
  return { rows, total: items.length, notCounted: (fleet?.waiting?.notCounted ?? []).length };
}

function fleetWaitingCard(child, React, store, viewer, openTab) {
  const h = React.createElement;
  let sections;
  try { sections = child.reflect?.get?.("sidebarSections") ?? child.sidebarSections; } catch { sections = undefined; }
  if (typeof sections?.registerCard !== "function") return;
  const ui = buzzUi(React);
  const tab = { version: 1, kind: "page", pluginId: "ai.black4.staff", pageId: FLEET_PAGE };
  const seeAll = (open) => { openTab(); open(tab); };
  sections.registerCard({
    id: "waiting", title: "Waiting on you", icon: ui.Glyph({ name: "inbox" }),
    component: ({ open }) => {
      const [, setTick] = React.useState(0);
      React.useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
      const { rows, total, notCounted } = fleetWaitingRows(store.snapshot()?.snapshot, viewer());
      return h(React.Fragment, null,
        ...rows.map((row) => h(ui.RailRow, { key: row.id, label: row.sender, subtitle: row.preview, meta: row.meta, onClick: () => open(row.destination) })),
        !rows.length ? h(ui.CardNote, null, store.snapshot()?.snapshot ? "Nothing is waiting on you" : "Reading your communities…") : null,
        total > rows.length ? h(ui.RailRow, { key: "all", label: `See all ${total}`, onClick: () => seeAll(open) }) : null,
        notCounted ? h(ui.CardNote, null, `${notCounted} ${notCounted === 1 ? "community isn't" : "communities aren't"} counted`) : null);
    },
  });
}

function fleetCommunitiesCard(child, React, store, viewer) {
  const h = React.createElement;
  let sections;
  try { sections = child.reflect?.get?.("sidebarSections") ?? child.sidebarSections; } catch { sections = undefined; }
  if (!sections) return;
  const ui = buzzUi(React);
  const Mark = ({ row }) => h(ui.InitialTile, { label: row.label, src: row.icon, color: fleetTileColor(row.id) });
  const useRows = () => {
    const [, setTick] = React.useState(0);
    React.useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
    return fleetCommunityRows(store.snapshot()?.snapshot, viewer());
  };
  const card = { id: "communities", title: "Communities", icon: ui.Glyph({ name: "route" }) };
  if (typeof sections.registerCard === "function") {
    sections.registerCard({ ...card, component: ({ Row }) => {
      const rows = useRows();
      if (!rows.length) return h(ui.CardNote, null, "Loading communities…");
      return h(React.Fragment, null, ...rows.map((row) => h(Row, { key: row.id, label: row.label, icon: h(Mark, { row }), trailing: row.trailing, destination: row.destination })));
    } });
    return;
  }
  // Older Buzz: the host draws plain rows.
  let last = [];
  sections.register?.({ version: 1, ...card,
    rows: { snapshot: () => {
      const next = fleetCommunityRows(store.snapshot()?.snapshot, viewer()).map((row) => ({ id: row.id, label: row.label, ...(row.trailing ? { status: row.trailing } : {}) }));
      if (JSON.stringify(next) !== JSON.stringify(last)) last = next;
      return last;
    }, subscribe: (listener) => store.subscribe(listener) },
    select: (row) => fleetCommunityRows(store.snapshot()?.snapshot, viewer()).find((r) => r.id === row.id)?.destination,
  });
}

/** Staff-gated slot for the Command Center: offered only while staff + connected. */
function fleetSlot(ctx, bridge = {}) {
  let scope = null;
  let part = null;
  let offered = false;
  // Outlive the page and the scope: a join asked for stays pending until Buzz lists it, whatever remounts between.
  const joins = fleetJoins();
  const receipts = fleetReceipts();
  const memory = { selectedPubkey: null, focusCommunity: null };
  const start = (child) => {
    try { part = fleetPart(child, { ...bridge, ctx, joins, receipts, memory }); } catch (error) { bridge.report?.(error); }
  };
  const withdraw = () => {
    if (!offered && !scope && !part) return;
    offered = false;
    try { part?.dispose?.(); } catch {}
    part = null;
    const current = scope;
    scope = null;
    try { Promise.resolve(current?.dispose?.()).catch(() => {}); } catch {}
  };
  const offer = () => {
    if (offered) return;
    offered = true;
    try {
      if (typeof ctx.plugin === "function") {
        scope = ctx.plugin({
          name: "black4-command-center",
          inject: FLEET_INJECT,
          apply: (child) => {
            start(child);
            child.effect?.(() => () => { try { part?.dispose?.(); } catch {} part = null; });
          },
        });
      } else {
        start(ctx);
      }
    } catch (error) {
      offered = false;
      bridge.report?.(error);
    }
  };
  return {
    offer,
    withdraw,
    dispose: withdraw,
    get offered() { return offered; },
    get part() { return part; },
  };
}

export { fleetCommunityRows, fleetWaitingRows, fleetWaitingCard, fleetCommunitiesCard, fleetJoins, fleetReceipts, fleetDesiredEdits, fleetEverywhere, fleetAutoAdd, fleetRevisionReceipts, fleetEffectiveReceipts, fleetReconcilePendingEdits, fleetPins, fleetDeploy, fleetDeployHost, fleetReadHostInstructions, fleetSaveHostEdit, fleetMember, fleetEdit, fleetStore, fleetPart, fleetSlot, FLEET_PAGE, FLEET_TITLE };
