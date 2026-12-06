// ---- Team directory: the evidence fleetTeam needs, for any signed-in person --------
// The customer's Agents page, the mention picker and message bylines label agents
// for people who have no Command Center: a customer signed in to Black 4 included.
// Everything here is evidence the viewer is entitled to and nobody can fake:
//   - the hosts they may reach answer which agents they run (agentctl `list`);
//   - Black 4 says which owner keys are staff and which are their company's people
//     (get_buzz_audience, from links people made themselves and live membership);
//   - an agent's owner is the NIP-OA owner whose signature over that agent key we
//     checked here. A profile's ownerPubkey is only a hint: Buzz itself calls it
//     "display metadata, never authorization", and anyone can type a staff key there.

const FLEET_TEAM_MAX_AGE_MS = 5 * 60 * 1000;
const FLEET_TEAM_RETRY_MS = 60 * 1000;
const FLEET_HEX64 = /^[0-9a-f]{64}$/;
const FLEET_HEX128 = /^[0-9a-f]{128}$/;

// BIP-340 Schnorr verification over secp256k1, for NIP-OA owner attestations. Buzz runs
// plug-ins without packages, and WebCrypto has no secp256k1, so this is the textbook check.
const SECP_P = 2n ** 256n - 0x1000003d1n;
const SECP_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const SECP_G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n, 1n];
const secpMod = (a) => { const r = a % SECP_P; return r >= 0n ? r : r + SECP_P; };
const secpPow = (base, exp) => { let r = 1n; let b = secpMod(base); let e = exp; while (e > 0n) { if (e & 1n) r = (r * b) % SECP_P; b = (b * b) % SECP_P; e >>= 1n; } return r; };
const SECP_ZERO = [0n, 1n, 0n];
function secpDouble([x, y, z]) {
  if (z === 0n || y === 0n) return SECP_ZERO;
  const yy = (y * y) % SECP_P;
  const s = (4n * x * yy) % SECP_P;
  const m = (3n * x * x) % SECP_P;
  const x3 = secpMod(m * m - 2n * s);
  return [x3, secpMod(m * (s - x3) - 8n * yy * yy), (2n * y * z) % SECP_P];
}
function secpAdd(a, b) {
  if (a[2] === 0n) return b;
  if (b[2] === 0n) return a;
  const z1z1 = (a[2] * a[2]) % SECP_P, z2z2 = (b[2] * b[2]) % SECP_P;
  const u1 = (a[0] * z2z2) % SECP_P, u2 = (b[0] * z1z1) % SECP_P;
  const s1 = (a[1] * b[2] * z2z2) % SECP_P, s2 = (b[1] * a[2] * z1z1) % SECP_P;
  if (u1 === u2) return s1 === s2 ? secpDouble(a) : SECP_ZERO;
  const hh = secpMod(u2 - u1), r = secpMod(s2 - s1);
  const h2 = (hh * hh) % SECP_P, h3 = (hh * h2) % SECP_P, v = (u1 * h2) % SECP_P;
  const x3 = secpMod(r * r - h3 - 2n * v);
  return [x3, secpMod(r * (v - x3) - s1 * h3), (hh * a[2] * b[2]) % SECP_P];
}
function secpMul(point, k) {
  let out = SECP_ZERO;
  let add = point;
  for (let e = k; e > 0n; e >>= 1n) { if (e & 1n) out = secpAdd(out, add); add = secpDouble(add); }
  return out;
}
const fleetHexBytes = (hex) => Uint8Array.from(hex.match(/../g).map((b) => parseInt(b, 16)));
const fleetBytesHex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const fleetSha256 = async (bytes) => new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));

/** True when `sigHex` is a BIP-340 signature by x-only key `keyHex` over the 32 bytes `message`. */
async function fleetSchnorrVerify(sigHex, message, keyHex) {
  if (!FLEET_HEX128.test(sigHex) || !FLEET_HEX64.test(keyHex) || message?.length !== 32) return false;
  const x = BigInt(`0x${keyHex}`);
  if (x >= SECP_P) return false;
  const c = secpMod(x * x * x + 7n);
  let y = secpPow(c, (SECP_P + 1n) / 4n);
  if ((y * y) % SECP_P !== c) return false;
  if (y & 1n) y = SECP_P - y;
  const r = BigInt(`0x${sigHex.slice(0, 64)}`), s = BigInt(`0x${sigHex.slice(64)}`);
  if (r >= SECP_P || s >= SECP_N) return false;
  const tag = await fleetSha256(new TextEncoder().encode("BIP0340/challenge"));
  const e = BigInt(`0x${fleetBytesHex(await fleetSha256(new Uint8Array([...tag, ...tag, ...fleetHexBytes(sigHex.slice(0, 64)), ...fleetHexBytes(keyHex), ...message])))}`) % SECP_N;
  const point = secpAdd(secpMul(SECP_G, s), secpMul([x, y, 1n], (SECP_N - e) % SECP_N));
  if (point[2] === 0n) return false;
  const zi = secpPow(point[2], SECP_P - 2n), zi2 = (zi * zi) % SECP_P;
  const ax = (point[0] * zi2) % SECP_P, ay = (point[1] * zi2 * zi) % SECP_P;
  return (ay & 1n) === 0n && ax === r;
}

