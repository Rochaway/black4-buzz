// An agent in a customer's Buzz community: its Black 4 calls name the
// community (`_meta["ai.black4/community"]`) and its turns carry the
// customer-community instructions. Fictional businesses and hosts only.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeAuthKit, fakeMcp, freshPlugin, https, settle, until } from "./fakes.mjs";

const plugin = await freshPlugin();
const { communityMeta, customerCommunityHosts, COMMUNITY_META_KEY, CUSTOMER_COMMUNITY_INSTRUCTIONS } = plugin;

const MEADOWLARK = { businessId: "biz_meadowlark", name: "Meadowlark Farms", buzzCommunity: { communityId: "relay:wss://meadowlark.communities.buzz.xyz/" } };
const LARKFIELD = { businessId: "biz_larkfield", name: "Larkfield Supply", buzzCommunity: { communityId: "relay:wss://larkfield.communities.buzz.xyz/" } };
const RETIRED = { businessId: "biz_oldmill", name: "Old Mill", status: "retired", buzzCommunity: { communityId: "relay:wss://oldmill.communities.buzz.xyz/" } };
const IN_BLACK4 = { businessId: "biz_northwind", name: "Northwind", buzzCommunity: { communityId: "relay:wss://black4.communities.buzz.xyz/" } };
const NO_COMMUNITY = { businessId: "biz_quietcove", name: "Quiet Cove" };

test("communityMeta names the agent's community as a relay: community id", () => {
  assert.equal(COMMUNITY_META_KEY, "ai.black4/community");
  assert.deepEqual(communityMeta("wss://meadowlark.communities.buzz.xyz"), { "ai.black4/community": "relay:wss://meadowlark.communities.buzz.xyz/" });
  assert.deepEqual(communityMeta("wss://meadowlark.communities.buzz.xyz/"), { "ai.black4/community": "relay:wss://meadowlark.communities.buzz.xyz/" });
  for (const none of [undefined, null, "", "   ", "not a url", 42]) assert.equal(communityMeta(none), undefined);
});

test("customerCommunityHosts keeps active businesses' communities, never Black 4's own", () => {
  assert.deepEqual([...customerCommunityHosts([MEADOWLARK, LARKFIELD, RETIRED, IN_BLACK4, NO_COMMUNITY, null, { name: "no id" }])].sort(),
    ["larkfield.communities.buzz.xyz", "meadowlark.communities.buzz.xyz"]);
  assert.equal(customerCommunityHosts(undefined).size, 0);
  assert.ok(new TextEncoder().encode(CUSTOMER_COMMUNITY_INSTRUCTIONS).length <= 4096, "Buzz takes at most 4 KB of instructions");
});

async function start(t, { businesses = [MEADOWLARK, LARKFIELD, IN_BLACK4] } = {}) {
  const { apply, signInStore } = await freshPlugin();
  const authkit = fakeAuthKit();
  const listed = ["whoami", "list_businesses", "open_review", "call_tool", "find_tools"].map((name) => ({ name, description: name, inputSchema: { type: "object" } }));
  const mcp = fakeMcp(authkit, {
    answer: (message) => {
      if (message.method === "tools/list") return { result: { tools: listed } };
      const name = message.params?.name;
      const reply = (data) => ({ result: { structuredContent: { data }, content: [{ type: "text", text: JSON.stringify(data) }] } });
      if (name === "whoami") return reply({ kind: "staff", email: "operator@example.test" });
      if (name === "list_businesses") return reply({ businesses });
      if (name === "find_tools") return reply({ tools: [] });
      return { result: { content: [{ type: "text", text: "readable result" }] } };
    },
  });
  const net = https({ authkit, mcp });
  await signInStore.save(authkit.issue().refresh_token);
  const tools = new Map();
  const instructions = [];
  let cleanup;
  const h = (type, props, ...children) => ({ type, props: { ...(props ?? {}), children }, children });
  apply({
    react: { createElement: h, useState: (v) => [typeof v === "function" ? v() : v, () => {}], useEffect: () => {}, useLayoutEffect: () => {}, useRef: (v) => ({ current: v }), useId: () => "id", Component: class {} },
    agents: {
      snapshot: () => ({ running: [
        { key: "in-customer", relay: "wss://meadowlark.communities.buzz.xyz" },
        { key: "in-black4", relay: "wss://black4.communities.buzz.xyz" },
        { key: "no-relay" },
      ] }),
      addTool: (tool) => { tools.set(tool.name, tool); return () => tools.delete(tool.name); },
      addInstructions: (entry) => instructions.push(entry),
      register: () => {},
    },
    settingsCards: { register: () => {} },
    pages: { register: () => {} },
    panels: { register: () => {} },
    conversation: { registerLink: () => {}, registerLinkPreview: () => {} },
    browser: { available: false },
    effect: (fn) => { const off = fn(); if (off) cleanup = cleanup ? ((a, b) => () => { b(); a(); })(cleanup, off) : off; },
    host: { request: net.request },
  });
  t.after(() => cleanup?.());
  await until(() => mcp.calls.some((call) => call.params?.name === "list_businesses"), { what: "the businesses read" });
  await settle();
  return { mcp, tools, instructions };
}

