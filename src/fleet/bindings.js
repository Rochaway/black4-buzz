// ---- Who an agent works for: the read model and the Black 4 calls -----------
// Platform Control records, for each agent key, who it works for: the team at a
// business (through the seat), one person (their own tools, narrowed by a
// cap), or Black 4 staff. This file turns a recorded binding into the words the
// screens show (Works for, what it can use, its status) and wraps the four
// Platform Control operations behind one small client, so the screens never see
// the operation names. On screen the words are always "works for", "can use",
// "waiting for Dana to accept": never binding, principal, seat or key.

/** The Platform Control operations (retail-edge #1924). `call(name, args)` is the Black 4 MCP. */
const BINDING_OPERATIONS = Object.freeze({
  set: "set_agent_binding",
  list: "list_agent_bindings",
  revoke: "revoke_agent_binding",
  restore: "restore_agent_binding",
});

/** Every call the screens make, as Platform Control takes it. */
function bindingsClient(call) {
  if (typeof call !== "function") throw new Error("bindingsClient needs the Black 4 call(name, args) function.");
  const list = async (args = {}) => {
    const result = await call(BINDING_OPERATIONS.list, args);
    return Array.isArray(result?.bindings) ? result.bindings : [];
  };
  return {
    /** Agents bound in one business, for one person, or one agent. */
    list,
    /** The whole directory a staff member sees, revoked ones included. */
    listAll: (args = {}) => list({ ...args, includeRevoked: true }),
    /** Creates (or changes) who an agent works for. `draft` is bindingDraftToOperation()'s result. */
    set: (draft) => call(BINDING_OPERATIONS.set, draft),
    /** One agent's current record, revoked or not; null when Platform Control no longer has it. */
    one: async (agentKey) => (await list({ agentKey, includeRevoked: true }))[0] ?? null,
    /** The person's own Accept of a delegated agent: exactly what they saw (`revision` is the record's edit counter,
     * bumped on every change; `updatedAt` is only for display).
     * Platform Control answers 409 agent_binding_changed when it changed underneath them; that reads as one sentence
     * and the screen fetches it again. Personal accounts are a separate step in their profile. */
    accept: async (binding) => {
      try {
        return await call(BINDING_OPERATIONS.set, { agentKey: binding.agentKey, worksFor: "person", accept: true, revision: binding.revision });
      } catch (failure) {
        if (bindingChanged(failure)) throw Object.assign(new Error(BINDING_CHANGED_MESSAGE), { code: "agent_binding_changed", changed: true });
        throw failure;
      }
    },
    revoke: (agentKey) => call(BINDING_OPERATIONS.revoke, { agentKey }),
    /** Staff only. */
    restore: (agentKey) => call(BINDING_OPERATIONS.restore, { agentKey }),
  };
}

const BINDING_CHANGED_MESSAGE = "This assistant changed since you opened it. Review it again.";
const bindingChanged = (failure) => failure?.code === "agent_binding_changed" || failure?.serverCode === "agent_binding_changed"
  || failure?.changed === true || failure?.data?.error?.code === "agent_binding_changed"
  || /agent_binding_changed/.test(String(failure?.message ?? ""));
const bindingUnavailable = (failure) => failure?.code === "unavailable"
  || failure?.serverCode === "unknown_tool" || failure?.serverCode === "tool_not_found"
  || /unknown tool|tool_not_found/i.test(String(failure?.message ?? ""));

/** Strips Platform Control actor-ref prefixes ("black4-mcp:", "agent-host:") and trailing
 * "|<client>|<agent>" metadata so live builtBy matches people and viewer emails. */
function bindingActorEmail(ref) {
  if (!ref) return null;
  const cleaned = String(ref).replace(/^(?:black4-mcp|agent-host|platform-control|workos|user):/i, "").split("|")[0].trim();
  return cleaned || null;
}

const bindingFirstName = (person) => {
  const name = person?.name?.trim();
  if (name) return name.split(/\s+/)[0];
  const email = bindingActorEmail(person?.email) ?? "";
  return email ? email.split("@")[0] : "them";
};

