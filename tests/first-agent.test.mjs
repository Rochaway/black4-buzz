import test from "node:test";
import assert from "node:assert/strict";
import { LOCAL_HARNESSES, SUBSCRIPTION_HARNESSES, harnessChoices, installableHarnesses, harnessInstallRoute, needsGit, createFirstAgent, FIRST_AGENT_NAME, FIRST_AGENT_INSTRUCTIONS } from "../plugins/black4/plugin.js";

const type = (key, readiness, extra = {}) => ({ key, defaults: () => ({ config: { model: "m", instructions: "", workspace: "~/.buzz" } }),
  ...(readiness ? { provider: { snapshot: () => ({ readiness, attentionLabel: readiness === "attention" ? "Install Claude integration" : undefined }) } } : {}), ...extra });

test("first agent: lists only the harnesses this Buzz has, best first, with Buzz's own readiness", () => {
  const choices = harnessChoices([type("black4.codex-subscription/codex"), type("buzz.codex/codex", "ready"), type("buzz.claude-code/claude-code", "attention"), type("other/x", "ready")]);
  assert.deepEqual(choices.map((choice) => [choice.key, choice.readiness]), [
    ["buzz.claude-code/claude-code", "attention"], ["buzz.codex/codex", "ready"], ["black4.codex-subscription/codex", "unknown"]]);
  assert.equal(choices[0].why, "Install Claude integration");
  assert.deepEqual(choices[0].fix, { section: "buzz.claude-code/credentials" });
  assert.deepEqual(harnessChoices(undefined), []);
  // A type whose readiness throws is still offered, as unknown.
  assert.equal(harnessChoices([type("buzz.codex/codex", null, { provider: { snapshot() { throw new Error("x"); } } })])[0].readiness, "unknown");
  assert.equal(LOCAL_HARNESSES[0].key, "buzz.claude-code/claude-code");
});

test("first agent: Create keeps the type's defaults, adds Black 4's instructions, and asks admitsCreation first", async () => {
  const made = [];
  const agents = { create: async (input) => { made.push(input); return { pubkey: "a".repeat(64) }; } };
  const [choice] = harnessChoices([type("buzz.codex/codex", "ready")]);
  assert.equal((await createFirstAgent(agents, choice)).pubkey, "a".repeat(64));
  assert.deepEqual(made, [{ type: "buzz.codex/codex", name: FIRST_AGENT_NAME, config: { model: "m", instructions: FIRST_AGENT_INSTRUCTIONS, workspace: "~/.buzz" } }]);
  const [held] = harnessChoices([type("buzz.codex/codex", "ready", { admitsCreation: { check: async () => "Sign in to Codex first." } })]);
  await assert.rejects(createFirstAgent(agents, held), /Sign in to Codex first/);
  assert.equal(made.length, 1, "nothing created while the type holds creation");
});

test("first agent: offers one-click Claude and Codex subscription plugins when Buzz's built-in harnesses are absent (Windows)", () => {
  const installer = { getInstallationStatus: (id) => (id === "black4.claude-subscription" ? "installed" : "absent") };
  // On Windows with no built-in Claude/Codex and no active subscription plugins, both are offered.
  const both = installableHarnesses([], installer);
  assert.deepEqual(both.map((entry) => [entry.pluginId, entry.installStatus, entry.source.path]), [
    ["black4.claude-subscription", "installed", "plugins/claude-subscription"],
    ["black4.codex-subscription", "absent", "plugins/codex-subscription"],
  ]);
  // Once a built-in harness or subscription plugin is active, that provider is no longer offered to install.
  assert.deepEqual(installableHarnesses([type("buzz.claude-code/claude-code", "ready")], installer).map((e) => e.pluginId), [
    "black4.codex-subscription",
  ]);
  assert.deepEqual(installableHarnesses([type("black4.codex-subscription/codex")], installer).map((e) => e.pluginId), [
    "black4.claude-subscription",
  ]);
  assert.deepEqual(installableHarnesses([type("buzz.claude-code/claude-code", "ready"), type("buzz.codex/codex", "ready")], installer), []);
  // Missing or throwing installer still offers both as unavailable (falls back to Open Plugins).
  const fallback = installableHarnesses([], { getInstallationStatus() { throw new Error("boom"); } });
  assert.deepEqual(fallback.map((e) => [e.pluginId, e.installStatus]), SUBSCRIPTION_HARNESSES.map((e) => [e.pluginId, "unavailable"]));
});