/** NIP-OA conditions ("kind=0&created_at<1800000000") hold for `event`; "" always does. */
function fleetAuthConditions(conditions, event) {
  if (conditions === "") return true;
  return conditions.split("&").every((clause) => {
    const m = /^(kind=|created_at<|created_at>)(0|[1-9][0-9]*)$/.exec(clause);
    if (!m) return false;
    const n = Number(m[2]);
    return m[1] === "kind=" ? event.kind === n : m[1] === "created_at<" ? event.created_at < n : event.created_at > n;
  });
}

/** The owner a signed NIP-OA `auth` tag on `event` attests for `event.pubkey`, or null. */
async function fleetAgentOwner(event) {
  const target = String(event?.pubkey ?? "").toLowerCase();
  const tags = (Array.isArray(event?.tags) ? event.tags : []).filter((tag) => Array.isArray(tag) && tag[0] === "auth");
  if (!FLEET_HEX64.test(target) || tags.length !== 1) return null;
  const [, owner, conditions, sig] = tags[0];
  if (tags[0].length !== 4 || !FLEET_HEX64.test(owner ?? "") || owner === target || typeof conditions !== "string" || !fleetAuthConditions(conditions, event)) return null;
  try {
    const digest = await fleetSha256(new TextEncoder().encode(`nostr:agent-auth:${target}:${conditions}`));
    return (await fleetSchnorrVerify(sig ?? "", digest, owner)) ? owner : null;
  } catch { return null; }
}

/**
 * One directory per signed-in Buzz. `call(name, args)` is a Black 4 MCP call; `hosts()` the hosts this
 * person may reach and `askMachine(host, request, opts)` asks one; `community()` the active community's
 * origin and `session()` its relay session (to read an agent's profile for its owner attestation).
 */