/** The person behind an email or actor ref, from the people the screen knows; the bare email otherwise. */
function bindingPerson(email, people = []) {
  const clean = bindingActorEmail(email);
  if (!clean) return null;
  const key = clean.toLowerCase();
  return people.find((p) => String(p.email ?? "").toLowerCase() === key) ?? { email: clean, name: null };
}

/** One person as the viewer reads them: "you" / "your" when it is the viewer, else their first name. */
function bindingWho(email, { people = [], viewerEmail = null, displayName = null } = {}) {
  const clean = bindingActorEmail(email);
  const person = bindingPerson(clean, people);
  const resolved = displayName && !person?.name ? { ...(person ?? { email: clean }), name: displayName } : person;
  const you = !!clean && !!viewerEmail && clean.toLowerCase() === String(viewerEmail).toLowerCase();
  const first = bindingFirstName(resolved);
  return { you, person: resolved, first, name: you ? "you" : first, Name: you ? "You" : first, poss: you ? "your" : `${first}'s`, Poss: you ? "Your" : `${first}'s`,
    works: you ? "you work" : `${first} works`, can: you ? "you can" : `${first} can` };
}

/** Who the agent works for, in words: { kind, chip, sentence }. */
function bindingWorksFor(binding, { people = [], businesses = [], viewerEmail = null } = {}) {
  const businessName = (id) => businesses.find((b) => b.id === id)?.name ?? null;
  const places = (binding.businessIds ?? []).map(businessName).filter(Boolean);
  const at = places.length === 1 ? ` at ${places[0]}` : places.length > 1 ? ` at ${places.length} businesses` : "";
  if (binding.worksFor === "staff") return { kind: "staff", chip: "Black 4 staff", sentence: "Works for Black 4 staff", places };
  if (binding.worksFor === "person") {
    const who = bindingWho(binding.principal?.email, { people, viewerEmail });
    return { kind: "person", chip: who.Name, sentence: `Works for ${who.name}${at}`, person: who.person, you: who.you, places };
  }
  return { kind: "team", chip: "The team", sentence: `Works for the team${at}`, places };
}

const BINDING_TOOL_NAMES = Object.freeze({
  shopify: "Shopify", ga: "Google Analytics", gmail: "Gmail", calendar: "Google Calendar", klaviyo: "Klaviyo", quickbooks: "QuickBooks", "google-marketing": "Google Marketing", linear: "Linear", hubspot: "HubSpot",
});

/** One tool as a word: "Shopify (read)". */
function bindingToolLabel(id, { readOnly = false, names = BINDING_TOOL_NAMES } = {}) {
  const name = names[id] ?? id;
  return readOnly ? `${name} (read)` : name;
}

/** What the agent can use, as one line and as chips: team = its seat's tools; person = that
 * person's own tools, narrowed by the cap; staff = answers Black 4 staff only. */
function bindingCanUse(binding, { people = [], names = BINDING_TOOL_NAMES, seatTools = null, viewerEmail = null } = {}) {
  if (binding.worksFor === "staff") return { line: "Answers Black 4 staff only.", chips: [] };
  if (binding.worksFor === "team") {
    const chips = (seatTools ?? []).map((id) => bindingToolLabel(id, { names }));
    return { line: chips.length ? `Uses the team's tools: ${chips.join(", ")}` : "Uses the team's tools", chips };
  }
  const who = bindingWho(binding.principal?.email, { people, viewerEmail });
  const tools = binding.tools;
  if (!tools || tools.all) return { line: `Everything ${who.can} use`, chips: [], readOnly: false };
  const readOnly = Array.isArray(tools.readOnly) ? tools.readOnly : [];
  const chips = (tools.allowed ?? []).map((id) => bindingToolLabel(id, { readOnly: readOnly.includes(id), names }));
  return { line: chips.length ? `Within ${who.poss} access: ${chips.join(", ")}` : `Within ${who.poss} access`, chips,
    readOnly: chips.length > 0 && (tools.allowed ?? []).every((id) => readOnly.includes(id)) };
}

