// Command Center UI, fixtures, page registration, and staff gate tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function loadFleet() {
  const src = [
    read("kit/buzz-ui.js"),
    read("src/fleet/fixtures.js"),
    read("src/fleet/ui.js"),
    read("src/fleet/part.js"),
  ].join("\n\n");
  return new Function(`${src}\nreturn { buzzUi, fleetFixtureSnapshot, fleetScreens, fleetPart, fleetSlot, fleetOpenNavigation, fleetHealthLabel, fleetSeverityRank };`)();
}

function stubReact() {
  return {
    Fragment: "fragment",
    createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.flat() } }),
    useState: (init) => [typeof init === "function" ? init() : init, () => {}],
    useMemo: (fn) => fn(),
    useRef: (current) => ({ current }),
    useId: () => "id",
    useEffect: () => {},
    useLayoutEffect: () => {},
  };
}

function walkText(node, out = []) {
  if (node == null || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) walkText(c, out); return out; }
  if (typeof node === "object") {
    if (typeof node.type === "function") return walkText(node.type(node.props ?? {}), out);
    for (const c of node.props?.children ?? []) walkText(c, out);
  }
  return out;
}

test("fleet: fixture snapshot has 40 communities, 160 agents, sources, attention, and keeps unknown distinct from ok", () => {
  const { fleetFixtureSnapshot } = loadFleet();
  const snap = fleetFixtureSnapshot(1_796_454_773_000);
  assert.equal(snap.communities.length, 40);
  assert.equal(snap.agents.length, 160);
  assert.ok(snap.sources.buzz && snap.sources.platform && snap.sources.hosts);
  assert.ok(snap.attention.length > 0, "fixture includes attention issues");
  const unknowns = snap.agents.filter((a) => a.health === "unknown");
  const downs = snap.agents.filter((a) => a.health === "down");
  const warnings = snap.agents.filter((a) => a.health === "warning");
  const oks = snap.agents.filter((a) => a.health === "ok");
  assert.ok(unknowns.length > 0, "fixture includes unknown agents");
  assert.ok(downs.length > 0, "fixture includes down agents");
  assert.ok(warnings.length > 0, "fixture includes warning agents");
  assert.ok(oks.length > 0, "fixture includes healthy agents");
  for (const a of unknowns) assert.notEqual(a.health, "ok");
});

test("fleet: fleetPart registers Command Center dock page with badge and renders full 3-pane workspace", () => {
  const { fleetPart } = loadFleet();
  const React = stubReact();
  const registered = [];
  const ctx = {
    react: React,
    pages: { register: (def) => { registered.push(def); return () => {}; } },
    reflect: { get: () => undefined },
  };
  const part = fleetPart(ctx, {});
  assert.equal(registered.length, 1);
  assert.equal(registered[0].id, "command-center");
  assert.equal(registered[0].title, "Command Center");
  assert.equal(registered[0].placement, "dock");
  assert.equal(registered[0].layout, "workspace");

  const badgeTree = registered[0].badge();
  assert.ok(badgeTree, "dock badge renders when attention issues exist");

  const pageTree = registered[0].component();
  const text = walkText(pageTree).join(" ");
  assert.match(text, /Command Center/);
  assert.match(text, /Needs you/);
  assert.match(text, /All communities \(40\)/);
  assert.match(text, /Showing 160 of 160/);
  assert.match(text, /Unknown/);
  part.dispose();
});

test("fleet: fleetSlot gates Command Center behind offer/withdraw", () => {
  const { fleetSlot } = loadFleet();
  const React = stubReact();
  let registered = 0;
  let disposed = 0;
  const ctx = {
    react: React,
    pages: { register: () => { registered += 1; return () => { disposed += 1; }; } },
    reflect: { get: () => undefined },
  };
  const slot = fleetSlot(ctx, {});
  assert.equal(slot.offered, false);
  assert.equal(registered, 0);

  slot.offer();
  assert.equal(slot.offered, true);
  assert.equal(registered, 1);

  slot.offer(); // idempotent
  assert.equal(registered, 1);

  slot.withdraw();
  assert.equal(slot.offered, false);
  assert.equal(disposed, 1);
});

test("fleet: fleetOpenNavigation routes thread, channel, and community targets", () => {
  const { fleetOpenNavigation } = loadFleet();
  const opened = [];
  const ctx = {
    relay: { snapshot: () => ({ viewer: "viewer-pubkey" }) },
    reflect: { get: (name) => name === "navigation" ? { open: (dest) => opened.push(dest) } : undefined },
  };
  assert.equal(fleetOpenNavigation(ctx, { communityId: "https://a.invalid", channelId: "ch-1", threadId: "th-1" }), true);
  assert.equal(fleetOpenNavigation(ctx, { communityId: "https://a.invalid", channelId: "ch-2" }), true);
  assert.equal(fleetOpenNavigation(ctx, { communityId: "https://a.invalid" }), true);
  assert.equal(opened.length, 3);
  assert.equal(opened[0].kind, "thread");
  assert.equal(opened[0].threadRootId, "th-1");
  assert.equal(opened[0].scope.communityOrigin, "https://a.invalid");
  assert.equal(opened[1].kind, "channel");
  assert.equal(opened[2].kind, "community");
  assert.equal(opened[2].communityOrigin, "https://a.invalid");
});