function fleetTeamDirectory({ call, hosts = () => [], askMachine, community = () => null, session = () => null,
  now = () => Date.now(), maxAgeMs = FLEET_TEAM_MAX_AGE_MS, later = (fn) => setTimeout(fn, 25) } = {}) {
  const listeners = new Set();
  let version = 0;
  let remote = null; // { at, community, available, hostAgents, hostsComplete, audience, names, communityBusiness }
  let reading = null;
  let failedAt = 0;
  const owners = new Map(); // agent key -> verified owner key, or null for none
  // agent key -> ms its newest profile was published. A host list read before an agent's profile
  // existed can't say the agent isn't on a host: it was likely just created there.
  const profileAt = new Map();
  const recheckedFor = new Map(); // agent key -> the host list read that was asked for on its account
  const pending = new Map(); // session -> Set of agent keys
  let flushing = null;
  const ownerFailed = new Map(); // agent key -> ms of a read that failed
  const bump = () => { version += 1; for (const listener of [...listeners]) { try { listener(); } catch {} } };
  const hostList = () => { try { const list = hosts(); return Array.isArray(list) ? list : []; } catch { return []; } };
  const answer = async (name, args) => { try { return fleetAnswer(await call(name, args)); } catch { return null; } };

  const readHosts = async () => {
    const list = hostList();
    if (!list.length || typeof askMachine !== "function") return { hostAgents: new Map(), hostsComplete: !list.length };
    const hostAgents = new Map();
    let complete = true;
    await Promise.all(list.map(async (host) => {
      try {
        const reply = await askMachine(host, { op: "list" }, { timeoutMs: 15_000 });
        if (reply && reply.ok === false) throw new Error(reply.error || "refused");
        for (const row of reply?.agents ?? []) {
          if (!FLEET_HEX64.test(String(row?.pubkey ?? "").toLowerCase())) continue;
          const key = row.pubkey.toLowerCase();
          const kind = host.kind === "hardware" ? "hardware" : "cloud";
          const businessId = row.respondTo === "business" ? row.audience?.businessId ?? row.businessId : undefined;
          const prior = hostAgents.get(key);
          // A customer's cloud host outranks a Black 4 machine, as in the fleet model.
          if (!prior || kind === "cloud") hostAgents.set(key, { host: { kind, businessId: host.businessId ?? undefined }, businessId: typeof businessId === "string" && businessId ? businessId : prior?.businessId });
        }
      } catch { complete = false; }
    }));
    return { hostAgents, hostsComplete: complete };
  };

  const readRemote = () => {
    if (reading) return reading;
    const where = fleetHost(community());
    reading = (async () => {
      const [audience, businesses, machines] = await Promise.all([answer("get_buzz_audience", {}), answer("list_businesses", {}), readHosts()]);
      const names = businesses ? fleetBusinessNames(businesses) : new Map();
      const held = businesses ? fleetBusinesses(businesses).get(where) ?? null : null;
      const keys = new Map();
      const take = (data) => { for (const entry of data?.keys ?? []) { const k = String(entry?.pubkey ?? "").toLowerCase(); if (FLEET_HEX64.test(k) && !keys.has(k)) keys.set(k, { kind: entry.kind === "staff" ? "staff" : "customer", businessId: entry.businessId ?? undefined }); } };
      take(audience);
      // Staff see only staff keys unless they name a business: name the one that holds this community.
      if (held && audience && !(audience.keys ?? []).some((entry) => entry?.businessId === held.id)) take(await answer("get_buzz_audience", { businessId: held.id }));
      const available = Boolean(audience || machines.hostAgents.size);
      remote = { at: now(), community: where, available, ...machines, audience: keys, names, communityBusiness: held };
      if (!available) failedAt = now();
      reading = null;
      bump();
    })().catch(() => { reading = null; failedAt = now(); });
    return reading;
  };
  const fresh = () => {
    const where = fleetHost(community());
    if (reading) return;
    if (remote && remote.community === where && now() - remote.at < (remote.available ? maxAgeMs : FLEET_TEAM_RETRY_MS)) return;
    if (!remote && failedAt && now() - failedAt < FLEET_TEAM_RETRY_MS) return;
    void readRemote();
  };

  const flush = () => {
    flushing = null;
    for (const [relay, keys] of [...pending]) {
      pending.delete(relay);
      const authors = [...keys];
      void Promise.resolve().then(() => relay.readRemote([{ kinds: [0], authors, limit: authors.length * 2 }])).then(async (events) => {
        const newest = new Map();
        for (const event of Array.isArray(events) ? events : []) {
          const key = String(event?.pubkey ?? "").toLowerCase();
          if (event?.kind !== 0 || !keys.has(key)) continue;
          if (!newest.has(key) || newest.get(key).created_at < event.created_at) newest.set(key, event);
        }
        for (const key of authors) {
          owners.set(key, newest.has(key) ? await fleetAgentOwner(newest.get(key)) : null);
          const at = Number(newest.get(key)?.created_at);
          if (Number.isFinite(at)) profileAt.set(key, at * 1000);
        }
        bump();
      }, () => { for (const key of authors) ownerFailed.set(key, now()); });
    }
  };
  /** The verified owner of `pubkey`: a key, null for none, undefined while unread (it is then asked for). */
  const ownerOf = (pubkey, relay = session()) => {
    const key = String(pubkey ?? "").toLowerCase();
    if (owners.has(key)) return owners.get(key);
    if (!relay || typeof relay.readRemote !== "function" || now() - (ownerFailed.get(key) ?? -Infinity) < FLEET_TEAM_RETRY_MS) return undefined;
    if (!pending.has(relay)) pending.set(relay, new Set());
    pending.get(relay).add(key);
    flushing ??= later(flush);
    return undefined;
  };

  /** True while the host list predates `key`'s profile (with a minute's slack for clocks) and a
   * fresh read is under way. Each agent gets one such read; after it, its owner decides. */
  const newerThanHosts = (key) => {
    const at = profileAt.get(key);
    if (at === undefined || !hostList().length || remote.at >= at + FLEET_TEAM_RETRY_MS) return false;
    const asked = recheckedFor.get(key);
    if (asked !== undefined && remote.at > asked) return false; // the read asked for it is in: it isn't on a host
    if (asked === undefined) { recheckedFor.set(key, remote.at); void readRemote(); }
    return true;
  };

  return {
    version: () => version,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    refresh() { remote = null; failedAt = 0; return readRemote(); },
    ownerOf,
    /** What Black 4 says of an owner key: { staff, businessId } or null. */
    ownerTeam(ownerKey) {
      fresh();
      const entry = ownerKey ? remote?.audience?.get(String(ownerKey).toLowerCase()) : null;
      return entry ? { staff: entry.kind === "staff", ...(entry.businessId ? { businessId: entry.businessId } : {}) } : null;
    },
    /** The team of `pubkey`, or null when nothing is known yet or it isn't an agent (`agent` false). */
    teamOf(pubkey, { agent = true, relay } = {}) {
      fresh();
      const key = String(pubkey ?? "").toLowerCase();
      // Its profile is read alongside Black 4 and the hosts, not after them.
      if (agent && !remote?.hostAgents?.has(key)) ownerOf(key, relay);
      if (!remote?.available) return null;
      const entry = remote.hostAgents.get(key);
      if (!entry && !agent) return null;
      if (!entry && newerThanHosts(key)) return null; // asked the hosts again: no label beats a wrong one
      const owner = entry?.host ? null : ownerOf(key, relay);
      if (!entry && owner === undefined) return null; // still reading its profile: no label beats a wrong one
      const known = owner ? remote.audience.get(owner) : null;
      return fleetTeam({
        host: entry?.host ?? null,
        businessId: entry?.businessId ?? null,
        owner: known ? { staff: known.kind === "staff", ...(known.businessId ? { businessId: known.businessId } : {}) } : null,
        hostsComplete: remote.hostsComplete,
        businessName: (id) => remote.names.get(id),
        communityBusiness: remote.communityBusiness,
      });
    },
  };
}

