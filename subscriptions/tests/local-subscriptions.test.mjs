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

function stubStorage(t, { broken = false } = {}) {
  const values = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (key) => { if (broken) throw new Error("SecurityError"); return values.has(key) ? values.get(key) : null; },
      setItem: (key, value) => { if (broken) throw new Error("SecurityError"); values.set(key, String(value)); },
      removeItem: (key) => { if (broken) throw new Error("SecurityError"); values.delete(key); },
    },
    configurable: true,
    writable: true,
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  return values;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function mountUnified({ revision = "rev-1", id = "ai.black4.subscriptions", nav } = {}) {
  const cleanups = [];
  const opened = [];
  const navigation = nav === undefined ? { open: async (target) => { opened.push(target); return { status: "opened" }; } } : nav;
  apply({
    react: { createElement() {} },
    host: { spawn() { throw new Error("Registration must not launch a CLI"); }, serveMcp() {} },
    agents: { harness: {}, register() {} },
    effect: (start) => cleanups.push(start()),
    settingsCards: { register() {} },
    pluginOwner: revision === null ? { id } : { id, revision },
    reflect: { get: (name) => (name === "navigation" ? navigation ?? undefined : undefined) },
  });
  return { opened, dispose: () => cleanups.forEach((fn) => fn?.()) };
}

test("first install opens Settings → Black 4 Local Subscriptions once and never re-opens on launches or updates", async (t) => {
  const storage = stubStorage(t);
  const first = mountUnified({ revision: "rev-first-1" });
  await settle();
  assert.deepEqual(first.opened, [{ version: 1, kind: "settings", section: "ai.black4.subscriptions/subscriptions" }]);
  assert.equal(storage.get("ai.black4.subscriptions.settings-opened"), "rev-first-1");
  first.dispose();

  // Ordinary launch (same revision) and background update (new revision) do not take over Settings.
  const launch = mountUnified({ revision: "rev-first-1" });
  await settle();
  assert.deepEqual(launch.opened, []);
  launch.dispose();

  const update = mountUnified({ revision: "rev-first-2" });
  await settle();
  assert.deepEqual(update.opened, []);
  update.dispose();
});

test("unpresented open failure does not mark the first-install prompt as shown", async (t) => {
  const storage = stubStorage(t);
  const calls = [];
  const failed = mountUnified({
    revision: "rev-retry-1",
    nav: { open: async (target) => { calls.push(target); return { status: "failed", presented: false }; } },
  });
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(storage.has("ai.black4.subscriptions.settings-opened"), false);
  failed.dispose();

  const retry = mountUnified({ revision: "rev-retry-1" });
  await settle();
  assert.equal(retry.opened.length, 1);
  assert.equal(storage.get("ai.black4.subscriptions.settings-opened"), "rev-retry-1");
  retry.dispose();
});

test("missing navigation, throwing navigation, missing revision, or blocked storage never break activation", async (t) => {
  stubStorage(t, { broken: true });
  const blocked = mountUnified({ revision: "rev-blocked-1" });
  await settle();
  assert.deepEqual(blocked.opened, []);
  blocked.dispose();

  stubStorage(t);
  for (const [opts] of [
    [{ revision: null }],
    [{ revision: "rev-nav-null", nav: null }],
    [{ revision: "rev-nav-throw", nav: { open() { throw new Error("boom"); } } }],
    [{ revision: "rev-nav-reject", nav: { open: async () => { throw new Error("boom"); } } }],
  ]) {
    const run = mountUnified(opts);
    await settle();
    run.dispose();
  }
});
