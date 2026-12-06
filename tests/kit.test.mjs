// The Buzz UI kit is the one way a Black 4 plugin draws: every plugin's
// copy is current, kit/uses.json (what the Buzz canary checks) lists all of
// what the kit takes from Buzz, and no plugin draws a new control of its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { BEGIN, END, STAMPED, stamp } from "../kit/build.mjs";
import { collect, loadKit } from "../kit/uses.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const uses = JSON.parse(read("kit/uses.json"));
/** A className or style, or a raw control or <style>, drawn outside the kit. */
const HOMEMADE = /\bclassName\s*:|\bstyle\s*:|\b(?:h|createElement)\(\s*["'](?:button|input|select|textarea|style)["']/g;
/** Plugins built from subscriptions/src: their sources are what people edit. */
const BUILT = new Set(["subscriptions", "claude-subscription", "grok-subscription", "gemini-subscription", "codex-subscription"]);

function sources() {
  const out = [];
  for (const dir of readdirSync(new URL("../plugins", import.meta.url))) {
    // A retired folder is frozen: nobody edits it, so it is not a source.
    const retired = JSON.parse(read(`plugins/${dir}/manifest.json`)).name.startsWith("Retired: ");
    if (!BUILT.has(dir) && !retired) out.push(`plugins/${dir}/plugin.js`);
  }
  for (const name of readdirSync(new URL("../subscriptions/src", import.meta.url))) out.push(`subscriptions/src/${name}`);
  return out;
}
const outsideKit = (text) => {
  const begin = text.indexOf(BEGIN);
  return begin < 0 ? text : text.slice(0, begin) + text.slice(text.indexOf(END, begin));
};

test("kit: every stamped plugin holds the current kit", () => {
  const kit = read("kit/buzz-ui.js");
  let stamped = 0;
  for (const file of STAMPED) {
    const text = read(file);
    const next = stamp(text, kit);
    if (next === null) continue;
    stamped++;
    assert.equal(next, text, `${file} holds an old copy of the kit: run npm run kit`);
  }
  assert.ok(stamped >= 1, "the Black 4 plugin carries the kit");
  for (const file of sources()) {
    if (read(file).includes(BEGIN)) assert.ok(STAMPED.includes(file), `${file} carries the kit markers but kit/build.mjs does not stamp it: add it to STAMPED`);
  }
});

test("kit: kit/uses.json lists exactly what the kit draws with, so the canary checks all of it", () => {
  const drawn = collect();
  for (const key of ["variants", "classes", "utilities", "attributes", "customProperties"]) {
    assert.deepEqual(uses[key], drawn[key], `kit/uses.json "${key}" is out of date. It should be:\n${JSON.stringify(drawn[key], null, 2)}`);
  }
});

test("kit: each part draws with Buzz's classes, and Pill draws Buzz's popup or the native select", () => {
  const React = { Fragment: "f", createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.flat() } }),
    useState: (v) => [v, () => {}], useRef: (current) => ({ current }), useId: () => "id", useEffect() {}, useLayoutEffect() {} };
  const ui = loadKit()(React);
  assert.deepEqual(Object.keys(ui).sort(), ["Actions", "Alert", "Badge", "BoardCard", "BoardColumn", "BoardColumns", "BoardWorkspace", "Button", "Caption", "Code", "CodeColumn", "Column", "Columns", "ContextBox", "CountBadge", "Disclosure", "Dot", "EmptyState",
    "ErrorLine", "Failure", "Fill", "FilterPills", "Group", "Header", "Heading", "ICON", "IconButton", "Input", "Line", "Lines", "LinkChip", "Native", "NavItem", "Note", "Notice",
    "OneTimeCode", "Page", "PanelBody", "PanelHeader", "Paragraph", "Pill", "Popup", "Pre", "Row", "SearchField", "SectionTitle", "Spinner", "Stack", "Status", "Strong", "Subview",
    "Switch", "SwitchRow", "Tabs", "TextField", "Title", "TonePill", "Toolbar", "VARIANTS", "Value",
    "AVATARS", "AgentBrowse", "AgentCard", "AgentGrid", "AgentPanel", "AgentPortrait", "AgentProfile", "AvatarChoices", "COPIED", "COPIED_FROM", "CardMark",
    "Glyph", "HeaderTab", "InfoCard", "Menu", "NameActions", "NameInput", "Picture", "glyphImage",
    // How Agents Work
    "Hero", "FlowStrip", "Accordion", "RosterTable",
    // Reviews
    "ChangeTable", "Checkbox", "Chip", "ChipRow", "DecisionBar", "DecisionCard", "DiffText", "Frame", "ListGroup", "MediaPair", "MessageCard", "MessageRow", "SelectRow", "Skeleton",
    "Split", "Surface", "Avatar", "Byline", "Canvas", "CanvasImage", "QuietLine", "Question", "Permits", "Article", "Layers",
    // Fleet / Command Center
    "StatusDot", "StatusBadge", "Kbd", "ActivityStrip", "AttentionLane", "DataTable", "CommandPalette", "CommandWorkspace", "RailRow",
    "AvatarStack", "CommunityTile", "TileGrid", "AvatarCell"].sort());
  // A variant Buzz does not style draws the default, never an unstyled control.
  assert.equal(ui.Button({ variant: "glassy", size: "xl", shape: "round", children: "B" }).props["data-variant"], "subtle");
  assert.equal(ui.Button({ variant: "glassy", size: "xl", shape: "round", children: "B" }).props["data-size"], "md");
  assert.equal(ui.Group({ layout: "grid" }).props["data-layout"], "rows");
  assert.equal(ui.Stack({ gap: 9, children: ["a"] }).props.className, "grid gap-4");
  assert.equal(ui.Pill, ui.Popup);
  assert.equal(loadKit()(React, { nativeSelect: true }).Pill.name, "Native");
  assert.deepEqual(ui.Input({ width: "11rem" }).props.style, { width: "11rem" });
  assert.equal(ui.Stack({ as: "form", gap: 2, children: ["a"] }).type, "form");
  assert.equal(ui.Columns({ label: "Roadmap columns", children: ["a"] }).props["aria-label"], "Roadmap columns");
});

test("kit: no plugin draws UI of its own; every screen uses the kit", () => {
  for (const file of sources()) {
    const found = (outsideKit(read(file)).match(HOMEMADE) ?? []).length;
    assert.equal(found, 0, `${file} draws ${found} things of its own (a className, a style, or a raw button, input, select, textarea or <style>). Draw with the Buzz UI kit (kit/README.md) instead.`);
  }
});


test("kit: Black 4 hardware, after the kit, draws nothing of its own", () => {
  const text = read("plugins/black4/plugin.js");
  assert.equal((text.slice(text.indexOf(END)).match(HOMEMADE) ?? []).length, 0);
});

test("Buzz offers three Black 4 plugins; every other folder is labelled retired", () => {
  const manifests = readdirSync(new URL("../plugins", import.meta.url)).map((dir) => [dir, JSON.parse(read(`plugins/${dir}/manifest.json`))]);
  const live = manifests.filter(([, m]) => !m.name.startsWith("Retired: ")).map(([dir, m]) => [dir, m.name]).sort();
  assert.deepEqual(live, [["black4", "Black 4 Core"], ["staff", "Black 4 Staff"], ["subscriptions", "Black 4 Local Subscriptions"]]);
  for (const [dir, m] of manifests) if (m.name.startsWith("Retired: ")) assert.match(m.description, /^Retired: /, dir);
});