test("an agent's Black 4 calls name its community, directly, through call_tool and find_tools; the plugin's own calls never do", async (t) => {
  const app = await start(t);
  const last = () => app.mcp.calls.filter((call) => call.method === "tools/call").at(-1).params;
  const customer = { "ai.black4/community": "relay:wss://meadowlark.communities.buzz.xyz/" };

  await app.tools.get("black4_open_review").call({ key: "in-customer" }, {}, {});
  assert.deepEqual(last()._meta, customer);
  await app.tools.get("black4_call_tool").call({ key: "in-customer" }, {}, { name: "open_review", arguments: {} });
  assert.deepEqual(last()._meta, customer);
  await app.tools.get("black4_find_tools").call({ key: "in-customer" }, {}, { query: "ads" });
  assert.equal(last().name, "find_tools");
  assert.deepEqual(last()._meta, customer);

  await app.tools.get("black4_open_review").call({ key: "in-black4" }, {}, {});
  assert.deepEqual(last()._meta, { "ai.black4/community": "relay:wss://black4.communities.buzz.xyz/" }, "the server decides what Black 4's own community means");
  await app.tools.get("black4_open_review").call({ key: "no-relay" }, {}, {});
  assert.equal(last()._meta, undefined);

  const own = app.mcp.calls.filter((call) => ["whoami", "list_businesses"].includes(call.params?.name));
  assert.ok(own.length >= 2);
  assert.ok(own.every((call) => call.params._meta === undefined), "the plugin's own reads name no community");
});

test("agents in a community Black 4 records for a business get the customer-community instructions", async (t) => {
  const app = await start(t);
  const entry = app.instructions.find((item) => item.id === "customer-community");
  assert.ok(entry, "registers customer-community instructions");
  assert.equal(entry.text, CUSTOMER_COMMUNITY_INSTRUCTIONS);
  assert.match(entry.text, /as you would an Admin of that business/);
  assert.equal(entry.when({ relay: "wss://meadowlark.communities.buzz.xyz" }), true);
  assert.equal(entry.when({ relay: "wss://larkfield.communities.buzz.xyz/" }), true);
  assert.equal(entry.when({ relay: "wss://black4.communities.buzz.xyz" }), false, "Black 4's own community is staff's");
  assert.equal(entry.when({ relay: "wss://elsewhere.communities.buzz.xyz" }), false, "a community no business records");
  assert.equal(entry.when({}), false);
});

test("with no customer communities on record, no agent gets them", async (t) => {
  const app = await start(t, { businesses: [IN_BLACK4, NO_COMMUNITY] });
  const entry = app.instructions.find((item) => item.id === "customer-community");
  assert.equal(entry.when({ relay: "wss://meadowlark.communities.buzz.xyz" }), false);
});
