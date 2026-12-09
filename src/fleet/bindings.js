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
    /** The person's own Accept of a delegated agent: company tools within the cap. Personal accounts are a separate step in their profile. */
    accept: (binding) => call(BINDING_OPERATIONS.set, {
      agentKey: binding.agentKey, worksFor: "person", personEmail: binding.principal?.email, label: binding.label,
      ...(binding.businessIds?.length ? { businessIds: binding.businessIds } : {}), ...(binding.tools ? { tools: binding.tools } : {}), accept: true,
    }),
    revoke: (agentKey) => call(BINDING_OPERATIONS.revoke, { agentKey }),
    /** Staff only. */
    restore: (agentKey) => call(BINDING_OPERATIONS.restore, { agentKey }),
  };
}

const bindingFirstName = (person) => {
  const name = person?.name?.trim();
  if (name) return name.split(/\s+/)[0];
  const email = person?.email ?? "";
  return email ? email.split("@")[0] : "them";
};

/** The person behind an email, from the people the screen knows; an email alone otherwise. */
function bindingPerson(email, people = []) {
  if (!email) return null;
  const key = String(email).toLowerCase();
  return people.find((p) => String(p.email ?? "").toLowerCase() === key) ?? { email, name: null };
}

/** Who the agent works for, in words: { kind, chip, sentence }. */
function bindingWorksFor(binding, { people = [], businesses = [] } = {}) {
  const businessName = (id) => businesses.find((b) => b.id === id)?.name ?? null;
  const places = (binding.businessIds ?? []).map(businessName).filter(Boolean);
  const at = places.length === 1 ? ` at ${places[0]}` : places.length > 1 ? ` at ${places.length} businesses` : "";
  if (binding.worksFor === "staff") return { kind: "staff", chip: "Black 4 staff", sentence: "Works for Black 4 staff", places };
  if (binding.worksFor === "person") {
    const person = bindingPerson(binding.principal?.email, people);
    const first = bindingFirstName(person);
    return { kind: "person", chip: first, sentence: `Works for ${first}${at}`, person, places };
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
function bindingCanUse(binding, { people = [], names = BINDING_TOOL_NAMES, seatTools = null } = {}) {
  if (binding.worksFor === "staff") return { line: "Answers Black 4 staff only.", chips: [] };
  if (binding.worksFor === "team") {
    const chips = (seatTools ?? []).map((id) => bindingToolLabel(id, { names }));
    return { line: chips.length ? `Uses the team's tools: ${chips.join(", ")}` : "Uses the team's tools", chips };
  }
  const first = bindingFirstName(bindingPerson(binding.principal?.email, people));
  const tools = binding.tools;
  if (!tools || tools.all) return { line: `Everything ${first} can use`, chips: [] };
  const chips = (tools.allowed ?? []).map((id) => bindingToolLabel(id, { readOnly: !!tools.readOnly, names }));
  return { line: chips.length ? `Within ${first}'s access: ${chips.join(", ")}` : `Within ${first}'s access`, chips };
}

/** The agent's status, in Buzz's words. `tone` is a kit StatusBadge tone; a wait is never a warning colour.
 *  working — in effect. waiting — delegated, the person hasn't accepted. later — recorded but not in effect yet:
 *  `detail` says what is true today. revoked — refused from its next request. */
function bindingStatus(binding, { people = [], businesses = [] } = {}) {
  if (binding.revokedAt) return { id: "revoked", label: "Revoked", tone: "stopped", detail: "Refused from its next request.", rowNote: null };
  if (binding.worksFor === "person" && binding.delegated && !binding.acceptedAt) {
    const first = bindingFirstName(bindingPerson(binding.principal?.email, people));
    return { id: "waiting", label: `Waiting for ${first} to accept`, tone: "unknown", detail: null, rowNote: null };
  }
  if (binding.inEffect === false) {
    // Today the agent acts as whoever built it, everywhere that person works; after the pilot it
    // works only where it was set up, with only what was chosen. `rowNote` is the short form for a list row.
    const builder = bindingFirstName(bindingPerson(binding.builtBy, people));
    const person = binding.worksFor === "person" ? bindingFirstName(bindingPerson(binding.principal?.email, people)) : builder;
    const places = (binding.businessIds ?? []).map((id) => businesses.find((b) => b.id === id)?.name).filter(Boolean);
    const only = places.length === 1 ? `only ${places[0]}` : places.length > 1 ? `only ${places.join(" and ")}` : "only where it was set up";
    return { id: "later", label: "Starts after the pilot", tone: "unknown",
      detail: `After the pilot: ${only}, only what ${person} chose. Until then: acts as ${builder} everywhere ${builder} works.`,
      rowNote: `until the pilot ends, it acts as ${builder} everywhere ${builder} works` };
  }
  return { id: "working", label: "Working", tone: "ok", detail: null, rowNote: null };
}

/** The person's own accounts (Gmail, Calendar): a separate step from accepting the agent, approved in My profile → AI apps.
 *  `line` is the short status ("Your own accounts: approved"); `manage` says where it is managed (a link when it is you). */
function bindingPersonalAccess(binding, { people = [], you = false } = {}) {
  if (binding.worksFor !== "person") return null;
  const first = bindingFirstName(bindingPerson(binding.principal?.email, people));
  const own = you ? "Your" : `${first}'s`;
  const status = binding.personalAccess === "allowed" ? "approved"
    : binding.personalAccess === "pending" ? `waiting for ${you ? "you" : first} to approve`
    : binding.personalAccess === "revoked" ? "closed" : "not approved";
  const id = binding.personalAccess === "allowed" || binding.personalAccess === "pending" || binding.personalAccess === "revoked" ? binding.personalAccess : "none";
  return { id, status, line: `${own} own accounts: ${status}`,
    manage: you ? "Manage in your profile" : `${first} manages them in their profile.`, you };
}

/** Everything one row or card shows about an agent, from its binding. */
function bindingView(binding, context = {}) {
  const worksFor = bindingWorksFor(binding, context);
  const status = bindingStatus(binding, context);
  const canUse = bindingCanUse(binding, { ...context, seatTools: context.seatToolsOf?.(binding) ?? context.seatTools ?? null });
  const builtBy = bindingPerson(binding.builtBy, context.people);
  return {
    agentKey: binding.agentKey,
    label: binding.label,
    worksFor,
    status,
    canUse,
    builtBy: builtBy ? `Built by ${builtBy.name ?? builtBy.email}` : null,
    by: builtBy ? `by ${bindingFirstName(builtBy)}` : null,
    personal: bindingPersonalAccess(binding, { people: context.people, you: context.viewerEmail && binding.principal?.email && context.viewerEmail.toLowerCase() === binding.principal.email.toLowerCase() }),
    delegated: !!binding.delegated,
    revoked: !!binding.revokedAt,
    accepted: !!binding.acceptedAt,
  };
}

/** Which "works for" choices this viewer may make, the team first: an agent that belongs to the business is the
 * normal case. A person's own assistant is the special case. A customer Admin never sees the staff choice. */
function bindingWorksForChoices({ staff = false, businessName = "your business" } = {}) {
  const choices = [
    { id: "team", title: `The team at ${businessName}`, description: `Belongs to ${businessName} and stays when people leave. Everyone there can ask it, and it uses the team's tools.` },
    { id: "person", title: "A person's own assistant", description: "For an assistant that really is theirs. They accept it, you choose what it can use within their access, and it ends when they leave the company." },
  ];
  if (staff) choices.push({ id: "staff", title: "Me — Black 4 staff only", description: "Answers Black 4 staff only. Never a customer." });
  return choices;
}

/** For a team agent: what it uses when someone on the team asks it for something. The open product question (Joey
 * decides from the screens), so both choices are said plainly. A is the default for a dedicated agent (Front Desk, a
 * store agent); a company-wide general helper may want B. Not yet a field of set_agent_binding. A person's own
 * assistant has no choice: when anyone else asks, it only uses what both of them can use. */
function bindingAskedByChoices(businessName = "the business") {
  return [
    { id: "team", title: `Use ${businessName}'s tools for anyone on the team`, description: "Anyone who can talk to it can see what those tools can see; changes that matter still need approval in Reviews." },
    { id: "asker", title: "Use only what that person can use themselves", description: "It answers each person within their own access." },
  ];
}
const bindingAskedByLine = (draft, businessName = "the business") => draft.worksFor === "team"
  ? (draft.askedBy === "asker" ? "When someone on the team asks, it uses only what that person can use themselves." : `When someone on the team asks, it uses ${businessName}'s tools: anyone who can talk to it can see what those tools can see. Changes that matter still need approval in Reviews.`)
  : draft.worksFor === "person" ? `When anyone other than ${bindingFirstName(bindingPerson(draft.personEmail, draft.people ?? []))} asks, it only uses what both of them can use.` : null;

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
function bindingRunsOn(draft, policy = "black4", { people = [], businesses = [], viewerName = "you" } = {}) {
  const business = businesses.find((b) => b.id === draft.businessId)?.name ?? "the business";
  const person = draft.worksFor === "person" ? bindingPerson(draft.personEmail, people) : null;
  const ownLabel = draft.worksFor === "person" ? `${bindingFirstName(person)}'s own Claude subscription`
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
    const allowed = [...new Set(draft.tools ?? [])];
    if (!allowed.length) throw new Error("Choose at least one thing it can use.");
    return { agentKey: draft.agentKey, worksFor: "person", businessId: draft.businessId, personEmail: draft.personEmail, label,
      tools: { all: false, allowed, readOnly: !!draft.readOnly } };
  }
  throw new Error("Choose who it works for.");
}

/** What happens next, in plain words, for the confirmation step. */
function bindingNextSteps(draft, { people = [], businesses = [], viewerName = "you" } = {}) {
  const business = businesses.find((b) => b.id === draft.businessId)?.name ?? "the business";
  if (draft.worksFor === "staff") return [
    `${draft.label || "It"} answers Black 4 staff only and never a customer.`,
    "It starts after the pilot. Until then it acts as you.",
  ];
  if (draft.worksFor === "team") return [
    `${draft.label || "It"} joins the team at ${business} and uses the team's tools.`,
    "Everyone there can ask it. It starts working right away.",
  ];
  const person = bindingPerson(draft.personEmail, people);
  const first = bindingFirstName(person);
  const tools = (draft.tools ?? []).map((id) => bindingToolLabel(id, { readOnly: !!draft.readOnly }));
  return [
    `${first} gets a request to accept.`,
    tools.length ? `Once ${first} accepts, it can use ${tools.join(" and ")} within ${first}'s access.` : `Once ${first} accepts, it works within ${first}'s access.`,
    `${first}'s own email and calendar stay closed until ${first} approves them in their profile.`,
  ];
}

export { BINDING_OPERATIONS, BINDING_TOOL_NAMES, bindingsClient, bindingPerson, bindingFirstName, bindingWorksFor, bindingToolLabel, bindingCanUse, bindingStatus, bindingPersonalAccess, bindingView, bindingWorksForChoices, bindingAskedByChoices, bindingAskedByLine, BINDING_POLICIES, bindingRunsOn, bindingDraftToOperation, bindingNextSteps };
