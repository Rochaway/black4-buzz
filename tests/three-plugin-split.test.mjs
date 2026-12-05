import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apply as applyStaff } from "../plugins/staff/plugin.js";
import { apply as applyLegacyRoadmap } from "../plugins/roadmap/plugin.js";

const readJson = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));

function fakeReact() {
  return {
    Fragment: "fragment",
    createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.flat() } }),
    useState: (init) => [typeof init === "function" ? init() : init, () => {}],
    useEffect: () => {},
    useRef: (v) => ({ current: v }),
    useId: () => "id",
  };
}

test("3-plugin manifests enforce clean Core / Subs / Staff privilege boundaries", () => {
  const core = readJson("plugins/black4/manifest.json");
  const subs = readJson("plugins/subscriptions/manifest.json");
  const staff = readJson("plugins/staff/manifest.json");

  // Core: zero Tailscale origins, zero files/mcp, zero staff hardware copy
  assert.equal(core.id, "ai.black4");
  assert.equal(core.updates?.defaultEnabled, true);
  assert.ok(!core.host.networkOrigins.some((o) => o.includes("tail50b7f0") || o.includes("commerce")), "Core manifest must not include staff Tailscale origins");
  assert.equal(core.host.files, undefined);
  assert.equal(core.host.mcp, undefined);
  assert.ok(!/black 4 hardware|black 4 staff/i.test(core.description), "Core description must be customer-friendly");

  // Subs: unified local CLI runners + files + mcp
  assert.equal(subs.id, "ai.black4.subscriptions");
  assert.equal(subs.updates?.defaultEnabled, true);
  assert.equal(subs.host.files, true);
  assert.equal(subs.host.mcp, true);
  assert.ok(subs.host.processes.some((p) => p.id === "claude"));
  assert.ok(subs.host.processes.some((p) => p.id === "gemini"));
  assert.ok(subs.host.processes.some((p) => p.id === "codex"));
  assert.ok(subs.host.processes.some((p) => p.id === "grok"));

  // Staff: holds the Tailscale origin for Black 4 hardware
  assert.equal(staff.id, "ai.black4.staff");
  assert.equal(staff.updates?.defaultEnabled, true);
  assert.ok(staff.host.networkOrigins.includes("https://black4-commerce-01.tail50b7f0.ts.net"));
  assert.ok(staff.host.networkOrigins.includes("https://api.black4.ai"));
});

test("ai.black4.staff mounts Command Center and Hardware ONLY for staff accounts", async () => {
  let state = { status: "connected", account: { kind: "customer", email: "owner@northwind.example" } };
  const listeners = new Set();
  let fleetOffers = 0;
  let fleetWithdraws = 0;
  let hardwareOffers = [];
  let hardwareWithdraws = 0;
  const staffRequests = [];
  const cards = [];
  const cleanups = [];

  const bridge = {
    getState: () => state,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    session: {},
    callTool: async () => ({}),
    signHardware: async () => ({}),
    access: { signIn: {} },
    businesses: async () => [],
    teams: {},
    builderlab: {},
    openGuide: () => {},
    viewerKey: () => "a".repeat(64),
    icon: "",
    MACHINES: [{ id: "commerce-mac", kind: "hardware", name: "Commerce Mac" }],
    cloudTransport: ({ request }) => ({ request }),
    fetchAgentHosts: async ({ request }) => {
      staffRequests.push(request);
      return [{ id: "cloud-northwind", kind: "cloud", businessId: "biz-northwind" }];
    },
    askMachine: () => {},
    createFleetSlot: () => ({
      offer: () => { fleetOffers += 1; },
      withdraw: () => { fleetWithdraws += 1; },
      dispose: () => {},
    }),
    createHardwareSlot: () => ({
      offer: (hosts, account) => { hardwareOffers.push({ hosts, account }); },
      withdraw: () => { hardwareWithdraws += 1; },
    }),
  };

  const ctx = {
    react: fakeReact(),
    host: { request: async (req) => ({ status: 200, body: "{}" }) },
    agents: {},
    pages: {},
    settingsCards: { register: (card) => cards.push(card) },
    effect: (fn) => { const off = fn(); if (typeof off === "function") cleanups.push(off); },
    reflect: {
      get: (name) => (name === "black4Session" ? bridge : undefined),
    },
  };

  applyStaff(ctx);
  await new Promise((r) => setTimeout(r, 10));

  // Customer account: zero Command Center, zero Hardware
  assert.equal(fleetOffers, 0);
  assert.equal(hardwareOffers.length, 0);
  assert.equal(cards.length, 1);

  // Switch to staff account: mounts Command Center + Hardware (cloud + Commerce Mac)
  state = { status: "connected", account: { kind: "staff", email: "staff@black4.example" } };
  for (const fn of listeners) fn();
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(fleetOffers, 1);
  assert.equal(hardwareOffers.length, 1);
  assert.deepEqual(hardwareOffers[0].hosts.map((h) => h.id), ["commerce-mac"]);
  assert.equal(staffRequests.length, 1);

  // Sign out: withdraws both
  state = { status: "signed-out", account: null };
  for (const fn of listeners) fn();
  assert.ok(fleetWithdraws >= 1);
  assert.ok(hardwareWithdraws >= 1);

  for (const off of cleanups) off();
});

test("legacy black4.roadmap defers cleanly when ai.black4 embeds Roadmap", () => {
  const pages = [];
  const panels = [];
  const tools = [];
  const cards = [];
  const ctx = {
    react: fakeReact(),
    pages: { register: (p) => pages.push(p) },
    panels: { register: (p) => panels.push(p) },
    agents: { addTool: (t) => tools.push(t), addInstructions: () => {} },
    reflect: {
      get: (name) => {
        if (name === "black4Roadmap") return { embeddedInCore: true };
        if (name === "settingsCards") return { register: (c) => cards.push(c) };
        return undefined;
      },
    },
  };
  applyLegacyRoadmap(ctx);
  assert.equal(pages.length, 0, "no duplicate Roadmap page");
  assert.equal(panels.length, 0, "no duplicate Roadmap panel");
  assert.equal(tools.length, 0, "no duplicate Roadmap tools");
  assert.equal(cards.length, 1, "shows deprecation Settings card");
  assert.equal(cards[0].id, "roadmap-deprecated");
});
