// ---- Who an agent works for: fixtures ------------------------------------------
// One fictional business, Larkfield, with the people and agents the walkthrough
// shows. Not stamped into any plugin: tests and the design harness import it.
// fixtureBindingsCall() answers the four Platform Control operations from
// memory, so bindingsClient(fixtureBindingsCall(fixture)) is the real client
// over fake data: the product swaps this one function for the Black 4 MCP.

const KEY = (n) => n.toString(16).padStart(64, "0");
const AT = Date.parse("2026-12-09T09:00:00Z");
const ago = (minutes) => new Date(AT - minutes * 60000).toISOString();

function larkfieldFixture({ policy = "black4" } = {}) {
  const business = { id: "biz_larkfield", name: "Larkfield" };
  // Maya also runs a second company, so "acts as Maya everywhere Maya works" means more than Larkfield.
  const second = { id: "biz_oakline", name: "Oakline Timber" };
  const people = [
    { email: "maya@larkfield.example", name: "Maya Okafor", role: "Admin", businessIds: [business.id, second.id] },
    { email: "dana@larkfield.example", name: "Dana Reyes", role: "Reviewer", businessIds: [business.id] },
    { email: "alex@black4.example", name: "Alex Park", role: "Black 4", businessIds: [], staff: true },
  ];
  const tools = [
    { id: "shopify", name: "Shopify", description: "Orders, products and customers" },
    { id: "ga", name: "Google Analytics", description: "Traffic and conversions" },
    { id: "klaviyo", name: "Klaviyo", description: "Email campaigns and flows" },
    { id: "google-marketing", name: "Google Marketing", description: "Ads, Search Console and Merchant Center" },
    { id: "gmail", name: "Gmail", personal: true },
    { id: "calendar", name: "Google Calendar", personal: true },
  ];
  const seatTools = ["shopify", "ga", "klaviyo", "google-marketing"];
  const agents = {
    [KEY(0x11)]: { key: KEY(0x11), name: "Front Desk", avatar: "gloopies-3" },
    [KEY(0x12)]: { key: KEY(0x12), name: "Dana's assistant", avatar: "fuzzies-1" },
    [KEY(0x13)]: { key: KEY(0x13), name: "Maya's helper", avatar: "pollies-23" },
    [KEY(0x14)]: { key: KEY(0x14), name: "Coder", avatar: "gloopies-20" },
    [KEY(0x15)]: { key: KEY(0x15), name: "Old intake bot", avatar: "pollies-25" },
    [KEY(0x16)]: { key: KEY(0x16), name: "Stockroom", avatar: "fuzzies-4", madeIn: "Larkfield Cloud" },
  };
  const base = { organizationId: "org_larkfield", businessIds: [business.id], createdAt: ago(60 * 24 * 9), updatedAt: ago(60 * 24), revokedAt: null, lastUsedAt: null, personalAccess: null };
  const bindings = [
    { ...base, agentKey: KEY(0x11), worksFor: "team", principal: null, label: "Front Desk", tools: { all: true }, builtBy: "maya@larkfield.example", delegated: false, acceptedAt: ago(60 * 24 * 9), inEffect: true, lastUsedAt: ago(4) },
    { ...base, agentKey: KEY(0x12), worksFor: "person", principal: { workosUserId: "user_dana", email: "dana@larkfield.example" }, label: "Dana's assistant",
      tools: { all: false, allowed: ["shopify", "ga"], readOnly: true }, builtBy: "maya@larkfield.example", delegated: true, acceptedAt: null, inEffect: false, createdAt: ago(35), updatedAt: ago(35) },
    { ...base, agentKey: KEY(0x13), worksFor: "person", principal: { workosUserId: "user_maya", email: "maya@larkfield.example" }, label: "Maya's helper",
      tools: null, builtBy: "maya@larkfield.example", delegated: false, acceptedAt: ago(60 * 24 * 2), inEffect: false, personalAccess: "allowed", lastUsedAt: ago(50) },
    { ...base, agentKey: KEY(0x14), worksFor: "staff", principal: { workosUserId: "user_alex", email: "alex@black4.example" }, organizationId: "org_black4", businessIds: [], label: "Coder",
      tools: null, builtBy: "alex@black4.example", delegated: false, acceptedAt: ago(60 * 24 * 30), inEffect: true, lastUsedAt: ago(12) },
    { ...base, agentKey: KEY(0x15), worksFor: "team", principal: null, label: "Old intake bot", tools: { all: true }, builtBy: "maya@larkfield.example", delegated: false,
      acceptedAt: ago(60 * 24 * 90), revokedAt: ago(60 * 24 * 6), inEffect: false, lastUsedAt: ago(60 * 24 * 6) },
  ];
  const viewers = {
    admin: { email: "maya@larkfield.example", name: "Maya Okafor", staff: false },
    dana: { email: "dana@larkfield.example", name: "Dana Reyes", staff: false },
    staff: { email: "alex@black4.example", name: "Alex Park", staff: true },
  };
  return { business, businesses: [business, second], people, tools, seatTools, agents, bindings, viewers, policy, newAgent: agents[KEY(0x16)], KEY };
}

