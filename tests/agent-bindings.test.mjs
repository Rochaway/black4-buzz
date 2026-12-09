// Who an agent works for: the words the screens show, the operations they make, and what each viewer may choose.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BINDING_OPERATIONS, BINDING_CHANGED_MESSAGE, bindingsClient, bindingStatus, bindingWorksFor, bindingCanUse, bindingPersonalAccess, bindingView, bindingWorksForChoices,
  bindingAskedByChoices, bindingAudienceOptions, bindingRunsOn, bindingDraftToOperation, bindingNextSteps, agentBuilderScreens, buzzUi,
} from "../plugins/black4/plugin.js";
import { larkfieldFixture, fixtureBindingsCall } from "../src/fleet/bindings-fixtures.js";

const fixture = (options) => larkfieldFixture(options);
const by = (f, label) => f.bindings.find((b) => b.label === label);
// Third-person wording is checked as staff sees it; Maya and Dana read their own agents as "you".
const context = (f, viewer = f.viewers.staff) => ({ people: f.people, businesses: f.businesses, seatTools: f.seatTools, viewerEmail: viewer.email });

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
  assert.equal(helper.detail, "Recorded, starts when the new permissions are enabled.");
  assert.equal(helper.more, "Until then: acts as Maya everywhere Maya works. After: only Larkfield, only what Maya chose.");
  assert.equal(helper.rowNote, "until the pilot ends, it acts as Maya everywhere Maya works");
  // The viewer is "you", never their own name in the third person.
  const mine = bindingStatus(by(f, "Maya's helper"), context(f, f.viewers.admin));
  assert.equal(mine.more, "Until then: acts as you everywhere you work. After: only Larkfield, only what you chose.");
  assert.equal(bindingStatus(by(f, "Dana's assistant"), context(f, f.viewers.dana)).label, "Waiting for you to accept");
  assert.equal(bindingWorksFor(by(f, "Dana's assistant"), context(f, f.viewers.dana)).sentence, "Works for you at Larkfield");
  assert.equal(bindingStatus(by(f, "Front Desk"), c).detail, "In effect.");
  assert.ok(f.people.find((p) => p.name === "Maya Okafor").businessIds.length > 1, "Maya works somewhere besides Larkfield, so 'everywhere Maya works' is true");
  // No copy guesses a pronoun from a name.
  for (const screenText of [helper.more, ...Object.values(bindingPersonalAccess(by(f, "Dana's assistant"), c))]) assert.doesNotMatch(String(screenText), /\b(her|his|she|he)\b/i);
  // A staff agent is recorded but inert until Platform Control enforces the new permissions.
  const coder = bindingStatus(by(f, "Coder"), context(f, f.viewers.dana));
  assert.equal(coder.label, "Starts after the pilot");
  assert.equal(coder.more, "Until then: acts as Alex.");
  assert.equal(bindingStatus(by(f, "Coder"), c).more, "Until then: acts as you.");
  assert.equal(bindingStatus(by(fixture({ enforce: true }), "Coder"), c).label, "Working");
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
  assert.equal(bindingCanUse(by(f, "Dana's assistant"), c).readOnly, true);
  // Read-only is per tool: tools.readOnly lists the tool ids it may only read.
  const mixed = { ...by(f, "Dana's assistant"), tools: { all: false, allowed: ["shopify", "ga"], readOnly: ["shopify"] } };
  assert.equal(bindingCanUse(mixed, c).line, "Within Dana's access: Shopify (read), Google Analytics");
  assert.equal(bindingCanUse(mixed, c).readOnly, false);
  assert.equal(bindingCanUse(by(f, "Dana's assistant"), context(f, f.viewers.dana)).line, "Within your access: Shopify (read), Google Analytics (read)");
  assert.equal(bindingCanUse(by(f, "Coder"), c).line, "Answers Black 4 staff only.");
  assert.match(bindingCanUse(by(f, "Front Desk"), c).line, /^Uses the team's tools/);
  assert.equal(bindingCanUse(by(f, "Maya's helper"), c).line, "Everything Maya can use");
});

test("accepting is not approving personal accounts: the two stay separate steps", () => {
  const f = fixture();
  f.viewer = f.viewers.dana;
  const dana = by(f, "Dana's assistant");
  const before = bindingPersonalAccess(dana, { people: f.people, you: true });
  assert.equal(before.id, "none");
  assert.equal(before.line, "Your own accounts: not approved");
  assert.equal(before.manage, "Manage in your profile");
  assert.equal(bindingPersonalAccess(dana, { people: f.people, you: false }).line, "Dana's own accounts: not approved");
  const calls = [];
  const client = bindingsClient(async (name, args) => { calls.push([name, args]); return fixtureBindingsCall(f)(name, args); });
  return client.accept(dana).then((result) => {
    assert.equal(calls[0][0], BINDING_OPERATIONS.set);
    // Exactly what the person saw: the record's revision, nothing else.
    assert.deepEqual(calls[0][1], { agentKey: dana.agentKey, worksFor: "person", accept: true, revision: 2 });
    assert.equal(dana.personalAccess, null, "Accept never touches personal accounts");
    // Platform Control's answer says whether it is in effect: not until the new permissions are enabled.
    assert.equal(result.binding.inEffect, false);
    assert.equal(bindingStatus(result.binding, context(f)).label, "Starts after the pilot");
    assert.equal(bindingStatus(result.binding, context(f)).detail, "Recorded, starts when the new permissions are enabled.");
  });
});

