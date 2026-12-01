import test from "node:test";
import assert from "node:assert/strict";
import { accessWords, accessRequest, ACCESS_REQUESTS_URL } from "../plugins/black4/plugin.js";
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

test("no access: each answer reads as one plain next step", () => {
  assert.match(accessWords({ status: "requested", businesses: [{ name: "Fictional Co" }] }), /^Asked\. An Admin at Fictional Co sees your request/);
  assert.match(accessWords({ status: "no_business" }), /isn't connected to a Black 4 business yet/);
  assert.match(accessWords({ status: "already_member", businesses: [{ name: "Fictional Co" }] }), /already have access to Fictional Co/);
  assert.match(accessWords({ requests: [{ name: "Fictional Co", status: "invited" }] }), /Fictional Co invited you\. Accept the invite in your email/);
  assert.match(accessWords({ requests: [{ name: "Fictional Co", status: "pending" }] }), /^Asked\./);
  assert.match(accessWords({ requests: [{ name: "Fictional Co", status: "declined" }] }), /didn't add you/);
  assert.equal(accessWords({ requests: [] }), null);
  assert.equal(accessWords(null), null);
});