/** The agent's status, in Buzz's words. `tone` is a kit StatusBadge tone; a wait is never a warning colour.
 *  working — in effect. waiting — delegated, the person hasn't accepted. later — recorded but not in effect yet
 *  (Platform Control keeps a person's or staff agent inert until the new permissions are enabled): `detail` is the
 *  one line under the badge, `more` says what is true until then and after. revoked — refused from its next request. */
function bindingStatus(binding, { people = [], businesses = [], viewerEmail = null } = {}) {
  const none = { detail: null, more: null, rowNote: null };
  if (binding.revokedAt) return { ...none, id: "revoked", label: "Revoked", tone: "stopped", detail: "Refused from its next request." };
  if (binding.worksFor === "person" && binding.delegated && !binding.acceptedAt) {
    const who = bindingWho(binding.principal?.email, { people, viewerEmail });
    return { ...none, id: "waiting", label: `Waiting for ${who.name} to accept`, tone: "unknown" };
  }
  if (binding.inEffect === false) {
    const builder = bindingWho(binding.builtBy, { people, viewerEmail, displayName: binding.builtByName ?? null });
    const person = binding.worksFor === "person" ? bindingWho(binding.principal?.email, { people, viewerEmail }) : builder;
    const places = (binding.businessIds ?? []).map((id) => businesses.find((b) => b.id === id)?.name).filter(Boolean);
    const only = places.length === 1 ? `only ${places[0]}` : places.length > 1 ? `only ${places.join(" and ")}` : "only where it was set up";
    const until = binding.worksFor === "staff" ? `Until then: acts as ${builder.name}.` : `Until then: acts as ${builder.name} everywhere ${builder.works}. After: ${only}, only what ${person.name} chose.`;
    return { id: "later", label: "Starts after the pilot", tone: "unknown",
      detail: "Recorded, starts when the new permissions are enabled.", more: until,
      rowNote: binding.worksFor === "staff" ? `until the pilot ends, it acts as ${builder.name}` : `until the pilot ends, it acts as ${builder.name} everywhere ${builder.works}` };
  }
  return { ...none, id: "working", label: "Working", tone: "ok", detail: "In effect." };
}

/** The person's own accounts (Gmail, Calendar): a separate step from accepting the agent, approved in My profile → AI apps.
 *  Platform Control sends `personalAccess: null` to anyone other than the person (and before acceptance), so null
 *  never means "not approved": for the person themselves it is omitted; for Admins/staff it says only the person sees it. */
function bindingPersonalAccess(binding, { people = [], you = false } = {}) {
  if (binding.worksFor !== "person") return null;
  const first = bindingFirstName(bindingPerson(binding.principal?.email, people));
  const own = you ? "Your" : `${first}'s`;
  if (binding.personalAccess == null) {
    if (you) return null;
    return { id: "private", status: "private", line: `${own} own accounts: only ${first} sees or approves these`,
      manage: `${first} manages them in their profile.`, you: false };
  }
  const status = binding.personalAccess === "allowed" ? "approved"
    : binding.personalAccess === "pending" ? `waiting for ${you ? "you" : first} to approve`
    : binding.personalAccess === "revoked" ? "closed" : null;
  if (!status) return null;
  return { id: binding.personalAccess, status, line: `${own} own accounts: ${status}`,
    manage: you ? "Manage in your profile" : `${first} manages them in their profile.`, you };
}

/** Everything one row or card shows about an agent, from its binding. */
function bindingView(binding, context = {}) {
  const names = {
    ...BINDING_TOOL_NAMES,
    ...(context.names ?? {}),
    ...(binding.toolLabels && typeof binding.toolLabels === "object" ? binding.toolLabels : {}),
  };
  const worksFor = bindingWorksFor(binding, context);
  const status = bindingStatus(binding, context);
  const canUse = bindingCanUse(binding, { ...context, names, seatTools: context.seatToolsOf?.(binding) ?? context.seatTools ?? null });
  const builtByPerson = bindingPerson(binding.builtBy, context.people);
  const builtByDisplay = binding.builtByName || builtByPerson?.name || builtByPerson?.email || null;
  const builtByFirst = binding.builtByName ? bindingFirstName({ name: binding.builtByName }) : builtByPerson ? bindingFirstName(builtByPerson) : null;
  return {
    agentKey: binding.agentKey,
    label: binding.label,
    worksFor,
    status,
    canUse,
    builtBy: builtByDisplay ? `Built by ${builtByDisplay}` : null,
    by: builtByFirst ? `by ${builtByFirst}` : null,
    personal: bindingPersonalAccess(binding, { people: context.people, you: context.viewerEmail && binding.principal?.email && context.viewerEmail.toLowerCase() === binding.principal.email.toLowerCase() }),
    delegated: !!binding.delegated,
    revoked: !!binding.revokedAt,
    accepted: !!binding.acceptedAt,
    inEffect: binding.inEffect !== false && !binding.revokedAt,
  };
}

