import assert from "node:assert/strict";
import test from "node:test";
import { apply } from "../../plugins/subscriptions/plugin.js";
import manifest from "../../plugins/subscriptions/manifest.json" with { type: "json" };

test("one subscription plugin registers the available providers and names each install command independently", (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "navigator", descriptor);
    else delete globalThis.navigator;
  });
  for (const [platform, expected] of [
    ["MacIntel", ["claude", "codex", "gemini", "grok"]],
    ["Win32", ["claude", "codex"]],
  ]) {
    Object.defineProperty(globalThis, "navigator", { value: { platform }, configurable: true });
    const types = [];
    const cleanups = [];
    const settings = [];
    apply({
      react: { createElement() {} },
      host: { spawn() { throw new Error("Registration must not launch a CLI"); }, serveMcp() {} },
      agents: { harness: {}, register: (type) => types.push(type) },
      effect: (start) => cleanups.push(start()),
      settingsCards: { register: (card) => settings.push(card) },
    });
    assert.deepEqual(types.map((type) => type.id).sort(), expected);
    assert.equal(cleanups.length, expected.length + 1);
    assert.deepEqual(settings.map(({ title }) => title), ["Black 4 Local Subscriptions"]);
    cleanups.forEach((dispose) => dispose());
  }
  const ids = manifest.host.processes.map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.filter((id) => id.endsWith("-install-windows")).sort(),
    ["claude-install-windows", "codex-install-windows"]);
  assert.deepEqual(ids.filter((id) => id.endsWith("-install")).sort(),
    ["claude-install", "codex-install", "gemini-install", "grok-install"]);
});
