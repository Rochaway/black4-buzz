import test from "node:test";
import assert from "node:assert/strict";
import {
  acceptAssignedCloudAgent,
  fetchAgentAssignments,
  hardwareProvider,
  normalizeAgentHost,
} from "../plugins/black4/plugin.js";

test("normalizeAgentHost preserves granular capabilities from Platform Control", () => {
  const host = normalizeAgentHost({
    hostId: "meadowlark",
    label: "Meadowlark Cloud",
    kind: "cloud",
    transport: "vpc_proxy",
    businessId: "biz-meadowlark",
    businessName: "Meadowlark Co",
    communityHost: "meadowlark.communities.buzz.xyz",
    canManage: true,
    capabilities: {
      canUse: true,
      canBuildSelf: true,
      canAssign: false,
      canPublishTeam: false,
      canManagePool: false,
    },
  });
  assert.equal(host.id, "meadowlark");
  assert.deepEqual(host.capabilities, {
    canUse: true,
    canBuildSelf: true,
    canAssign: false,
    canPublishTeam: false,
    canManagePool: false,
  });
});

test("fetchAgentAssignments queries /v1/agent-hosts/assignments with Bearer token", async () => {
  const calls = [];
  const rows = await fetchAgentAssignments({
    apiOrigin: "https://api.black4.ai",
    session: { accessToken: async () => "tok-123" },
    request: async (req) => {
      calls.push(req);
      return {
        status: 200,
        body: JSON.stringify({
          assignments: [{ assignmentId: "caa_12345678", hostId: "meadowlark", name: "Sam Assistant" }],
        }),
      };
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.black4.ai/v1/agent-hosts/assignments?status=pending");
  assert.equal(calls[0].headers.authorization, "Bearer tok-123");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].assignmentId, "caa_12345678");
});

test("acceptAssignedCloudAgent creates the cloud agent under the user's Buzz identity and posts accept", async () => {
  const createdCalls = [];
  const httpCalls = [];
  const pubkey = "a".repeat(64);
  const result = await acceptAssignedCloudAgent({
    apiOrigin: "https://api.black4.ai",
    session: { accessToken: async () => "tok-sam" },
    agents: {
      types: () => [{ key: "ai.black4/cloud-meadowlark", id: "cloud-meadowlark" }],
      create: async (opts) => {
        createdCalls.push(opts);
        return { pubkey };
      },
    },
    request: async (req) => {
      httpCalls.push(req);
      return { status: 200, body: JSON.stringify({ assignment: { status: "accepted", agentPubkey: pubkey } }) };
    },
    assignment: {
      assignmentId: "caa_assign1234",
      hostId: "meadowlark",
      name: "Sam Assistant",
      harness: "claude",
      model: "claude-sonnet-4-5",
      effort: "medium",
      instructions: "Help Sam prepare quotes.",
      billingMode: "business_pool",
      respondTo: "owner-only",
      dmRespondTo: "owner-only",
    },
  });
  assert.equal(result.pubkey, pubkey);
  assert.equal(createdCalls.length, 1);
  assert.equal(createdCalls[0].type, "ai.black4/cloud-meadowlark");
  assert.equal(createdCalls[0].name, "Sam Assistant");
  assert.equal(createdCalls[0].config.assignmentId, "caa_assign1234");
  assert.equal(createdCalls[0].config.billingAccount, "business-pool");
  assert.equal(createdCalls[0].config.pays, "key");
  assert.equal(httpCalls.length, 1);
  assert.equal(httpCalls[0].url, "https://api.black4.ai/v1/agent-hosts/meadowlark/assignments/caa_assign1234/accept");
  assert.deepEqual(JSON.parse(httpCalls[0].body), { agentPubkey: pubkey });
});

test("hardwareProvider forwards assignmentId at the top level on provision and activate", async () => {
  const payloads = [];
  const pubkey = "b".repeat(64);
  const hosts = [{ id: "meadowlark", label: "Meadowlark Cloud", kind: "cloud", transport: "vpc_proxy", businessId: "biz-meadowlark" }];
  const provider = hardwareProvider(
    async (_machine, payload) => {
      payloads.push(payload);
      return { ok: true, pubkey };
    },
    () => "req-1",
    undefined,
    hosts,
  );
  await provider.provision({
    name: "Sam Assistant",
    community: "wss://meadowlark.communities.buzz.xyz",
    config: { machine: "meadowlark", assignmentId: "caa_assign1234", harness: "claude", billingAccount: "business-pool", pays: "key" },
  });
  await provider.activate({
    pubkey,
    community: "wss://meadowlark.communities.buzz.xyz",
    auth: ["auth", "1".repeat(64), "0", "f".repeat(128)],
    config: { machine: "meadowlark", assignmentId: "caa_assign1234", harness: "claude", billingAccount: "business-pool", pays: "key" },
  });
  assert.equal(payloads[0].op, "provision");
  assert.equal(payloads[0].assignmentId, "caa_assign1234");
  assert.equal("assignmentId" in payloads[0].config, false);
  assert.equal(payloads[1].op, "activate");
  assert.equal(payloads[1].assignmentId, "caa_assign1234");
  assert.equal("assignmentId" in payloads[1].config, false);
});