/** Which "works for" choices this viewer may make, the team first: an agent that belongs to the business is the
 * normal case. A person's own assistant is the special case. A customer Admin never sees the staff choice. */
function bindingWorksForChoices({ staff = false, admin = false, businessName = "your business" } = {}) {
  if (!staff && !admin) return [{ id: "person", title: "Your own assistant", description: "Works for you, within your access. Nobody needs to accept it, and it ends when you leave the company." }];
  const choices = [
    { id: "team", title: `The team at ${businessName}`, description: `Belongs to ${businessName} and stays when people leave. Everyone there can ask it, and it uses the team's tools.` },
    { id: "person", title: "A person's own assistant", description: "For an assistant that really is theirs. They accept it, you choose what it can use within their access, and it ends when they leave the company." },
  ];
  if (staff) choices.push({ id: "staff", title: "Me — Black 4 staff only", description: "Answers Black 4 staff only. Never a customer." });
  return choices;
}

/** For a team agent: what it uses when someone on the team asks it for something. Phase 1 stores the
 * team-tools mode only (per-asker narrowing returns in Phase 2 once the server persists answers_as
 * and trusted asker delivery lands). A person's own assistant always intersects with the asker. */
function bindingAskedByChoices(businessName = "the business") {
  return [
    { id: "team", title: `Use ${businessName}'s tools for anyone on the team`, description: "Anyone who can talk to it can see what those tools can see; changes that matter still need approval in Reviews." },
  ];
}
const bindingAskedByLine = (draft, businessName = "the business") => draft.worksFor === "team"
  ? `When someone on the team asks, it uses ${businessName}'s tools: anyone who can talk to it can see what those tools can see. Changes that matter still need approval in Reviews.`
  : draft.worksFor === "person" ? (() => { const who = bindingWho(draft.personEmail, { people: draft.people ?? [], viewerEmail: draft.viewerEmail ?? null });
    return `When anyone other than ${who.name} asks, it only uses what both of ${who.you ? "you" : "them"} can use.`; })() : null;

/** Who in a shared channel may ask a team agent to use the team's tools: the agent's Audience in Buzz (not a field
 * of set_agent_binding). The business's own people is the default; Everyone is only for an agent holding no business data. */
function bindingAudienceOptions(business) {
  return [
    { id: business?.id ? `business:${business.id}` : "business", label: `People at ${business?.name ?? "the business"}` },
    { id: "anyone", label: "Everyone in the channel", detail: "Only for an agent that holds no business data" },
    { id: "staff", label: "Black 4 staff" },
  ];
}
const bindingAudienceLine = (draft, business) => draft.worksFor !== "team" ? null
  : draft.audience === "anyone" ? "Everyone in the channel can ask it, including guests."
  : draft.audience === "staff" ? "Only Black 4 staff can ask it."
  : `People at ${business?.name ?? "the business"} can ask it in the channel; nobody else.`;

/** How a business runs agents: everyone on their own model subscription, Black 4 running them on a monthly
 * invoice, or a mix the builder asks about. Not part of who the agent works for: it is the agent's "Pays with" in
 * Buzz, so set_agent_binding never carries it. Accepting an agent never moves anyone's model sign-in. */
const BINDING_POLICIES = Object.freeze({
  byo: { id: "byo", label: "Everyone brings their own Claude" },
  black4: { id: "black4", label: "Black 4 runs agents and invoices monthly" },
  mix: { id: "mix", label: "A mix" },
});