test("first agent: Install never runs Git when Black 4 itself came without Git (managed Buzz)", () => {
  const request = { requestInstall: async () => "installed" };
  // Black 4 installed as a checked download: Install opens Settings → Plugins, where the release recommends both.
  assert.equal(harnessInstallRoute({ ...request, getInstallationSource: (id) => (id === "ai.black4" ? "url" : "absent") }), "plugins");
  // Black 4 installed from GitHub with Git: Git is here, so the one-click repository install stays.
  assert.equal(harnessInstallRoute({ ...request, getInstallationSource: () => "git" }), "git");
  // An older Buzz that can't say how Black 4 was installed keeps the one-click install.
  assert.equal(harnessInstallRoute(request), "git");
  assert.equal(harnessInstallRoute({ ...request, getInstallationSource() { throw new Error("boom"); } }), "git");
  // No installer API at all: Settings → Plugins.
  assert.equal(harnessInstallRoute(undefined), "plugins");
  // It asks about Black 4's own id when Buzz gives one.
  assert.equal(harnessInstallRoute({ ...request, getInstallationSource: (id) => (id === "x.b4" ? "url" : "git") }, "x.b4"), "plugins");
});

test("first agent: a Git failure says what to do instead of a raw error", () => {
  assert.equal(needsGit(new Error("Could not start Git: program not found. Install Git to load repositories.")), true);
  assert.equal(needsGit(new Error("The plugin's manifest id is wrong")), false);
  assert.equal(needsGit("digit"), false);
});

test("home: the four steps in order, the first not done is next, and a link the server can't offer never holds anyone back", async () => {
  const { homeSteps, HOME_PAGE } = await import("../plugins/black4/plugin.js");
  assert.equal(HOME_PAGE, "home");
  const next = (input) => homeSteps(input).next;
  assert.equal(next({ status: "signed-out" }), "sign-in");
  assert.equal(next({ status: "connected", setup: { status: "pending" }, link: "linked", agents: 1 }), "join");
  assert.equal(next({ status: "connected", setup: { status: "finished" }, link: "unlinked" }), "link");
  assert.equal(next({ status: "connected", setup: null, link: "unavailable" }), "agent");
  assert.equal(next({ status: "connected", link: "linked", agents: 2 }), null);
  assert.deepEqual(homeSteps({ status: "connected", link: "linked", agents: 1 }).steps.map((step) => step.id), ["sign-in", "join", "link", "agent"]);
  // A dropped connection shows sign-in again rather than claiming the rest is done.
  assert.deepEqual(homeSteps({ status: "error", link: "linked", agents: 3 }).steps.map((step) => step.done), [false, false, false, false]);
});

test("home: only Black 4's cloud agent types are offered as clouds, labelled by their title", async () => {
  const { cloudChoices } = await import("../plugins/black4/plugin.js");
  const choices = cloudChoices([{ key: "ai.black4/cloud-northwind", title: "Northwind Cloud" }, { key: "ai.black4/hardware", title: "Black 4 hardware" }, { key: "buzz.codex/codex" }, null, { key: 7 }]);
  assert.deepEqual(choices.map((choice) => [choice.key, choice.label]), [["ai.black4/cloud-northwind", "Northwind Cloud"]]);
  assert.deepEqual(cloudChoices(undefined), []);
});
