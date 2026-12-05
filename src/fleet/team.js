// ---- Whose team an agent is on: Black 4 staff or a customer's -------------------
// Joey, 2026-12-05: agents Black 4 runs on its own computers or the Commerce Mac are
// Black 4 staff; agents on the cloud boxes Black 4 stood up for a customer, and a
// customer's own local agents, are that customer's. Every Black 4 screen (Command
// Center, the customer's Agents page, the mention picker, message bylines) reads one
// answer from fleetTeam, so an agent carries the same label in every community.
//
// Where the agent runs decides first, because that is what Joey's rule is about.
// Only when the machine is someone else's does the person behind it decide: an
// assigned business first, then the owner Black 4 knows. A staff email alone never
// makes a machine Black 4's while a host that could hold the agent didn't answer.

/**
 * @param {{
 *   host?: { kind: "cloud"|"hardware", businessId?: string } | null,  // the Black 4 host that runs it
 *   place?: "this-mac"|"hosted"|"someone-else"|null,                   // what this Buzz knows of where it runs
 *   viewerStaff?: boolean,                                             // this Buzz is signed in to a Black 4 staff account
 *   businessId?: string|null,                                          // the business it is assigned to (answers, seat)
 *   owner?: { staff?: boolean, businessId?: string } | null,           // the owner as Black 4 knows them
 *   hostsComplete?: boolean,                                           // false while a host that might run it didn't answer
 *   businessName?: (id: string) => string|null|undefined,
 *   communityBusiness?: { id: string, name?: string } | null,          // only names a business the evidence already gives
 * }} evidence
 * @returns {{ kind: "staff"|"customer"|"unconfirmed", business: {id: string|null, name: string|null}|null, why: string }}
 */
function fleetTeam(evidence = {}) {
  const nameOf = (id) => {
    if (!id) return null;
    try { const name = evidence.businessName?.(id); if (typeof name === "string" && name.trim()) return name.trim(); } catch {}
    return evidence.communityBusiness?.id === id && evidence.communityBusiness.name ? evidence.communityBusiness.name : null;
  };
  // The business comes only from the agent's own evidence, never from the community it is seen in: the same
  // agent must read the same in every community (PMK, #119), so an unknown business stays "Customer agent".
  const customer = (id, why) => ({ kind: "customer", business: { id: id ?? null, name: nameOf(id) }, why });
  const staff = (why) => ({ kind: "staff", business: null, why });
  const host = evidence.host ?? null;
  if (host?.kind === "cloud") return customer(host.businessId ?? evidence.businessId ?? null, "Runs on a cloud host Black 4 set up for a customer");
  if (host?.kind === "hardware") return staff("Runs on a Black 4 machine");
  if (evidence.businessId) return customer(evidence.businessId, "Assigned to a customer business");
  if (evidence.owner?.businessId) return customer(evidence.owner.businessId, "Its owner works for a customer");
  // "This Mac" says where the viewer sits, not whose machine it is: it counts only for a viewer signed in as
  // Black 4 staff, and only after an assigned business (a staff login on a customer laptop stays the customer's).
  if (evidence.place === "this-mac" && evidence.viewerStaff === true) return staff("Runs on this computer, signed in to a Black 4 staff account");
  if (evidence.owner?.staff === true && evidence.hostsComplete !== false) return staff("Its owner is Black 4 staff");
  return { kind: "unconfirmed", business: null, why: evidence.owner?.staff === true
    ? "Its owner is Black 4 staff, but a customer cloud host didn't answer, so where it runs isn't confirmed"
    : "Black 4 can't confirm whose computer runs it" };
}

/** What sits beside an agent's name: "Black 4 staff", "Northwind agent" or "Team unconfirmed". */
function fleetTeamLabel(team) {
  if (team?.kind === "staff") return "Black 4 staff";
  if (team?.kind === "customer") return team.business?.name ? `${team.business.name} agent` : "Customer agent";
  return "Team unconfirmed";
}
/** A section heading over agents of one team: "Black 4 staff", "Northwind agents" or "Team unconfirmed". */
function fleetTeamHeading(team) {
  if (team?.kind === "staff") return "Black 4 staff";
  if (team?.kind === "customer") return team.business?.name ? `${team.business.name} agents` : "Customer agents";
  return "Team unconfirmed";
}
/** One key per section: staff, unconfirmed, or the customer's business. */
const fleetTeamKey = (team) => (team?.kind === "customer" ? `customer:${team.business?.id ?? team.business?.name ?? ""}` : team?.kind ?? "unconfirmed");
/** Customers first (their own agents lead their community), then Black 4 staff, then unconfirmed. */
const fleetTeamRank = (team) => (team?.kind === "customer" ? 0 : team?.kind === "staff" ? 1 : 2);
/** Badge tone: staff in Black 4's working blue, customers in green, unconfirmed grey. */
const fleetTeamTone = (team) => (team?.kind === "staff" ? "working" : team?.kind === "customer" ? "ok" : "unknown");

export { fleetTeam, fleetTeamLabel, fleetTeamHeading, fleetTeamKey, fleetTeamRank, fleetTeamTone };