/** Whose subscription the agent runs on, as one line, and the choice to make under a mix.
 * `draft.runsOn` ("own" | "black4") is that choice. */
function bindingRunsOn(draft, policy = "black4", { people = [], businesses = [], viewerEmail = null } = {}) {
  const business = businesses.find((b) => b.id === draft.businessId)?.name ?? "the business";
  const ownLabel = draft.worksFor === "person" ? `${bindingWho(draft.personEmail, { people, viewerEmail }).poss} own Claude subscription`
    : draft.worksFor === "staff" ? "your own Claude subscription" : `${business}'s Claude subscription`;
  const own = { id: "own", title: ownLabel[0].toUpperCase() + ownLabel.slice(1), line: `Runs on ${ownLabel}` };
  const black4 = { id: "black4", title: `Black 4, on ${business}'s monthly invoice`, line: `Runs on Black 4, on ${business}'s monthly invoice` };
  if (policy === "byo") return { choice: null, chosen: own, line: own.line };
  if (policy === "mix") {
    const chosen = draft.runsOn === "own" ? own : draft.runsOn === "black4" ? black4 : null;
    return { choice: [own, black4], chosen, line: chosen?.line ?? "Choose whose subscription it runs on" };
  }
  return { choice: null, chosen: black4, line: black4.line };
}

/** The draft the builder keeps, as set_agent_binding takes it. Throws a plain sentence when a step was skipped. */
function bindingDraftToOperation(draft) {
  const label = String(draft.label ?? "").trim();
  if (!label) throw new Error("Give the agent a name.");
  if (!draft.agentKey) throw new Error("The agent needs its key first.");
  if (draft.worksFor === "staff") return { agentKey: draft.agentKey, worksFor: "staff", label };
  if (!draft.businessId) throw new Error("Choose a business.");
  if (draft.worksFor === "team") return { agentKey: draft.agentKey, worksFor: "team", businessId: draft.businessId, label };
  if (draft.worksFor === "person") {
    if (!draft.personEmail) throw new Error("Choose who it works for.");
    if (draft.allTools === true) {
      return { agentKey: draft.agentKey, worksFor: "person", businessId: draft.businessId, personEmail: draft.personEmail, label, tools: { all: true } };
    }
    const allowed = [...new Set(draft.tools ?? [])];
    if (!allowed.length) throw new Error("Choose at least one thing it can use.");
    const readOnlyIds = Array.isArray(draft.readOnlyIds)
      ? draft.readOnlyIds.filter((id) => allowed.includes(id))
      : draft.readOnly ? allowed : [];
    return { agentKey: draft.agentKey, worksFor: "person", businessId: draft.businessId, personEmail: draft.personEmail, label,
      tools: { all: false, allowed, ...(readOnlyIds.length ? { readOnly: readOnlyIds } : {}) } };
  }
  throw new Error("Choose who it works for.");
}

/** What happens next, in plain words, for the confirmation step. */
function bindingNextSteps(draft, { people = [], businesses = [], viewerEmail = null } = {}) {
  const business = businesses.find((b) => b.id === draft.businessId)?.name ?? "the business";
  if (draft.worksFor === "staff") return [
    `${draft.label || "It"} answers Black 4 staff only and never a customer.`,
    "It starts after the pilot. Until then it acts as you.",
  ];
  if (draft.worksFor === "team") return [
    `${draft.label || "It"} joins the team at ${business} and uses the team's tools.`,
    "Everyone there can ask it. It starts working right away.",
  ];
  const who = bindingWho(draft.personEmail, { people, viewerEmail });
  const first = who.first;
  const toolNames = { ...BINDING_TOOL_NAMES, ...(draft.toolNames ?? {}) };
  const tools = draft.allTools === true ? [] : (draft.tools ?? []).map((id) => bindingToolLabel(id, { readOnly: !!draft.readOnly, names: toolNames }));
  if (who.you) return [
    "It's yours: nobody needs to accept it.",
    draft.allTools === true ? "It can use everything you can use, starting when the new permissions are enabled."
      : tools.length ? `It can use ${tools.join(" and ")} within your access, starting when the new permissions are enabled.` : "It works within your access, starting when the new permissions are enabled.",
    "Your own email and calendar stay closed until you approve them in your profile.",
  ];
  return [
    `${first} gets a request to accept.`,
    draft.allTools === true ? `Once ${first} accepts, it can use everything ${first} can use.`
      : tools.length ? `Once ${first} accepts, it can use ${tools.join(" and ")} within ${first}'s access.` : `Once ${first} accepts, it works within ${first}'s access.`,
    `${first}'s own email and calendar stay closed until ${first} approves them in their profile.`,
  ];
}