/** Keep registered Buzz marks subscribed while replacing all evidence on a sign-in or relay change. */
function fleetTeamSession() {
  let current = null;
  let unsubscribe;
  const listeners = new Set();
  const notify = () => { for (const listener of listeners) listener(); };
  return {
    use(directory) {
      if (directory === current) return;
      unsubscribe?.();
      current = directory;
      unsubscribe = current?.subscribe(notify);
      notify();
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    teamOf: (...args) => current?.teamOf(...args) ?? null,
    ownerOf: (...args) => current?.ownerOf(...args),
    ownerTeam: (...args) => current?.ownerTeam(...args) ?? null,
  };
}

/** Puts the team beside agents' names in Buzz itself: the mention picker (an identity mark) and every
 * message byline (a message action's marker, the one byline slot Buzz gives plug-ins). Its menu entry
 * says why. Draws nothing until the directory knows. */
function fleetTeamMarks(ctx, teams) {
  const React = ctx.react;
  const conversation = ctx.conversation;
  if (!React || !conversation) return;
  const h = React.createElement;
  const ui = buzzUi(React);
  const useTeams = () => {
    const [, setTick] = React.useState(0);
    React.useEffect(() => teams.subscribe(() => setTick((n) => n + 1)), []);
  };
  const isAgent = (profiles, pubkey) => { try { return profiles?.snapshot?.()?.get?.(pubkey)?.isAgent === true; } catch { return false; } };
  const relayOf = (session) => (typeof session?.readRemote === "function" ? session : undefined);
  const Badge = ({ team }) => h(ui.StatusBadge, { tone: fleetTeamTone(team), title: team.why }, fleetTeamLabel(team));

  function TeamMark({ pubkey, profiles }) {
    useTeams();
    const team = teams.teamOf(pubkey, { agent: isAgent(profiles, pubkey) });
    return team ? h(Badge, { team }) : null;
  }
  conversation.registerIdentityMark?.({ id: "black4-team", title: "Black 4 team", component: TeamMark });

  const teamFor = (message, session) => teams.teamOf(message?.authorId, { agent: isAgent(session?.profiles, message?.authorId) || message?.agentEnvelope === true, relay: relayOf(session) });
  conversation.registerMessageAction?.({
    id: "black4-team",
    title: "Whose agent is this?",
    matches: (message, session) => Boolean(teamFor(message, session)),
    subscribe: (listener) => teams.subscribe(listener),
    marker: function TeamMarker({ message, session }) {
      useTeams();
      const team = teamFor(message, session);
      return team ? h(Badge, { team }) : null;
    },
    component: function TeamWhy({ message, session, close }) {
      useTeams();
      const team = teamFor(message, session);
      return h(ui.Stack, { gap: 2 },
        team ? h(Badge, { team }) : null,
        ui.Line(team?.why ?? "Black 4 can't confirm whose computer runs it."),
        ui.Caption("Black 4 staff agents run on Black 4's own computers. A customer's agents run on the cloud host Black 4 set up for them, or on their own computers."),
        h(ui.Actions, null, h(ui.Button, { size: "sm", onClick: close }, "Close")));
    },
  });
}

export { fleetTeamSession, fleetTeamDirectory, fleetTeamMarks, fleetAgentOwner, fleetSchnorrVerify, FLEET_TEAM_MAX_AGE_MS };
