// Who an agent works for: the words the screens show, the operations they make, and what each viewer may choose.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BINDING_OPERATIONS, bindingsClient, bindingStatus, bindingWorksFor, bindingCanUse, bindingPersonalAccess, bindingView, bindingWorksForChoices,
  bindingAskedByChoices, bindingRunsOn, bindingDraftToOperation, bindingNextSteps, agentBuilderScreens, buzzUi,
} from "../plugins/black4/plugin.js";
import { larkfieldFixture, fixtureBindingsCall } from "../src/fleet/bindings-fixtures.js";

const fixture = () => larkfieldFixture();
const by = (f, label) => f.bindings.find((b) => b.label === label);
const context = (f, viewer = f.viewers.admin) => ({ people: f.people, businesses: f.businesses, seatTools: f.seatTools, viewerEmail: viewer.email });

function stubReact() {
  return {
    Fragment: "fragment",
    createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.flat() } }),
    useState: (init) => [typeof init === "function" ? init() : init, () => {}],
    useMemo: (fn) => fn(), useRef: (current) => ({ current }), useId: () => "id", useEffect: () => {}, useLayoutEffect: () => {}, useCallback: (fn) => fn,
  };
}
function walkText(node, out = []) {
  if (node == null || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) walkText(c, out); return out; }
  if (typeof node === "object") {
    if (typeof node.type === "function") return walkText(node.type(node.props ?? {}), out);
    for (const key of ["children", "title", "description", "label", "lead", "summary", "detail", "subtitle"]) if (key in (node.props ?? {})) walkText(node.props[key], out);
    for (const opt of node.props?.options ?? []) { walkText(opt.title, out); walkText(opt.description, out); }
  }
  return out;
}
const JARGON = /\b(binding|principal|owner key|seat|inEffect|workos|agentKey|delegated)\b/i;

test("each Larkfield agent reads as the spec says: Working, waiting, after the pilot, revoked", () => {
  const f = fixture();
  const c = context(f);
  assert.equal(bindingStatus(by(f, "Front Desk"), c).label, "Working");
  assert.equal(bindingStatus(by(f, "Dana's assistant"), c).label, "Waiting for Dana to accept");
  const helper = bindingStatus(by(f, "Maya's helper"), c);
  assert.equal(helper.label, "Starts after the pilot");
  assert.equal(helper.detail, "After the pilot: only Larkfield, only what Maya chose. Until then: acts as Maya everywhere Maya works.");
  assert.equal(helper.rowNote, "until the pilot ends, it acts as Maya everywhere Maya works");
  assert.ok(f.people.find((p) => p.name === "Maya Okafor").businessIds.length > 1, "Maya works somewhere besides Larkfield, so 'everywhere Maya works' is true");
  // No copy guesses a pronoun from a name.
  for (const screenText of [helper.detail, ...Object.values(bindingPersonalAccess(by(f, "Dana's assistant"), c))]) assert.doesNotMatch(String(screenText), /\b(her|his|she|he)\b/i);
  assert.equal(bindingStatus(by(f, "Coder"), c).label, "Working");
  assert.equal(bindingStatus(by(f, "Old intake bot"), c).label, "Revoked");
  // A wait is never a warning colour; red is only for broken.
  for (const b of f.bindings) assert.ok(!["down", "warning"].includes(bindingStatus(b, c).tone), `${b.label} is not broken`);
});