/** Human label for a connector slug from discover_business_tools (e.g. "google-marketing" -> "Google Marketing"). */
function bindingConnectorLabel(slug) {
  if (!slug) return null;
  const key = String(slug).trim().toLowerCase();
  if (!key) return null;
  if (BINDING_TOOL_NAMES[key]) return BINDING_TOOL_NAMES[key];
  return key.split(/[-_\s]+/).filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join(" ");
}

const BINDING_ROLE_LABELS = Object.freeze({
  "business-admin": "Admin",
  "business-reviewer": "Reviewer",
  "business-teammate": "Teammate",
  "business-viewer": "Viewer",
});

/** Derives the viewer role and build-agent permission from `whoami` (`account`) for one business.
 * When `businessId` is given and absent from `account.businesses`, never falls back to Admin in another business. */
function bindingViewerOf(account, businessId = null) {
  if (!account?.kind) return null;
  const staff = account.kind === "staff";
  const rows = Array.isArray(account.businesses) ? account.businesses : [];
  const isAdminRow = (row) => Boolean(row && (row.admin === true || (Array.isArray(row.permissions) && row.permissions.includes("users:manage"))));
  const canBuildRow = (row) => Boolean(row && (isAdminRow(row) || row.buildAgents === true));
  if (staff) return { email: account.email ?? null, name: account.name ?? null, staff: true, admin: true, canBuild: true };
  if (businessId) {
    const active = rows.find((b) => b.businessId === businessId) ?? null;
    return { email: account.email ?? null, name: account.name ?? null, staff: false, admin: isAdminRow(active), canBuild: canBuildRow(active) };
  }
  return { email: account.email ?? null, name: account.name ?? null, staff: false, admin: rows.some(isAdminRow), canBuild: rows.some(canBuildRow) };
}

/** Delegated assistants waiting on this viewer to accept. */
function pendingBindingsFor(bindings = [], viewerEmail = null) {
  if (!viewerEmail || !Array.isArray(bindings)) return [];
  const me = String(viewerEmail).toLowerCase();
  return bindings.filter((b) => b && b.worksFor === "person" && b.delegated && !b.acceptedAt && !b.revokedAt
    && String(b.principal?.email ?? "").toLowerCase() === me);
}

/** Reads live bindings plus best-effort people & tool labels from Platform Control.
 * Returns `{ supported: false, ... }` quietly against a server that has not shipped #1924 yet. */