test("a stale Accept reads as one sentence: the assistant changed since it was opened", async () => {
  const f = fixture({ enforce: true });
  f.viewer = f.viewers.dana;
  const dana = by(f, "Dana's assistant");
  const client = bindingsClient(fixtureBindingsCall(f));
  const stale = { ...dana, revision: dana.revision - 1 };
  await assert.rejects(client.accept(stale), (error) => error.code === "agent_binding_changed" && error.message === BINDING_CHANGED_MESSAGE);
  assert.equal((await client.one(dana.agentKey)).revision, dana.revision);
  const accepted = await client.accept(dana);
  assert.equal(accepted.binding.inEffect, true, "under enforce, an accepted assistant is in effect");
  assert.equal(bindingStatus(accepted.binding, context(f)).label, "Working");
  // Accept never bumps the revision: the server bumps it only on edits, revoke and restore.
  assert.equal(accepted.binding.revision, dana.revision);
  // A repeat Accept, even over a stale copy, returns the current state unchanged.
  const again = await client.accept(stale);
  assert.deepEqual(again.binding, accepted.binding);
  // Revoke and restore do bump it.
  const base = accepted.binding.revision;
  const revoked = await client.revoke(dana.agentKey);
  assert.equal(revoked.binding.revision, base + 1);
  const restored = await client.restore(dana.agentKey);
  assert.equal(restored.binding.revision, base + 2);
});

test("a customer Admin never sees the staff choice; the team comes first and is the default", () => {
  const admin = bindingWorksForChoices({ staff: false, admin: true, businessName: "Larkfield" });
  assert.deepEqual(admin.map((c) => c.id), ["team", "person"]);
  // Anyone who isn't an Admin only ever makes their own assistant.
  assert.deepEqual(bindingWorksForChoices({ staff: false, admin: false }).map((c) => c.id), ["person"]);
  assert.deepEqual(bindingAudienceOptions({ id: "biz_larkfield", name: "Larkfield" }).map((o) => o.id), ["business:biz_larkfield", "anyone", "staff"]);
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
    { agentKey: key, worksFor: "person", businessId: "biz_larkfield", personEmail: "dana@larkfield.example", label: "Stockroom", tools: { all: false, allowed: ["shopify", "ga"], readOnly: ["shopify", "ga"] } });
  assert.deepEqual(bindingDraftToOperation({ agentKey: key, label: "Stockroom", worksFor: "person", businessId: "biz_larkfield", personEmail: "dana@larkfield.example", tools: ["shopify"], readOnly: false }).tools,
    { all: false, allowed: ["shopify"] });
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
  // Nobody accepts for themselves.
  const own = bindingNextSteps(draft, context(f, f.viewers.dana));
  assert.equal(own[0], "It's yours: nobody needs to accept it.");
  assert.ok(!own.join(" ").includes("accept."), own.join(" "));
  assert.equal(bindingRunsOn(draft, "byo", context(f, f.viewers.dana)).line, "Runs on your own Claude subscription");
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
  for (const expected of ["Working", "Waiting for Dana to accept", "Starts after the pilot", "Works for you at Larkfield · until the pilot ends, it acts as you everywhere you work", "Revoked", "Answers Black 4 staff only · by Alex", "Shopify (read), Google Analytics (read) · by Maya"]) assert.ok(list.includes(expected), expected);
  const request = walkText(screens[4]).join(" ");
  assert.ok(request.includes("set up an assistant for you") && request.includes("Accept") && request.includes("Not now"));
  assert.ok(request.includes("Accept the assistant. It can use the company tools shown here when the new permissions are enabled. Your personal accounts stay locked until you approve them separately."));
  assert.ok(!request.includes("Your own accounts"), "nothing about personal accounts to manage before it is accepted");
  // An Admin who didn't build it may still stop it; the person's own waiting profile shows no personal-accounts row.
  const sam = { email: "sam@larkfield.example", name: "Sam Ortega", staff: false, admin: true };
  const asAdmin = walkText(h(agentBuilderScreens(React, { ...source, viewer: sam }).AgentWorksForCard, { binding: by(f, "Dana's assistant") })).join(" ");
  assert.ok(asAdmin.includes("Stop this agent"));
  const danaScreens = agentBuilderScreens(React, { ...source, viewer: f.viewers.dana });
  const asDana = walkText(h(danaScreens.AgentWorksForCard, { binding: by(f, "Dana's assistant") })).join(" ");
  assert.ok(asDana.includes("You at Larkfield") && asDana.includes("Waiting for you to accept") && !asDana.includes("Your own accounts"), asDana);
  // Someone who isn't an Admin opens the builder on their own assistant: no who-it-works-for step.
  const ownBuilder = walkText(h(danaScreens.AgentBuilder, { agent })).join(" ");
  assert.ok(ownBuilder.includes("Step 1 of 2") && ownBuilder.includes("within your access") && !ownBuilder.includes("Who does it work for?"), ownBuilder.slice(0, 300));
  const ownConfirm = walkText(h(danaScreens.AgentBuilder, { agent, initial: { step: 3 } })).join(" ");
  assert.ok(ownConfirm.includes("It's yours: nobody needs to accept it.") && !ownConfirm.includes("Waiting for") && ownConfirm.includes("Create"), ownConfirm.slice(0, 300));
  const teamStep = walkText(screens[1]).join(" ");
  assert.ok(teamStep.includes("Who can ask it") && teamStep.includes("People at Larkfield"), "the audience sits beside the team-tool choice");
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
