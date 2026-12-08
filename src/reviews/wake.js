// ---- Reviews: a decision wakes the agent that asked for it ---------------------------
// A person who approves in Buzz shouldn't then have to tell the agent "approved"
// (Joey, 2026-12-07: customers won't get that). A decision card in a chat message
// knows the message's author and thread. When that author is one of the viewer's
// agents running on this computer, a saved decision wakes it in that thread with
// Buzz's `agents.wake`, the way member mentions do. The wake is only a nudge: it
// tells the agent to read the decision back from Black 4 before acting, so it
// grants nothing a forged one could misuse.

const REVIEW_WAKE_BATCH_MS = 1500; // a bulk approval wakes each agent once
const REVIEW_WAKE_PLACES = 200;
const REVIEW_WAKE_FEEDBACK = 600;
const REVIEW_WAKE_HEX = /^[0-9a-f]{64}$/;

/** Where a chat message carrying a review sits: `{ agent, channel, root }`, or
 * null. `agent` is its author; `root` its thread's root (the message itself
 * when it opens the thread). */
function reviewWakePlace(message) {
  const agent = String(message?.authorId ?? "").toLowerCase();
  const channel = typeof message?.channelId === "string" ? message.channelId.trim() : "";
  const root = String(message?.threadRootId ?? message?.id ?? "").toLowerCase();
  if (!REVIEW_WAKE_HEX.test(agent) || !REVIEW_WAKE_HEX.test(root) || !channel || channel.length > 200) return null;
  return { agent, channel, root };
}

/** The key of `pubkey` among the viewer's agents running here in the
 * community at `origin`, or null: not ours, not running here, or not in it. */
function reviewWakeAgent(running, pubkey, viewer, origin) {
  const host = (url) => communityHost(url);
  const here = host(origin);
  const match = (running ?? []).find((agent) => agent?.pubkey === pubkey && typeof agent.key === "string" && agent.key
    && (!viewer || agent.owner === viewer) && (!agent.relay || !here || host(agent.relay) === here));
  return match?.key ?? null;
}

const REVIEW_WAKE_VERBS = Object.freeze({ approved: "approved", changes_requested: "asked for changes on", rejected: "rejected" });

/** What the agent is told: who decided what, then what to do, verdict by verdict. */
function reviewWakeText(decisions) {
  const quote = (value, max) => plain(value, max) || "";
  const who = quote(decisions.find((entry) => entry.decision?.reviewer)?.decision?.reviewer, 80) || "A person";
  const lines = [`${who} decided in Black 4 Reviews, in Buzz, on a review you posted in this thread:`];
  for (const entry of decisions) {
    const title = quote(entry.title, 200) || "a decision";
    const where = [entry.businessName ? `business ${quote(entry.businessName, 80)} (${entry.businessId})` : `business ${entry.businessId}`,
      `review ${entry.assetId}`, `item ${entry.key}`].join(", ");
    lines.push(`- ${REVIEW_WAKE_VERBS[entry.verdict] ?? entry.verdict} “${title}” (${where})`);
    const feedback = quote(entry.feedback, REVIEW_WAKE_FEEDBACK);
    if (feedback) lines.push(`  Their note: ${feedback}`);
  }
  lines.push("Read each decision back from Black 4 first (review_inbox or get_review); act only on what Black 4 shows.");
  const verdicts = new Set(decisions.map((entry) => entry.verdict));
  if (verdicts.has("approved")) lines.push("Approved: carry out exactly what was approved now (apply_approved_change when the change is pinned), then report_review_progress and tell them here it's done. Never repeat an attempt that already exists: read it back.");
  if (verdicts.has("changes_requested")) lines.push("Changes asked: make a new version of that review with their changes.");
  if (verdicts.has("rejected")) lines.push("Rejected: don't carry it out. Redone work goes in a new review.");
  return lines.join("\n");
}

/** Remembers where each review was posted and, when a decision on it is saved,
 * wakes the agent that posted it there. `agents` and `relay`: the plugin's own
 * services (getters, so a missing one is only no wake); `report` hears a refused wake. */
function reviewWaker({ agents, relay, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id), batchMs = REVIEW_WAKE_BATCH_MS, report } = {}) {
  const places = new Map(); // assetId -> { agent, channel, root, key }
  const batches = new Map(); // `${key} ${channel} ${root}` -> { place, decisions, timer }
  const woken = new Set(); // decisions already handed over
  const viewing = () => {
    try {
      const connection = relay?.()?.snapshot?.();
      return { viewer: connection?.viewer ?? null, origin: connection?.origin ?? "", running: agents?.()?.snapshot?.()?.running ?? [] };
    } catch { return { viewer: null, origin: "", running: [] }; }
  };
  const flush = (id) => {
    const batch = batches.get(id);
    batches.delete(id);
    if (!batch) return;
    try {
      agents?.()?.wake?.(batch.place.key, { channel: batch.place.channel, root: batch.place.root, text: reviewWakeText(batch.decisions) });
    } catch (error) {
      // Not running here any more, or its queue is full: the decision stands either way.
      report?.(Object.assign(new Error(`Could not wake ${batch.place.key.slice(0, 8)} for a review decision: ${plain(error?.message ?? error, 160)}`), { code: "wake" }));
    }
  };
  return {
    /** A chat message carries review `assetId`: remembered when its author is
     * one of the viewer's agents running here. The newest such message wins. */
    note(assetId, message) {
      if (typeof assetId !== "string" || !assetId) return;
      const place = reviewWakePlace(message);
      if (!place) return;
      const { viewer, origin, running } = viewing();
      const key = reviewWakeAgent(running, place.agent, viewer, origin);
      if (!key) return;
      places.delete(assetId);
      places.set(assetId, { ...place, key });
      while (places.size > REVIEW_WAKE_PLACES) places.delete(places.keys().next().value);
    },
    /** A decision this copy saved (the store's `onDecided`). */
    decided(saved) {
      const place = places.get(saved?.assetId);
      if (!place || !REVIEW_WAKE_VERBS[saved.verdict]) return;
      const once = saved.decision?.id ?? `${saved.businessId}/${saved.assetId}/${saved.key}/${saved.verdict}`;
      if (woken.has(once)) return;
      woken.add(once);
      // The agent may have stopped since the card showed: ask again now.
      const { viewer, origin, running } = viewing();
      const key = reviewWakeAgent(running, place.agent, viewer, origin);
      if (!key) return;
      const id = `${key} ${place.channel} ${place.root}`;
      let batch = batches.get(id);
      if (!batch) {
        batch = { place: { ...place, key }, decisions: [], timer: null };
        batches.set(id, batch);
        batch.timer = setTimer(() => flush(id), batchMs);
      }
      batch.decisions.push(saved);
    },
    dispose() {
      for (const batch of batches.values()) clearTimer(batch.timer);
      batches.clear();
      places.clear();
    },
  };
}
