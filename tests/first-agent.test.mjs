import test from "node:test";
import assert from "node:assert/strict";
import { LOCAL_HARNESSES, harnessChoices, createFirstAgent, FIRST_AGENT_NAME, FIRST_AGENT_INSTRUCTIONS } from "../plugins/black4/plugin.js";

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