/** `call(name, args)` over the fixture's bindings, kept in memory and changed by set/revoke/restore. */
function fixtureBindingsCall(fixture, { delayMs = 0, fail = null } = {}) {
  const wait = () => new Promise((resolve) => setTimeout(resolve, delayMs));
  const now = () => new Date().toISOString();
  return async (name, args = {}) => {
    await wait();
    if (fail === name) throw new Error("Black 4 didn't answer. Try again.");
    const rows = fixture.bindings;
    if (name === "list_agent_bindings") {
      let out = rows.filter((b) => args.includeRevoked || !b.revokedAt);
      if (args.businessId) out = out.filter((b) => b.worksFor === "staff" ? false : b.businessIds.includes(args.businessId));
      if (args.personEmail) out = out.filter((b) => b.principal?.email === args.personEmail);
      if (args.agentKey) out = out.filter((b) => b.agentKey === args.agentKey);
      return { bindings: out.map((b) => ({ ...b })) };
    }
    if (name === "set_agent_binding") {
      const existing = rows.find((b) => b.agentKey === args.agentKey);
      if (args.accept) {
        if (!existing) throw new Error("No agent waits for that acceptance.");
        Object.assign(existing, { acceptedAt: now(), inEffect: true, updatedAt: now() });
        return { binding: { ...existing }, created: false };
      }
      const binding = {
        agentKey: args.agentKey, worksFor: args.worksFor, label: args.label,
        principal: args.worksFor === "person" ? { workosUserId: `user_${args.personEmail.split("@")[0]}`, email: args.personEmail } : args.worksFor === "staff" ? { workosUserId: "user_viewer", email: fixture.viewers.staff.email } : null,
        organizationId: args.worksFor === "staff" ? "org_black4" : "org_larkfield",
        businessIds: args.businessIds ?? (args.businessId ? [args.businessId] : []),
        tools: args.worksFor === "team" ? { all: true } : args.tools ?? null,
        builtBy: fixture.viewer?.email ?? fixture.viewers.admin.email,
        delegated: args.worksFor === "person" && args.personEmail !== (fixture.viewer?.email ?? fixture.viewers.admin.email),
        acceptedAt: args.worksFor === "person" && args.personEmail !== (fixture.viewer?.email ?? fixture.viewers.admin.email) ? null : now(),
        revokedAt: null, createdAt: now(), updatedAt: now(), lastUsedAt: null,
        inEffect: args.worksFor === "team", personalAccess: null,
      };
      if (existing) Object.assign(existing, binding); else rows.push(binding);
      return { binding: { ...binding }, created: !existing };
    }
    if (name === "revoke_agent_binding" || name === "restore_agent_binding") {
      const existing = rows.find((b) => b.agentKey === args.agentKey);
      if (!existing) throw new Error("No such agent.");
      const revoking = name === "revoke_agent_binding";
      const changed = revoking ? !existing.revokedAt : !!existing.revokedAt;
      Object.assign(existing, { revokedAt: revoking ? now() : null, inEffect: revoking ? false : existing.worksFor === "team", updatedAt: now() });
      return { binding: { ...existing }, changed };
    }
    throw new Error(`Unknown operation ${name}`);
  };
}

export { larkfieldFixture, fixtureBindingsCall };
