import test from "node:test";
import assert from "node:assert/strict";
import { accessWords, accessAsked, accessRequest, ACCESS_REQUESTS_URL } from "../plugins/black4/plugin.js";
import { fakeAuthKit, fakeMcp, https, freshPlugin } from "./fakes.mjs";
const { createSession, createMcp, memoryStore } = await freshPlugin();

test("no access: the MCP's no_black4_access is its own code, not a sign-in error", async () => {
  const authkit = fakeAuthKit();
  const mcp = fakeMcp(authkit);
  const net = https({ authkit, mcp });
  const store = memoryStore();
  await store.save(authkit.issue().refresh_token);
  const session = createSession({ request: net.request, store });
  await session.restore();
  mcp.noAccess = true;
  await assert.rejects(createMcp({ request: net.request, session }).initialize(), (error) => error.code === "no_access");
});

test("no access: asking posts the community and this Buzz's key; reading sends the community only", async () => {
  const calls = [];
  const request = async (input) => { calls.push(input); return { status: 200, headers: {}, body: JSON.stringify({ email: "p@example.test", status: "requested", businesses: [{ name: "Fictional Co" }] }) }; };
  const key = "b".repeat(64);
  await accessRequest({ request, token: "t", community: "wss://x.example/", pubkey: key, ask: true });
  await accessRequest({ request, token: "t", community: "wss://x.example/", pubkey: "not-a-key", ask: true });
  await accessRequest({ request, token: "t", community: "wss://x.example/" });
  assert.deepEqual(calls.map((call) => [call.method, call.url, call.body && JSON.parse(call.body), call.headers.authorization]), [
    ["POST", ACCESS_REQUESTS_URL, { community: "wss://x.example/", pubkey: key }, "Bearer t"],
    ["POST", ACCESS_REQUESTS_URL, { community: "wss://x.example/" }, "Bearer t"],
    ["GET", `${ACCESS_REQUESTS_URL}?community=wss%3A%2F%2Fx.example%2F`, undefined, "Bearer t"],
  ]);
  const refused = async () => ({ status: 429, headers: {}, body: JSON.stringify({ error: "rate_limited", message: "Try again in a minute." }) });
  await assert.rejects(accessRequest({ request: refused, token: "t", community: "c", ask: true }), /Try again in a minute/);
});

test("no access: each answer reads as one plain next step, in Platform Control's shapes", () => {
  // POST /api/v1/access-requests: { email, status, businesses: [{ name, status: requested|already_member|invited }] }
  assert.match(accessWords({ status: "requested", businesses: [{ name: "Fictional Co", status: "requested" }] }), /^Asked\. An Admin at Fictional Co sees your request/);
  assert.match(accessWords({ status: "requested", businesses: [{ name: "Fictional Co", status: "invited" }] }), /Fictional Co invited you\. Accept the invite in your email/);
  assert.match(accessWords({ status: "already_member", businesses: [{ name: "Fictional Co", status: "already_member" }] }), /already have access to Fictional Co/);
  assert.match(accessWords({ status: "no_business", businesses: [] }), /isn't connected to a Black 4 business yet/);
  // GET: { email, requests: [{ business, status: none|pending|invited|declined|member }] }
  assert.match(accessWords({ requests: [{ business: "Fictional Co", status: "pending" }] }), /^Asked\. An Admin at Fictional Co/);
  assert.match(accessWords({ requests: [{ business: "Fictional Co", status: "declined" }] }), /Fictional Co didn't add you/);
  assert.match(accessWords({ requests: [{ business: "Fictional Co", status: "member" }] }), /already have access to Fictional Co/);
  assert.equal(accessWords({ requests: [{ business: "Fictional Co", status: "none" }] }), null);
  // Names come only with a request of the caller's own; else the community's name stands in.
  assert.match(accessWords({ status: "requested", communityName: "Fictional", businesses: [{ status: "requested" }] }), /^Asked\. An Admin at the company behind Fictional sees your request/);
  assert.match(accessWords({ status: "requested", businesses: [{ status: "requested" }] }), /^Asked\. An Admin at your company/);
  assert.equal(accessWords({ requests: [] }), null);
  assert.equal(accessWords(null), null);
  assert.equal(accessAsked({ requests: [{ business: "Fictional Co", status: "none" }] }), false);
  assert.equal(accessAsked({ requests: [{ business: "Fictional Co", status: "declined" }] }), false);
  assert.equal(accessAsked({ requests: [{ business: "Fictional Co", status: "pending" }] }), true);
  assert.equal(accessAsked({ status: "requested", businesses: [{ name: "Fictional Co", status: "requested" }] }), true);
});

test("finish setup: a saved invite becomes Buzz's join link, and the community check compares hosts", async () => {
  const { joinLinkOf, joinPageOf, inCommunity } = await import("../plugins/black4/plugin.js");
  assert.equal(joinPageOf("https://fictional.communities.buzz.xyz/invite/abc"), "https://fictional.communities.buzz.xyz/invite/abc");
  assert.equal(joinPageOf("buzz://join?relay=wss%3A%2F%2Fx.example%2F&code=c"), "https://x.example/invite/c");
  for (const bad of ["http://x.example/invite/abc", "https://x.example/other/abc", "buzz://join?relay=ws%3A%2F%2Fx.example%2F&code=c", "", null]) assert.equal(joinPageOf(bad), null, String(bad));
  assert.equal(joinLinkOf("https://fictional.communities.buzz.xyz/invite/abc"), "buzz://join?relay=wss%3A%2F%2Ffictional.communities.buzz.xyz%2F&code=abc");
  assert.equal(joinLinkOf("buzz://join?relay=wss%3A%2F%2Fx.example%2F&code=c"), "buzz://join?relay=wss%3A%2F%2Fx.example%2F&code=c");
  for (const bad of ["http://x.example/invite/abc", "https://x.example/other/abc", "https://x.example/invite/abc?x=1", "", null]) assert.equal(joinLinkOf(bad), null, String(bad));
  assert.equal(inCommunity("wss://Fictional.communities.buzz.xyz/", "relay:wss://fictional.communities.buzz.xyz/"), true);
  assert.equal(inCommunity("wss://other.example/", "relay:wss://fictional.communities.buzz.xyz/"), false);
  assert.equal(inCommunity("", "relay:wss://fictional.communities.buzz.xyz/"), false);
});