async function loadLiveBindings(call, { viewer, businessId = null } = {}) {
  const empty = { supported: false, bindings: [], people: [], tools: [], seatTools: [], names: {} };
  if (typeof call !== "function" || !viewer) return empty;
  const client = bindingsClient(call);
  let bindings = [];
  try {
    if (viewer.staff) {
      bindings = await client.listAll(businessId ? { businessId } : {});
    } else {
      const queries = [client.list({})];
      if (businessId) queries.push(client.list({ businessId }).catch(() => []));
      const lists = await Promise.all(queries);
      const seen = new Map();
      for (const rows of lists) {
        for (const row of rows) {
          if (row?.agentKey) seen.set(String(row.agentKey).toLowerCase(), row);
        }
      }
      bindings = [...seen.values()];
    }
  } catch (failure) {
    if (bindingUnavailable(failure)) return empty;
    throw failure;
  }

  const names = {};
  for (const b of bindings) {
    if (b?.toolLabels && typeof b.toolLabels === "object") Object.assign(names, b.toolLabels);
  }
  const peopleByEmail = new Map();
  if (viewer.email) {
    peopleByEmail.set(viewer.email.toLowerCase(), { email: viewer.email, name: viewer.name ?? null, staff: !!viewer.staff });
  }
  const toolsById = new Map();
  const seatTools = [];

  if (businessId) {
    const reads = [];
    if (viewer.staff || viewer.admin) {
      // list_customer_access contract: { memberships[], toolAccess: { tools: [{ connectionId, label, provider }] }, staff[] }.
      reads.push(call("list_customer_access", { businessId }).then((data) => {
        const memberships = Array.isArray(data?.memberships) ? data.memberships : [];
        for (const member of memberships) {
          if (!member?.email || member.agent || member.status === "inactive" || member.status === "removal_pending") continue;
          const key = String(member.email).toLowerCase();
          peopleByEmail.set(key, {
            email: member.email,
            name: member.name || null,
            role: BINDING_ROLE_LABELS[member.roleSlug] ?? member.roleSlug ?? undefined,
            staff: false,
            buildAgents: member.buildAgents === true,
          });
        }
        const staffRows = Array.isArray(data?.staff) ? data.staff : [];
        for (const member of staffRows) {
          if (!member?.email) continue;
          const key = String(member.email).toLowerCase();
          if (!peopleByEmail.has(key)) peopleByEmail.set(key, { email: member.email, name: member.name || null, staff: true });
        }
        const accessTools = Array.isArray(data?.toolAccess?.tools) ? data.toolAccess.tools : [];
        for (const conn of accessTools) {
          const id = conn?.connectionId;
          if (!id) continue;
          const label = conn.label || bindingConnectorLabel(conn.provider) || id;
          names[id] = label;
          toolsById.set(id, { id, name: label, description: bindingConnectorLabel(conn.provider) ?? undefined });
          if (!seatTools.includes(id)) seatTools.push(id);
        }
      }, () => {}));
    }
    // discover_business_tools contract: { tools: [{ connectionId, connector, catalogId, ... }] }.
    reads.push(call("discover_business_tools", { businessId }).then((data) => {
      const discovered = Array.isArray(data?.tools) ? data.tools : [];
      for (const conn of discovered) {
        const id = conn?.connectionId;
        if (!id) continue;
        const fallbackLabel = bindingConnectorLabel(conn.connector) ?? bindingConnectorLabel(conn.catalogId) ?? id;
        if (!names[id]) names[id] = fallbackLabel;
        if (!toolsById.has(id)) toolsById.set(id, { id, name: names[id], description: conn.brand ?? undefined });
        if (!seatTools.includes(id)) seatTools.push(id);
      }
    }, () => {}));
    await Promise.all(reads);
  }

  return {
    supported: true,
    bindings,
    people: [...peopleByEmail.values()],
    tools: [...toolsById.values()],
    seatTools,
    names,
  };
}

/** True when `next` should replace `prev` in a card's local state: different key, strictly higher revision,
 * or on an equal revision anything that does not roll back acceptedAt/revokedAt (so personalAccess and lastUsedAt
 * updates from /profile or refreshes still flow through). */
function bindingShouldUpdate(prev, next) {
  if (!next) return false;
  if (!prev || prev.agentKey !== next.agentKey) return true;
  const prevRev = Number(prev.revision ?? 0);
  const nextRev = Number(next.revision ?? 0);
  if (nextRev !== prevRev) return nextRev > prevRev;
  if (prev.acceptedAt && !next.acceptedAt) return false;
  if (prev.revokedAt && !next.revokedAt) return false;
  return true;
}

export { BINDING_OPERATIONS, BINDING_TOOL_NAMES, BINDING_CHANGED_MESSAGE, bindingsClient, bindingChanged, bindingUnavailable, bindingActorEmail, bindingPerson, bindingFirstName, bindingWho, bindingWorksFor, bindingAudienceOptions, bindingAudienceLine, bindingToolLabel, bindingCanUse, bindingStatus, bindingPersonalAccess, bindingView, bindingWorksForChoices, bindingAskedByChoices, bindingAskedByLine, BINDING_POLICIES, bindingRunsOn, bindingDraftToOperation, bindingNextSteps, bindingViewerOf, pendingBindingsFor, loadLiveBindings, bindingShouldUpdate };
