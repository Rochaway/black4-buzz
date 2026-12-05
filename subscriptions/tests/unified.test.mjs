import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const pluginUrl = pathToFileURL(new URL("../../plugins/subscriptions/plugin.js", import.meta.url).pathname).href;
const manifest = JSON.parse(readFileSync(new URL("../../plugins/subscriptions/manifest.json", import.meta.url), "utf8"));

function makeFakeCtx({ platform = "MacIntel" } = {}) {
  const registeredAgents = [];
  const registeredCards = [];
  const cleanups = [];
  const spawned = [];
  const origNav = globalThis.navigator;
  Object.defineProperty(globalThis, "navigator", { value: { platform }, configurable: true });

  const React = {
    Fragment: "fragment",
    createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.flat() } }),
    useState: (init) => [typeof init === "function" ? init() : init, () => {}],
    useEffect: () => {},
    useRef: (v) => ({ current: v }),
    useId: () => "id",
  };

  const ctx = {
    react: React,
    agents: {
      harness: { turnPrompt: async () => ({ text: "", cursor: "c", restore() {} }), systemPrompt: async () => "", tools: () => async () => ({}), reply: async () => {} },
      register: (def) => { registeredAgents.push(def); return { dispose() {} }; },
    },
    host: {
      spawn: async (id, opts) => {
        spawned.push({ id, opts });
        return { exited: Promise.resolve(0), kill: async () => {}, end: async () => {}, write: async () => {} };
      },
      serveMcp: async () => ({ url: "http://127.0.0.1:0", headers: [], close: async () => {} }),
      resolveDirectory: async (p) => p,
      readFile: async () => "",
    },
    effect: (fn) => { const cleanup = fn(); if (typeof cleanup === "function") cleanups.push(cleanup); },
    reflect: {
      get: (name) => {
        if (name === "settingsCards") return { register: (card) => registeredCards.push(card) };
        if (name === "pluginInstaller") return { updates: { list: () => [], subscribe: () => () => {}, refresh: async () => {} } };
        if (name === "notices") return { show: async () => "later" };
        return undefined;
      },
    },
  };

  return {
    ctx,
    registeredAgents,
    registeredCards,
    spawned,
    cleanup: () => {
      for (const fn of cleanups) fn();
      Object.defineProperty(globalThis, "navigator", { value: origNav, configurable: true });
    },
  };
}

test("unified subscriptions manifest declares ai.black4.subscriptions and namespaced processes", () => {
  assert.equal(manifest.id, "ai.black4.subscriptions");
  assert.equal(manifest.apiVersion, 1);
  assert.equal(manifest.updates?.defaultEnabled, true);
  assert.equal(manifest.host?.mcp, true);
  assert.equal(manifest.host?.files, true);
  const ids = manifest.host.processes.map((p) => p.id);
  for (const required of ["claude", "claude-install", "claude-install-windows", "codex", "codex-install", "codex-install-windows", "gemini", "gemini-install", "grok", "grok-install"]) {
    assert.ok(ids.includes(required), `manifest missing process ${required}`);
  }
});

test("unified subscriptions registers all 4 providers and one Settings card on macOS", async () => {
  const mod = await import(`${pluginUrl}?mac=1`);
  const env = makeFakeCtx({ platform: "MacIntel" });
  try {
    mod.apply(env.ctx);
    assert.deepEqual(env.registeredAgents.map((a) => a.id).sort(), ["claude", "codex", "gemini", "grok"]);
    assert.equal(env.registeredCards.length, 1);
    assert.equal(env.registeredCards[0].id, "subscriptions");
    const tree = env.registeredCards[0].component();
    assert.ok(tree, "Settings card renders");
  } finally {
    env.cleanup();
  }
});

test("unified subscriptions registers only Windows-supported providers (claude, codex) on Windows", async () => {
  const mod = await import(`${pluginUrl}?win=1`);
  const env = makeFakeCtx({ platform: "Win32" });
  try {
    mod.apply(env.ctx);
    assert.deepEqual(env.registeredAgents.map((a) => a.id).sort(), ["claude", "codex"]);
    assert.equal(env.registeredCards.length, 1);
  } finally {
    env.cleanup();
  }
});
