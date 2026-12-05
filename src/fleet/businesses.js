/** Unwrap an MCP tools/call result, including a refusal. */
function fleetAnswer(result) {
  if (result && typeof result === "object" && !("content" in result) && !("structuredContent" in result) && !("isError" in result)) return result;
  const text = (result?.content ?? []).filter((part) => part?.type === "text").map((part) => part.text).join("\n");
  let body;
  try { body = text ? JSON.parse(text) : undefined; } catch { body = undefined; }
  if (result?.isError) {
    const error = result.structuredContent?.error ?? body?.error;
    throw Object.assign(new Error((typeof error === "string" ? error : error?.message) || text || "Black 4 refused the request."), { serverCode: typeof error === "object" ? error?.code : undefined });
  }
  return result?.structuredContent?.data ?? body;
}
/** A date string, or seconds or milliseconds since the epoch, as milliseconds; null otherwise. */

const fleetHost = (value) => { try { return new URL(String(value ?? "").replace(/^relay:/, "")).host.toLowerCase(); } catch { return ""; } };

function fleetBusinesses(data) {
  const byHost = new Map();
  for (const row of data?.businesses ?? []) {
    if (typeof row?.businessId !== "string" || row.status === "retired") continue;
    const host = fleetHost(row.buzzCommunity?.communityId ?? row.buzzCommunity?.host);
    if (!host) continue;
    byHost.set(host, byHost.has(host) ? null : { id: row.businessId, name: typeof row.name === "string" && row.name.trim() ? row.name.trim() : row.businessId });
  }
  for (const [host, business] of byHost) if (!business) byHost.delete(host);
  return byHost;
}
/** list_businesses as businessId -> name, to name a customer's agents. */
function fleetBusinessNames(data) {
  const names = new Map();
  for (const row of data?.businesses ?? []) {
    if (typeof row?.businessId !== "string") continue;
    names.set(row.businessId, typeof row.name === "string" && row.name.trim() ? row.name.trim() : row.businessId);
  }
  return names;
}
/** One agentctl `list` row as the model's host agent. `heartbeat` is minutes between wakes, never a
 * time: a last turn comes only from a field that is one. `respondTo` is an audience, not a relay. */
export { fleetBusinesses, fleetBusinessNames };