test("works for and can use, in Buzz's words", () => {
  const f = fixture();
  const c = context(f);
  assert.equal(bindingWorksFor(by(f, "Front Desk"), c).sentence, "Works for the team at Larkfield");
  assert.equal(bindingWorksFor(by(f, "Front Desk"), c).chip, "The team");
  assert.equal(bindingWorksFor(by(f, "Dana's assistant"), c).sentence, "Works for Dana at Larkfield");
  assert.equal(bindingWorksFor(by(f, "Coder"), c).chip, "Black 4 staff");
  assert.equal(bindingCanUse(by(f, "Dana's assistant"), c).line, "Within Dana's access: Shopify (read), Google Analytics (read)");
  assert.equal(bindingCanUse(by(f, "Coder"), c).line, "Answers Black 4 staff only.");
  assert.match(bindingCanUse(by(f, "Front Desk"), c).line, /^Uses the team's tools/);
  assert.equal(bindingCanUse(by(f, "Maya's helper"), c).line, "Everything Maya can use");
});

test("accepting is not approving personal accounts: the two stay separate steps", () => {
  const f = fixture();
  const dana = by(f, "Dana's assistant");
  const before = bindingPersonalAccess(dana, { people: f.people, you: true });
  assert.equal(before.id, "none");
  assert.equal(before.line, "Your own accounts: not approved");
  assert.equal(before.manage, "Manage in your profile");
  assert.equal(bindingPersonalAccess(dana, { people: f.people, you: false }).line, "Dana's own accounts: not approved");
  const calls = [];
  const client = bindingsClient(async (name, args) => { calls.push([name, args]); return fixtureBindingsCall(f)(name, args); });
  return client.accept(dana).then(() => {
    assert.equal(calls[0][0], BINDING_OPERATIONS.set);
    assert.equal(calls[0][1].accept, true);
    assert.equal(calls[0][1].personEmail, "dana@larkfield.example");
    assert.equal(dana.personalAccess, null, "Accept never touches personal accounts");
    assert.equal(bindingStatus(dana, context(f)).label, "Working");
  });
});

test("a customer Admin never sees the staff choice; the team comes first and is the default", () => {
  const admin = bindingWorksForChoices({ staff: false, businessName: "Larkfield" });
  assert.deepEqual(admin.map((c) => c.id), ["team", "person"]);
  assert.equal(admin[0].title, "The team at Larkfield");
  assert.match(admin[0].description, /stays when people leave/);
  assert.match(admin[1].description, /ends when they leave/);
  assert.deepEqual(bindingWorksForChoices({ staff: true }).map((c) => c.id), ["team", "person", "staff"]);
  const asked = bindingAskedByChoices("Larkfield");
  assert.equal(asked[0].id, "team");
  assert.match(asked[0].description, /can see what those tools can see/);
});

test("the draft becomes set_agent_binding's shape, and a person's assistant needs a cap", () => {
  const f = fixture();
  const key = f.newAgent.key;
  assert.deepEqual(bindingDraftToOperation({ agentKey: key, label: "Stockroom", worksFor: "team", businessId: "biz_larkfield" }),
    { agentKey: key, worksFor: "team", businessId: "biz_larkfield", label: "Stockroom" });
  assert.deepEqual(bindingDraftToOperation({ agentKey: key, label: "Stockroom", worksFor: "person", businessId: "biz_larkfield", personEmail: "dana@larkfield.example", tools: ["shopify", "ga"], readOnly: true }),
    { agentKey: key, worksFor: "person", businessId: "biz_larkfield", personEmail: "dana@larkfield.example", label: "Stockroom", tools: { all: false, allowed: ["shopify", "ga"], readOnly: true } });
  assert.deepEqual(bindingDraftToOperation({ agentKey: key, label: "Coder 2", worksFor: "staff" }), { agentKey: key, worksFor: "staff", label: "Coder 2" });
  assert.throws(() => bindingDraftToOperation({ agentKey: key, label: "X", worksFor: "person", businessId: "biz_larkfield", personEmail: "dana@larkfield.example", tools: [] }), /at least one thing/);
  assert.throws(() => bindingDraftToOperation({ agentKey: key, label: "", worksFor: "team", businessId: "biz_larkfield" }), /name/);
});

test("what happens next names the person and keeps personal accounts apart; the subscription line follows the company's policy", () => {
  const f = fixture();
  const draft = { worksFor: "person", personEmail: "dana@larkfield.example", businessId: "biz_larkfield", label: "Stockroom", tools: ["shopify", "ga"], readOnly: true };
  const lines = bindingNextSteps(draft, context(f));
  assert.equal(lines[0], "Dana gets a request to accept.");
  assert.equal(lines[2], "Dana's own email and calendar stay closed until Dana approves them in their profile.");
  assert.equal(bindingRunsOn(draft, "byo", context(f)).line, "Runs on Dana's own Claude subscription");
  assert.equal(bindingRunsOn({ ...draft, worksFor: "team" }, "byo", context(f)).line, "Runs on Larkfield's Claude subscription");
  assert.equal(bindingRunsOn(draft, "black4", context(f)).line, "Runs on Black 4, on Larkfield's monthly invoice");
  const mix = bindingRunsOn(draft, "mix", context(f));
  assert.equal(mix.choice.length, 2);
  assert.equal(mix.chosen, null);
  assert.equal(bindingRunsOn({ ...draft, runsOn: "own" }, "mix", context(f)).line, "Runs on Dana's own Claude subscription");
});

test("the screens draw with the kit only and never say binding, principal, seat or inEffect", () => {
  const f = fixture();
  const React = stubReact();
  const source = { client: bindingsClient(fixtureBindingsCall(f)), viewer: f.viewers.admin, people: f.people, businesses: f.businesses, tools: f.tools, seatTools: f.seatTools, policy: "mix",
    agentOf: (key) => ({ key, name: f.agents[key]?.name ?? "Agent" }) };
  const { AgentBuilder, AgentRequestCard, AgentWorksForCard, AgentsWorksForList } = agentBuilderScreens(React, source);
  const h = React.createElement;
  const agent = { key: f.newAgent.key, name: "Stockroom" };
  const person = { worksFor: "person", personEmail: "dana@larkfield.example", tools: ["shopify", "ga"], readOnly: true };
  const screens = [
    h(AgentBuilder, { agent, initial: { step: 1 } }),
    h(AgentBuilder, { agent, initial: { step: 2, draft: { worksFor: "team" } } }),
    h(AgentBuilder, { agent, initial: { step: 2, draft: person } }),
    h(AgentBuilder, { agent, initial: { step: 3, draft: person } }),
    h(AgentRequestCard, { binding: by(f, "Dana's assistant") }),
    h(AgentRequestCard, { binding: by(f, "Dana's assistant"), state: "accepted" }),
    ...f.bindings.map((binding) => h(AgentWorksForCard, { binding })),
    h(AgentsWorksForList, { bindings: f.bindings }),
  ];
  for (const screen of screens) {
    const text = walkText(screen).join(" ");
    assert.ok(text.length > 20);
    assert.doesNotMatch(text, JARGON, text.slice(0, 200));
  }
  const stepOne = walkText(screens[0]).join(" ");
  assert.ok(!stepOne.includes("Black 4 staff only"), "a customer Admin never sees the staff choice");
  const staffScreens = agentBuilderScreens(React, { ...source, viewer: f.viewers.staff });
  assert.ok(walkText(h(staffScreens.AgentBuilder, { agent, initial: { step: 1 } })).join(" ").includes("Black 4 staff only"));
  const list = walkText(screens.at(-1)).join(" ");
  for (const expected of ["Working", "Waiting for Dana to accept", "Starts after the pilot", "Works for Maya at Larkfield · until the pilot ends, it acts as Maya everywhere Maya works", "Revoked", "Answers Black 4 staff only · by Alex", "Shopify (read), Google Analytics (read) · by Maya"]) assert.ok(list.includes(expected), expected);
  const request = walkText(screens[4]).join(" ");
  assert.ok(request.includes("set up an assistant for you") && request.includes("Accept") && request.includes("Not now"));
  assert.match(request, /Your own accounts \(Gmail, Google Calendar\) stay closed/);
  const confirm = walkText(screens[3]).join(" ");
  assert.ok(confirm.includes("Dana gets a request to accept.") && confirm.includes("Accepting an agent never moves anyone's model sign-in."));
  assert.ok(confirm.includes("When anyone other than Dana asks, it only uses what both of them can use."));
});

test("the fixtures stay out of the shipped plugins", () => {
  for (const file of ["plugins/black4/plugin.js", "plugins/staff/plugin.js"]) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.ok(!text.includes("Larkfield"), `${file} carries no fixture`);
    assert.ok(!text.includes("fixtureBindingsCall"), `${file} carries no fixture client`);
  }
  assert.ok(typeof buzzUi === "function");
});
