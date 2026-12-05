// ---- Roadmap: embedded inside Black 4 Core (ai.black4) ----
const { applyRoadmap } = (() => {
let PLUGIN = "ai.black4";
const PANEL = "black4-roadmap";
const BLACK4_ORIGIN = "https://black4.communities.buzz.xyz";
const BLACK4_ROADMAP = "3fb2f992-82af-471b-9326-8c3500648b3e";
const COLUMNS = [
  { id: "now", label: "Now", glyph: "circleDot" },
  { id: "next", label: "Next", glyph: "arrowRight" },
  { id: "later", label: "Later", glyph: "clock" },
  { id: "done", label: "Done", glyph: "circleCheck" },
];
const FEEDBACK_KINDS = [
  { id: "bug", label: "Bug" },
  { id: "feature", label: "Feature" },
  { id: "connector", label: "Connector" },
];
const FEEDBACK_IMPACTS = [
  { id: "blocking", label: "Blocking" },
  { id: "annoying", label: "Annoying" },
  { id: "idea", label: "Idea" },
];
const STAFF_FILTERS = [
  { value: "all", label: "All" },
  { value: "work", label: "With chat" },
  { value: "requested", label: "Requested" },
  { value: "needs_title", label: "Needs title" },
];
const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "when", "into", "have", "has", "was", "are",
  "not", "but", "you", "your", "our", "can", "cant", "could", "should", "would", "will", "just",
  "more", "some", "also", "then", "than", "them", "they", "their", "what", "which", "about", "after",
  "before", "still", "only", "been", "does", "dont", "cant", "black", "roadmap", "feedback",
]);
const BEGIN = "<!-- black4.roadmap v1 -->";
const END = "<!-- /black4.roadmap -->";
const ENTRY = "<!-- roadmap-card ";
const HEX = /^[0-9a-f]{64}$/;
const CARD_ID = /^(?:[0-9a-f]{64}|[0-9a-f-]{36})$/;
const CHANNEL = /^[a-zA-Z0-9_-]{1,128}$/;
const POST_KINDS = [9, 40002];
const PRIVATE_TITLE = "Idea from a private chat";
const errorText = (error) => error instanceof Error ? error.message : String(error);
const columnName = (id) => COLUMNS.find((column) => column.id === id)?.label;
const kindLabel = (id) => FEEDBACK_KINDS.find((item) => item.id === id)?.label ?? "Feature";
const impactLabel = (id) => FEEDBACK_IMPACTS.find((item) => item.id === id)?.label ?? "Annoying";
const tag = (event, key) => event.tags.find(([name]) => name === key)?.[1];
const messageChannel = (event) => {
  const tags = event.tags.filter(([name]) => name === "h");
  return tags.length === 1 && typeof tags[0][1] === "string" && CHANNEL.test(tags[0][1]) ? tags[0][1] : undefined;
};
const linked = (value) => value && typeof value.channel === "string" && CHANNEL.test(value.channel) && HEX.test(value.id)
  && (!value.root || HEX.test(value.root));
const messageLink = ({ channel, id, root }) => `buzz://message?${new URLSearchParams({
  channel, id, ...(root && { thread: root }),
})}`;
const cleanTitle = (value) => value.trim().replace(/\s+/g, " ").slice(0, 160).trimEnd().toWellFormed();
const lookupText = (value) => value.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");

function parseFeedbackDraft(content) {
  const raw = String(content ?? "").slice(0, 4096).trim();
  const match = raw.match(/^Black 4 feedback draft\r?\n([^\r\n]+)\r?\n([\s\S]+)$/);
  if (!match) return null;
  const title = cleanTitle(match[1]);
  let rest = match[2].replace(/^\r?\n/, "");
  let kind = "feature";
  let impact = "annoying";
  for (let i = 0; i < 2; i++) {
    const kindMatch = rest.match(/^(?:Category|Kind|Type)\s*:\s*(bug|feature|connector)\r?\n+/i);
    if (kindMatch) { kind = kindMatch[1].toLowerCase(); rest = rest.slice(kindMatch[0].length); continue; }
    const impactMatch = rest.match(/^(?:Impact|Severity|Priority)\s*:\s*(blocking|annoying|idea)\r?\n+/i);
    if (impactMatch) { impact = impactMatch[1].toLowerCase(); rest = rest.slice(impactMatch[0].length); continue; }
    break;
  }
  const details = cleanDetails(rest);
  if (!title || !details) return null;
  return { title, details, kind, impact };
}

function similarityTerms(value) {
  return [...new Set(
    lookupText(value).replace(/[^a-z0-9\s]+/g, " ").split(" ")
      .filter((term) => term.length >= 3 && !STOP_WORDS.has(term)),
  )];
}

function findSimilarCards(cards, title, details = "", limit = 3) {
  if (!Array.isArray(cards) || !cards.length) return [];
  const normTitle = lookupText(title ?? "");
  const titleTerms = similarityTerms(title ?? "");
  const detailTerms = similarityTerms(details ?? "").slice(0, 16);
  const terms = [...new Set([...titleTerms, ...detailTerms])];
  if (!normTitle && !terms.length) return [];
  return cards.flatMap((card) => {
    const cardTitle = lookupText(card.title);
    const cardText = `${cardTitle} ${lookupText(card.details ?? "")}`;
    let score = 0;
    if (normTitle.length >= 4 && (cardTitle === normTitle || cardTitle.includes(normTitle) || normTitle.includes(cardTitle))) score += 6;
    for (const term of titleTerms) {
      if (cardTitle.includes(term)) score += 2.5;
      else if (cardText.includes(term)) score += 1;
    }
    for (const term of detailTerms) {
      if (titleTerms.includes(term)) continue;
      if (cardTitle.includes(term)) score += 1.5;
      else if (cardText.includes(term)) score += 0.5;
    }
    return score >= 2 ? [{ card, score }] : [];
  }).sort((a, b) => b.score - a.score || (b.card.upvotes ?? 0) - (a.card.upvotes ?? 0)).slice(0, limit).map(({ card }) => card);
}

async function hashPublicCardId(rawId) {
  if (!globalThis.crypto?.subtle) return null;
  const bytes = new TextEncoder().encode(`black4-product-roadmap-card:v1\0${rawId}`);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function formatShortDate(iso) {
  if (!iso) return "";
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return "";
  }
}

function hasNamedTitle(card) {
  return !card.privateSource || card.title !== PRIVATE_TITLE;
}

function sameTitle(first, second) {
  return hasNamedTitle(first) && hasNamedTitle(second) && lookupText(first.title) === lookupText(second.title);
}

function searchCards(cards, query, column) {
  const normalized = lookupText(query);
  if (CARD_ID.test(normalized)) {
    const exact = cards.find((card) => card.id === normalized && (!column || card.column === column));
    return exact ? [exact] : [];
  }
  const terms = normalized.split(" ").filter(Boolean);
  return cards.flatMap((card) => {
    if (column && card.column !== column) return [];
    if (!normalized) return [{ card, rank: 0 }];
    const title = lookupText(card.title);
    if (title === normalized) return [{ card, rank: 0 }];
    if (terms.every((term) => title.includes(term))) return [{ card, rank: 1 }];
    const text = `${title} ${lookupText(card.details)}`;
    return terms.every((term) => text.includes(term)) ? [{ card, rank: 2 }] : [];
  }).sort((a, b) => a.rank - b.rank).map(({ card }) => card);
}

const cleanDetails = (value) => value.replace(/\r\n?/g, "\n").trim().slice(0, 1600).trimEnd().toWellFormed();
const escape = (value) => value.replace(/[\\`*_{}[\]<>#!|~]/g, "\\$&");
const formatDetails = (details) => details.split(/\r?\n/).map((line) => `> ${escape(line)}`).join("\n");

function renderBoard(cards) {
  const groups = COLUMNS.map(({ id, label }) => [
    `### ${label}`,
    ...cards.filter((card) => card.column === id).map((card) => {
      const links = [
        card.source && `[Source](${messageLink(card.source)})`,
        card.work && `[Work chat](${messageLink(card.work)})`,
      ].filter(Boolean);
      // '-' is legal unescaped in URLs but not inside an HTML comment pair.
      const record = encodeURIComponent(JSON.stringify(card)).replaceAll("-", "%2D");
      return [
        `- ${escape(card.title)}${links.length ? ` · ${links.join(" · ")}` : ""}`,
        card.details && `\n${formatDetails(card.details)}`,
        `\n${ENTRY}${record} -->`,
      ].filter(Boolean).join("\n");
    }),
  ].join("\n\n"));
  return [BEGIN, "## Roadmap", ...groups, END].join("\n\n");
}

function parseBoard(content) {
  const first = content.indexOf(BEGIN);
  const last = content.indexOf(END);
  if (first === -1 && last === -1) return {
    cards: [],
    write: (cards) => `${content}${content ? "\n\n" : ""}${renderBoard(cards)}\n`,
  };
  const invalid = () => new Error("The Roadmap section in Canvas was changed manually. Restore its last valid version in Canvas History.");
  if (first === -1 || last < first || content.indexOf(BEGIN, first + 1) !== -1
    || content.indexOf(END, last + 1) !== -1) throw invalid();
  const section = content.slice(first, last + END.length);
  const cards = [];
  const seen = new Set();
  for (const line of section.split("\n").filter((line) => line.startsWith(ENTRY))) {
    let card;
    try {
      if (!line.endsWith(" -->")) throw invalid();
      card = JSON.parse(decodeURIComponent(line.slice(ENTRY.length, -4)));
    } catch {
      throw invalid();
    }
    if (!card || !CARD_ID.test(card.id) || seen.has(card.id) || !columnName(card.column)
      || typeof card.title !== "string" || !card.title || cleanTitle(card.title) !== card.title
      || typeof card.details !== "string" || cleanDetails(card.details) !== card.details
      || (card.source && !linked(card.source)) || (card.work && !linked(card.work))
      || (card.command && !HEX.test(card.command)) || (card.privateSource && card.privateSource !== true)) throw invalid();
    seen.add(card.id);
    cards.push(card);
  }
  if (renderBoard(cards) !== section) throw invalid();
  return {
    cards,
    write: (items) => content.slice(0, first) + renderBoard(items) + content.slice(last + END.length),
  };
}

function commandOf(event) {
  if (event.kind !== 9 || !HEX.test(event.id) || !messageChannel(event) || event.content.length > 1700) return null;
  const hasMention = event.tags.some(([type, id]) => type === "p" && HEX.test(id));
  const command = event.content.trim().match(
    /^(?:(@[^\r\n]{1,160}?(?:[,:]\s*|\s+)))?(?:please\s+)?(?:add|save|put)\s+(?:that|this|it)\s+to\s+(?:the\s+)?roadmap(?:\s*[:—]\s*([^\r\n]+))?[.!?]?$/i,
  );
  if (!command || (command[1] && !hasMention)) return null;
  return { title: command[2] ? cleanTitle(command[2]) : undefined };
}

function threadRefs(event) {
  const refs = event.tags.filter(([name, id]) => name === "e" && HEX.test(id));
  const markedRoot = refs.find((ref) => ref[3] === "root")?.[1];
  const markedParent = refs.find((ref) => ref[3] === "reply")?.[1];
  if (markedRoot || markedParent) return { root: markedRoot || markedParent, parent: markedParent || markedRoot };
  const unmarked = refs.filter((ref) => !ref[3]);
  return { root: unmarked[0]?.[1], parent: unmarked.at(-1)?.[1] };
}

function eventText(event) {
  if (event.kind === 9) return event.content;
  try {
    const content = JSON.parse(event.content)?.content;
    return typeof content === "string" ? content : "";
  } catch {
    return "";
  }
}

function fromText(content) {
  const details = cleanDetails(content);
  const [first, ...rest] = details.split("\n");
  const firstLine = first.replace(/^\s*[>#*\-]+\s+/, "").trim();
  const title = cleanTitle(firstLine) || "Idea from Buzz";
  return { title, details: firstLine.length <= 160 ? rest.join("\n").trim() : details };
}

function readRoadmap(session) {
  const candidates = session.channels.list().channels.filter((item) =>
    item.name.replace(/^#/, "").toLowerCase() === "roadmap" && !item.archived
    && ["stream", "forum"].includes(item.channelType) && !item.metadataPending && !item.metadataCached);
  if (candidates.length > 1) throw new Error("More than one #roadmap channel is visible. Give the others a distinct name.");
  return candidates[0];
}

const writable = (session, channel) => !!session.canvas.available && !!channel
  && ["owner", "admin", "member"].includes(channel.viewerRole)
  && !channel.readOnly && !channel.cached && !channel.archived;

function sourceCanBeShared(session, channel, roadmap) {
  if (channel === roadmap.id) return true;
  const source = session.channels.get?.(channel);
  return !!source && source.visibility === "public" && !source.private && !source.hidden
    && !source.huddle && !source.metadataPending && !source.metadataCached && !source.cached
    && ["stream", "forum"].includes(source.channelType);
}

const sourceOf = (event) => ({ channel: messageChannel(event), id: event.id, root: threadRefs(event).root });
const eventMs = (event) => {
  const ms = Number(tag(event, "ms"));
  return Number.isSafeInteger(ms) && Math.floor(ms / 1000) === event.created_at ? ms : event.created_at * 1000;
};

async function findSource(session, command, signal) {
  const channel = messageChannel(command);
  const { root, parent } = threadRefs(command);
  const filters = [];
  if (parent) filters.push({ kinds: POST_KINDS, ids: [parent], "#h": [channel], limit: 1 });
  if (!parent || parent === root) filters.push({
    kinds: POST_KINDS, "#h": [channel], ...(root ? { "#e": [root] } : { top_level: true }),
    until: command.created_at, limit: 24,
  });
  const events = (await session.readRemote(filters, { signal })).filter((event) =>
    messageChannel(event) === channel && POST_KINDS.includes(event.kind)
    && !commandOf(event) && tag(event, "audience") !== "agents" && eventText(event).trim());
  const chosen = events.find((event) => event.id === parent && parent !== root);
  if (chosen) return chosen;
  return events.filter((event) => eventMs(event) < eventMs(command)
      && threadRefs(event).root === root && event.id !== command.id)
    .sort((a, b) => eventMs(b) - eventMs(a) || a.id.localeCompare(b.id))[0]
    ?? events.find((event) => event.id === parent);
}

function abortablePause(delay, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, delay);
    signal.addEventListener("abort", abort, { once: true });
  });
}

// All callers write objects against the latest Canvas revision. A local queue
// also avoids competing with this device's own unresolved Canvas outbox item.
function createStore(session, active, lifetime) {
  let queue = Promise.resolve();
  const getChannel = () => {
    lifetime.throwIfAborted();
    if (!active()) throw new Error("The Buzz community changed. Open Roadmap again.");
    const roadmap = readRoadmap(session);
    if (!roadmap) throw new Error("Join a channel named #roadmap in this community.");
    return roadmap;
  };
  const assertWrite = (channel) => {
    if (getChannel().id !== channel || !writable(session, session.channels.get?.(channel)))
      throw new Error("You need write access to #roadmap.");
  };
  const readBoard = async () => {
    const channel = getChannel();
    const head = await session.canvas.read(channel.id);
    if (getChannel().id !== channel.id) throw new Error("The roadmap channel changed.");
    return { head, cards: parseBoard(head?.content ?? "").cards };
  };
  const read = async () => (await readBoard()).cards;
  const change = (update, signal = lifetime, preflight) => {
    const channel = getChannel().id;
    const work = queue.then(async () => {
      const bound = AbortSignal.any([signal, lifetime]);
      for (let turn = 0; turn < 4; turn++) {
        bound.throwIfAborted();
        assertWrite(channel);
        const head = await session.canvas.read(channel);
        const board = parseBoard(head?.content ?? "");
        const result = update(board.cards);
        if (result.cards === board.cards) return result.value;
        const sameSecond = head ? (head.created_at + 1) * 1000 - Date.now() : 0;
        if (sameSecond > 2200) throw new Error("The Canvas clock is ahead. Try again in a moment.");
        if (sameSecond > 0) await abortablePause(sameSecond, bound);
        bound.throwIfAborted();
        assertWrite(channel);
        preflight?.();
        try {
          await session.canvas.save(channel, board.write(result.cards), head?.id, { preserveApproval: true });
          return result.value;
        } catch (error) {
          const reason = errorText(error);
          // Only retry proven rejection. Ambiguous delivery stays with Buzz's Outbox.
          if (turn === 3 || (error?.name !== "CanvasConflictError"
            && !reason.startsWith("conflict:") && !reason.startsWith("Please wait a second"))) throw error;
        }
      }
    });
    queue = work.catch(() => {});
    return work;
  };
  const add = ({ title, details, column = "later", source, command, privateSource, feedbackId }, signal, preflight) => {
    const card = { id: feedbackId ?? command ?? source?.id ?? crypto.randomUUID(), title: cleanTitle(title),
      details: cleanDetails(details), column, ...(source && { source }), ...(command && { command }),
      ...(privateSource && { privateSource: true }) };
    if (!card.title || !columnName(card.column)) throw new Error("Enter a title and choose a column.");
    return change((cards) => {
      const existing = cards.find((item) => item.id === card.id
        || (card.source && item.source?.id === card.source.id && item.source.channel === card.source.channel))
        ?? cards.find((item) => sameTitle(item, card));
      return existing ? { cards, value: existing } : { cards: [...cards, card], value: card };
    }, signal, preflight);
  };
  const update = (id, changeCard, signal) => change((cards) => {
    const current = cards.find((card) => card.id === id);
    if (!current) throw new Error("This card is no longer on the roadmap.");
    const next = changeCard(current);
    if (lookupText(current.title) !== lookupText(next.title)
      && cards.some((card) => card.id !== id && sameTitle(card, next)))
      throw new Error("A roadmap card already has that title.");
    return { cards: next === current ? cards : cards.map((card) => card.id === id ? next : card), value: next };
  }, signal);
  const move = (id, targetColumn, beforeId, signal) => change((cards) => {
    if (!columnName(targetColumn)) throw new Error("Choose a valid column.");
    const current = cards.find((card) => card.id === id);
    if (!current) throw new Error("This card is no longer on the roadmap.");
    if (beforeId === id) return { cards, value: current };
    const updated = current.column === targetColumn ? current : { ...current, column: targetColumn };
    const rest = cards.filter((card) => card.id !== id);
    let insertAt = rest.length;
    if (beforeId) {
      const targetIndex = rest.findIndex((card) => card.id === beforeId && card.column === targetColumn);
      if (targetIndex >= 0) insertAt = targetIndex;
    } else {
      let lastInColumn = -1;
      for (let i = 0; i < rest.length; i++) if (rest[i].column === targetColumn) lastInColumn = i;
      if (lastInColumn >= 0) insertAt = lastInColumn + 1;
    }
    const nextCards = [...rest.slice(0, insertAt), updated, ...rest.slice(insertAt)];
    const unchanged = nextCards.length === cards.length && nextCards.every((card, index) => card === cards[index]);
    return { cards: unchanged ? cards : nextCards, value: updated };
  }, signal);
  const initialize = () => change((cards) => ({ cards: [...cards] }));
  return { getChannel, assertWrite, read, readBoard, initialize, add, update, move };
}

function privateSources(scope) {
  // Only the originating Buzz account on this computer gets the source link.
  // Never put a private channel ID, message ID or body in the shared Canvas.
  const key = (id) => `black4.roadmap.private-source.v1:${scope}:${id}`;
  return {
    save(id, source) {
      try { localStorage.setItem(key(id), JSON.stringify(source)); } catch { /* Shared card can still be saved. */ }
    },
    read(id) {
      try {
        const source = JSON.parse(localStorage.getItem(key(id)));
        return linked(source) ? source : undefined;
      } catch { return undefined; }
    },
  };
}

async function captureCommand(store, session, origins, command, signal) {
  const request = commandOf(command);
  if (!request) throw new Error("Send “Add that to the roadmap” to capture an idea.");
  const roadmap = store.getChannel();
  const sourceChannel = messageChannel(command);
  if (!sourceCanBeShared(session, sourceChannel, roadmap)) {
    const message = await findSource(session, command, signal).catch(() => undefined);
    signal.throwIfAborted();
    origins.save(command.id, sourceOf(message ?? command));
    return store.add({ title: request.title || PRIVATE_TITLE, details: "", privateSource: true, command: command.id }, signal);
  }
  const message = await findSource(session, command, signal).catch((error) => {
    if (!request.title) throw error;
  });
  signal.throwIfAborted();
  if (!message && !request.title) throw new Error("Pick the message to save or enter a title.");
  const draft = message ? fromText(eventText(message)) : { title: request.title, details: "" };
  return store.add({
    ...draft, title: request.title ?? draft.title,
    details: request.title && message ? eventText(message) : draft.details,
    source: sourceOf(message ?? command), command: command.id,
  }, signal, () => {
    if (!sourceCanBeShared(session, sourceChannel, roadmap))
      throw new Error("Access to the source changed. Send the request again.");
  });
}

function workBody(card) {
  return [`Roadmap · ${escape(card.title)}`, card.details && formatDetails(card.details),
    card.source && `[Open the source conversation](${messageLink(card.source)})`].filter(Boolean).join("\n\n");
}

function createWorkStarter(store, session, lifetime) {
  const starting = new Map();
  return (card) => {
    if (starting.has(card.id)) return starting.get(card.id);
    const run = (async () => {
      const channel = store.getChannel().id;
      const current = (await store.read()).find((item) => item.id === card.id);
      if (!current) throw new Error("This card is no longer on the roadmap.");
      const outbox = session.outbox;
      const recovery = { key: `black4-roadmap:work:${channel}:${card.id.slice(0, 32)}`, value: card.id };
      let winningWork;
      const hold = async (id) => {
        const updated = await store.update(card.id, (item) => item.work ? item : {
          ...item, work: { channel, id, root: id },
        }, lifetime);
        if (updated.work.id !== id) {
          winningWork = updated.work;
          throw new Error("A teammate already started this chat.");
        }
      };
      let id = current.work?.id;
      if (id) {
        const [existing] = await session.readRemote([{
          kinds: [9], ids: [id], "#h": [channel], limit: 1, consistency: "strong",
        }], { signal: lifetime });
        if (existing?.id === id && messageChannel(existing) === channel) return current.work;
      }
      store.assertWrite(channel);
      if (!outbox?.supports(9) || !outbox.sendHeld) throw new Error("This Buzz cannot start a work chat. Update Buzz and retry.");
      const pending = await outbox.recovery(recovery.key);
      if (pending && pending.recovery?.value === recovery.value && (!id || pending.event.id === id)) {
        id = pending.event.id;
        if (["failed", "unknown"].includes(pending.delivery)) {
          if (!outbox.snapshot().some((item) => item.event.id === id))
            throw new Error("Retry this chat on the Buzz window that started it.");
          outbox.retry(id, () => !lifetime.aborted, hold);
        }
      } else if (id) {
        throw new Error("This chat is still being sent. Reopen the card on the device that started it to retry.");
      } else {
        id = outbox.sendHeld({ kind: 9, content: workBody(current), tags: [["h", channel]] },
          hold, recovery, () => !lifetime.aborted);
      }
      try {
        await session.channelWrites.delivered(id, () => !lifetime.aborted, false, false);
      } catch (error) {
        if (!winningWork) throw error;
        await outbox.dismiss(id, recovery);
        return winningWork;
      }
      await outbox.acknowledge(id).catch(() => {});
      return { channel, id, root: id };
    })();
    starting.set(card.id, run);
    run.finally(() => starting.delete(card.id)).catch(() => {});
    return run;
  };
}

function createRuntime(ctx, connected) {
  const { session, origin, viewer } = connected;
  const lifetime = new AbortController();
  const active = () => !lifetime.signal.aborted && ctx.relay.snapshot().session === session
    && ctx.relay.snapshot().status === "ready";
  const store = createStore(session, active, lifetime.signal);
  const startWork = createWorkStarter(store, session, lifetime.signal);
  const origins = privateSources(session.scope);
  const notices = new Map();
  const listeners = new Set();
  const captures = new Map();
  const emit = (id, state) => {
    if (!active()) return;
    notices.set(id, state);
    if (notices.size > 100) notices.delete(notices.keys().next().value);
    listeners.forEach((listener) => listener(state));
  };
  const capture = (command) => {
    if (!active() || command.pubkey !== viewer || !commandOf(command)) return;
    if (captures.has(command.id)) return captures.get(command.id);
    emit(command.id, { pending: true });
    const run = captureCommand(store, session, origins, command, lifetime.signal).then((card) => {
      emit(command.id, { card });
      return card;
    }, (error) => {
      emit(command.id, { error: errorText(error) });
      throw error;
    });
    captures.set(command.id, run);
    run.finally(() => captures.delete(command.id)).catch(() => {});
    return run;
  };
  // The native outbox calls us after relay confirmation, including sends in
  // human chats and private Solo chats without an agent in the conversation.
  const stopSend = session.outbox?.observeSend((event) => {
    if (!commandOf(event)) return;
    return () => { capture(event)?.catch(() => {}); };
  });
  const stopLive = session.subscribeLive(({ events }) => {
    for (const event of events) {
      if (event.pubkey !== viewer || notices.has(event.id)) continue;
      if (commandOf(event)) capture(event)?.catch(() => {});
    }
  });
  const open = async (link) => {
    if (!active()) throw new Error("Open Roadmap again in the original community.");
    const result = await ctx.navigation.open({
      version: 1, kind: "conversation", scope: { viewer, communityOrigin: origin },
      channelId: link.channel, messageId: link.id, threadRootId: link.root,
    });
    if (result.status === "failed") throw new Error("Buzz couldn’t open that conversation.");
  };
  return {
    session, origin, viewer, active, store, capture, startWork, open, emit, origins,
    notice: (id) => notices.get(id),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      lifetime.abort();
      stopSend?.();
      stopLive();
      listeners.clear();
    },
  };
}

const originKey = (value) => {
  try {
    const url = new URL(value);
    url.protocol = url.protocol === "wss:" ? "https:" : url.protocol === "ws:" ? "http:" : url.protocol;
    return url.origin;
  } catch {
    return "";
  }
};

function applyRoadmap(ctx, { pluginId = "ai.black4" } = {}) {
  PLUGIN = pluginId;
  const React = ctx.react;
  const h = React.createElement;
  const { useEffect, useState, useSyncExternalStore } = React;
  const ui = buzzUi(React, { nativeSelect: true });
  const HostDialog = ctx.reflect.get("ui")?.Dialog;
  const HostMarkdown = ctx.conversation?.ui?.Markdown;
  const HostThread = ctx.conversation?.ui?.Thread;
  const HostDocumentEditor = ctx.conversation?.ui?.DocumentEditor;
  const optional = (name) => { try { return ctx.reflect.get(name); } catch { return undefined; } };
  const navigationService = ctx.navigation ?? optional("navigation");
  const shortcutsService = optional("shortcuts");
  const notificationsService = optional("notifications");
  const idleSubscribe = () => () => {};
  let runtime;

  const previewText = (details) => {
    if (!details) return "";
    return details
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/^\s*(?:#{1,6}|>|[-*+])\s+/gm, "")
      .replace(/[`*_~]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  };

  const channelLabel = (session, channelId) => {
    const raw = session?.channels?.get?.(channelId)?.name;
    if (!raw) return "";
    return raw.startsWith("#") ? raw : `#${raw}`;
  };

  const typing = () => {
    if (typeof document === "undefined") return false;
    const active = document.activeElement;
    if (!active) return false;
    const tagName = String(active.tagName ?? "").toUpperCase();
    return tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT" || !!active.isContentEditable;
  };

  function CardMarkdown({ content, session }) {
    if (!content) return null;
    if (HostMarkdown) return h(HostMarkdown, { content, session, scale: "document" });
    return ui.Paragraph(content);
  }

  ctx.effect(() => {
    const connect = () => {
      const snapshot = ctx.relay.snapshot();
      if (runtime?.active()) return;
      runtime?.stop();
      runtime = snapshot.status === "ready" && snapshot.origin && snapshot.viewer
        ? createRuntime(ctx, snapshot) : undefined;
    };
    const stop = ctx.relay.subscribe(connect);
    connect();
    return () => {
      stop();
      runtime?.stop();
      runtime = undefined;
    };
  });

  const openBoard = () => ctx.navigation?.open?.({ version: 1, kind: "plugin", pluginId: PLUGIN, pageId: "board" });

  function Dialog({ title, close, children }) {
    if (HostDialog) return h(HostDialog, {
      open: true, title, onOpenChange: (open) => { if (!open) close(); }, dismissOnOutsideClick: false,
    }, children);
    return h(ui.Notice, { title }, children, h(ui.Button, { onClick: close }, "Close"));
  }

  const connection = () => {
    try { return ctx.reflect.get("black4Roadmap") ?? null; }
    catch { return null; }
  };
  const observeBridge = (listener) => ctx.on?.("internal/service", (name) => {
    if (name === "black4Roadmap") listener();
  }) ?? idleSubscribe();
  const noIdentity = () => null;
  const staffBoard = (target, identity) => !!identity?.staff && target?.active()
    && originKey(target.origin) === BLACK4_ORIGIN && target.store.getChannel().id === BLACK4_ROADMAP
    && writable(target.session, target.session.channels.get?.(BLACK4_ROADMAP));
  const hasEngagement = (bridge) => !!bridge?.supports?.("vote_product_roadmap_card");

  // Shared published-board cache so MessageCard accessories, FeedbackForm duplicate
  // detection, ProductBoard, and Staff demand counts stay synchronized cleanly.
  let productCache = { generation: null, data: null, loadedAt: 0 };
  const productListeners = new Set();
  const subscribeProduct = (listener) => { productListeners.add(listener); return () => productListeners.delete(listener); };
  const readProductCache = () => productCache;
  const setProductCache = (generation, data) => {
    productCache = { generation, data, loadedAt: Date.now() };
    for (const listener of [...productListeners]) listener();
  };
  const patchCachedVote = (generation, cardId, voted, upvotes) => {
    if (productCache.generation !== generation || !productCache.data?.cards) return;
    setProductCache(generation, {
      ...productCache.data,
      cards: productCache.data.cards.map((item) => item.id === cardId ? { ...item, upvoted: voted, upvotes } : item),
    });
  };
  let productInFlight = null;
  const loadProductBoard = async (bridge, identity, { force = false } = {}) => {
    if (!bridge || !identity) return null;
    if (!force && productCache.generation === identity.generation && productCache.data && Date.now() - productCache.loadedAt < 30000) {
      return productCache.data;
    }
    if (!force && productInFlight && productInFlight.generation === identity.generation) return productInFlight.promise;
    const promise = bridge.call(identity, "read_product_roadmap").then((board) => {
      setProductCache(identity.generation, board);
      return board;
    }).finally(() => {
      if (productInFlight?.promise === promise) productInFlight = null;
    });
    productInFlight = { generation: identity.generation, promise };
    return promise;
  };

  // Live untriaged feedback count for staff dock badge & Feedback tab CountBadge.
  let feedbackBadge = { generation: null, count: 0 };
  const feedbackBadgeListeners = new Set();
  const subscribeFeedbackBadge = (listener) => { feedbackBadgeListeners.add(listener); return () => feedbackBadgeListeners.delete(listener); };
  const setFeedbackBadgeCount = (generation, count) => {
    if (feedbackBadge.generation === generation && feedbackBadge.count === count) return;
    feedbackBadge = { generation, count: Math.max(0, Number(count) || 0) };
    for (const listener of [...feedbackBadgeListeners]) listener();
  };

  // Closed-loop shipped notifications via Buzz OS notifications when a followed or
  // reported card moves into Done on a subsequent refresh.
  let shippedCategory = null;
  try {
    shippedCategory = notificationsService?.register?.({ id: "roadmap-shipped", label: "Black 4 Roadmap shipped" }) ?? null;
  } catch { shippedCategory = null; }
  const shippedSeen = { generation: null, started: false, doneIds: new Set() };
  const notifyShippedItems = (generation, items) => {
    if (!shippedCategory) return;
    if (shippedSeen.generation !== generation) {
      shippedSeen.generation = generation;
      shippedSeen.started = false;
      shippedSeen.doneIds = new Set();
    }
    const newlyShipped = [];
    for (const item of items) {
      if (item.column !== "done") continue;
      if (shippedSeen.started && !shippedSeen.doneIds.has(item.id)) newlyShipped.push(item);
      shippedSeen.doneIds.add(item.id);
    }
    if (!shippedSeen.started) { shippedSeen.started = true; return; }
    for (const item of newlyShipped.slice(0, 3)) {
      try {
        Promise.resolve(shippedCategory.submit({
          sourceKey: `roadmap-shipped:${item.id}`,
          title: "Shipped on Black 4 Roadmap",
          body: item.title,
          target: { version: 1, kind: "plugin", pluginId: PLUGIN, pageId: "board" },
        })).catch(() => {});
      } catch {}
    }
  };

  // Scoped keyboard shortcuts (J/K, /, C, 1-4, Esc) bound when Roadmap is active.
  let boardFocused = false;
  let boardCommands = {};
  const onRoadmapPage = () => {
    try {
      const target = navigationService?.snapshot?.()?.entry?.target;
      return target?.kind === "page" && target.pluginId === PLUGIN && target.pageId === "board";
    } catch { return false; }
  };
  const shortcutsLive = () => (boardFocused || onRoadmapPage()) && !typing() && !boardCommands.modalOpen;
  const registerShortcut = (id, title, binding, run, ready) => {
    try {
      shortcutsService?.register?.({
        id: `roadmap.${id}`, title, binding, run,
        when: () => shortcutsLive() && (!ready || ready()),
      });
    } catch {}
  };
  registerShortcut("next", "Next roadmap card", [{ key: "j" }, { key: "ArrowDown" }], () => boardCommands.next?.(), () => !!boardCommands.next);
  registerShortcut("previous", "Previous roadmap card", [{ key: "k" }, { key: "ArrowUp" }], () => boardCommands.previous?.(), () => !!boardCommands.previous);
  registerShortcut("search", "Search roadmap", { key: "/" }, () => boardCommands.focusSearch?.(), () => !!boardCommands.focusSearch);
  registerShortcut("new", "New roadmap card", { key: "c" }, () => boardCommands.newCard?.(), () => !!boardCommands.newCard);
  registerShortcut("col-now", "Move card to Now", { key: "1" }, () => boardCommands.moveSelected?.("now"), () => !!boardCommands.moveSelected);
  registerShortcut("col-next", "Move card to Next", { key: "2" }, () => boardCommands.moveSelected?.("next"), () => !!boardCommands.moveSelected);
  registerShortcut("col-later", "Move card to Later", { key: "3" }, () => boardCommands.moveSelected?.("later"), () => !!boardCommands.moveSelected);
  registerShortcut("col-done", "Move card to Done", { key: "4" }, () => boardCommands.moveSelected?.("done"), () => !!boardCommands.moveSelected);
  registerShortcut("close", "Close card inspector", { key: "Escape" }, () => boardCommands.closeInspector?.(), () => !!boardCommands.closeInspector);

  function FeedbackForm({ bridge, identity, close, initial = { title: "", details: "" }, onSubmitted }) {
    const engagement = hasEngagement(bridge);
    const [title, setTitle] = useState(initial.title ?? "");
    const [details, setDetails] = useState(initial.details ?? "");
    const [kind, setKind] = useState(initial.kind ?? "feature");
    const [impact, setImpact] = useState(initial.impact ?? "annoying");
    const [linkedCard, setLinkedCard] = useState(initial.card ?? null);
    const [votingId, setVotingId] = useState(null);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [sent, setSent] = useState(null);
    const request = React.useRef(null);
    const busy = React.useRef(false);
    const cached = useSyncExternalStore(subscribeProduct, readProductCache, readProductCache);

    useEffect(() => {
      if (!identity) return;
      void loadProductBoard(bridge, identity).catch(() => {});
    }, [bridge, identity]);

    const publishedCards = cached.generation === identity?.generation ? (cached.data?.cards ?? []) : [];
    const similar = !linkedCard ? findSimilarCards(publishedCards, title, details, 3) : [];

    async function voteCard(card) {
      if (!engagement || votingId) return;
      const nextVoted = !card.upvoted;
      setVotingId(card.id);
      setError("");
      try {
        const res = await bridge.call(identity, "vote_product_roadmap_card", { cardId: card.id, voted: nextVoted });
        patchCachedVote(identity.generation, card.id, res.voted, res.upvotes);
      } catch (reason) {
        setError(errorText(reason));
      } finally {
        setVotingId(null);
      }
    }

    async function send(event) {
      event.preventDefault();
      if (busy.current || sent) return;
      const fields = { title: cleanTitle(title), details: cleanDetails(details) };
      if (!fields.title || !fields.details) { setError("Enter a title and describe the issue."); return; }
      busy.current = true;
      setSending(true);
      setError("");
      request.current ??= {
        id: crypto.randomUUID(),
        ...fields,
        ...(engagement ? { kind, impact, ...(linkedCard ? { cardId: linkedCard.id } : {}) } : {}),
      };
      try {
        const receipt = await bridge.call(identity, "submit_product_feedback", request.current);
        if (linkedCard && engagement) {
          const updated = publishedCards.find((c) => c.id === linkedCard.id);
          if (updated && !updated.upvoted) {
            patchCachedVote(identity.generation, linkedCard.id, true, (updated.upvotes ?? 0) + 1);
          }
        }
        setSent(receipt);
        onSubmitted?.(receipt);
      } catch (reason) { setError(errorText(reason)); }
      finally { busy.current = false; setSending(false); }
    }

    const locked = !!request.current;
    return h(Dialog, { title: "Send to Black 4", close: () => { if (!busy.current) close(); } },
      sent ? h(ui.Stack, { gap: 4 },
        h("p", { role: "status" }, "Black 4 received your feedback."),
        ui.Caption(`Report ${sent.id}`),
        engagement && ui.Note("Track its progress anytime under Black 4 Roadmap → My reports."),
        h(ui.Actions, null,
          h(ui.Button, { variant: "prominent", onClick: () => { close(); void openBoard(); } }, "Open Black 4 Roadmap"),
          h(ui.Button, { variant: "outline", onClick: close }, "Done")))
        : h(ui.Stack, { as: "form", gap: 4, onSubmit: send },
          ui.Note("Black 4 staff will receive only the title, details, and tags shown here. Private chats and credentials are never included."),
          engagement && h(ui.Stack, { gap: 2 },
            h(ui.Tabs, {
              variant: "segmented", label: "Feedback category", value: kind,
              items: FEEDBACK_KINDS.map((item) => ({ value: item.id, label: item.label })),
              onChange: (next) => { if (!locked) setKind(next); },
            }),
            h(ui.Tabs, {
              variant: "segmented", label: "Impact", value: impact,
              items: FEEDBACK_IMPACTS.map((item) => ({ value: item.id, label: item.label })),
              onChange: (next) => { if (!locked) setImpact(next); },
            })),
          linkedCard && h(ui.Notice, { title: `Adding context to: ${linkedCard.title}` },
            h(ui.Actions, null,
              h(ui.Badge, { tone: linkedCard.column === "done" ? "success" : "neutral" }, columnName(linkedCard.column)),
              !locked && h(ui.Button, { size: "sm", variant: "outline", onClick: () => setLinkedCard(null) }, "Detach"))),
          h(ui.Input, { "aria-label": "Title", placeholder: "Short summary of the bug or request", value: title, maxLength: 160,
            disabled: locked, onChange: (event) => setTitle(event.target.value), autoFocus: true }),
          h(ui.TextField, { label: "What happened?", value: details, maxLength: 1600, rows: 4,
            placeholder: "Expected vs. observed behavior (no credentials or private links)",
            disabled: locked, onChange: setDetails }),
          similar.length > 0 && h(ui.Stack, { gap: 2 },
            h(ui.SectionTitle, { title: "Already on Black 4's roadmap?", subtitle: "Upvote an existing item or attach your details instead of filing a duplicate." }),
            h(ui.Group, null, ...similar.map((card) => h(ui.Row, {
              key: card.id,
              title: card.title,
              description: `${columnName(card.column)}${card.upvotes ? ` · ${card.upvotes} ${card.upvotes === 1 ? "supporter" : "supporters"}` : ""}`,
              trailing: h(ui.Actions, null,
                engagement && h(ui.Button, {
                  size: "sm",
                  variant: card.upvoted ? "prominent" : "outline",
                  loading: votingId === card.id,
                  onClick: () => voteCard(card),
                }, card.upvoted ? `Following · ${card.upvotes}` : `+1${card.upvotes ? ` · ${card.upvotes}` : ""}`),
                engagement && !locked && h(ui.Button, {
                  size: "sm", variant: "subtle", onClick: () => setLinkedCard(card),
                }, "Attach details")),
            })))),
          error && ui.ErrorLine(error),
          h(ui.Actions, null, h(ui.Button, { variant: "prominent", type: "submit", loading: sending },
            request.current && error ? "Retry send" : linkedCard ? "Send & attach to card" : "Send to Black 4"),
          h(ui.Button, { onClick: close, disabled: sending }, "Close"))));
  }

  function FeedbackFromMessage({ message, close }) {
    const bridge = useSyncExternalStore(observeBridge, connection, connection);
    const identity = useSyncExternalStore(bridge?.subscribe ?? idleSubscribe, bridge?.snapshot ?? noIdentity, noIdentity);
    const draft = parseFeedbackDraft(message.content);
    const initial = draft ? { title: draft.title, details: draft.details, kind: draft.kind, impact: draft.impact } : undefined;
    return identity ? h(FeedbackForm, { key: identity.generation, bridge, identity, close, initial })
      : h(Dialog, { title: "Send to Black 4", close }, ui.Note("Sign in to Black 4 to send feedback."),
        bridge && h(bridge.SignInPrompt));
  }

  function FeedbackDraftCard({ message }) {
    const draft = parseFeedbackDraft(message?.content);
    const bridge = useSyncExternalStore(observeBridge, connection, connection);
    const identity = useSyncExternalStore(bridge?.subscribe ?? idleSubscribe, bridge?.snapshot ?? noIdentity, noIdentity);
    const cached = useSyncExternalStore(subscribeProduct, readProductCache, readProductCache);
    const [open, setOpen] = useState(false);
    const [voting, setVoting] = useState(false);
    const [error, setError] = useState("");
    const [submittedId, setSubmittedId] = useState(null);

    useEffect(() => {
      if (!draft || !bridge || !identity) return;
      void loadProductBoard(bridge, identity).catch(() => {});
    }, [bridge, identity, Boolean(draft)]);

    if (!draft || !bridge) return null;
    const engagement = hasEngagement(bridge);
    const publishedCards = identity && cached.generation === identity.generation ? (cached.data?.cards ?? []) : [];
    const match = findSimilarCards(publishedCards, draft.title, draft.details, 1)[0] ?? null;

    async function quickVote() {
      if (!match || !identity || !engagement || voting) return;
      setVoting(true);
      setError("");
      try {
        const res = await bridge.call(identity, "vote_product_roadmap_card", { cardId: match.id, voted: !match.upvoted });
        patchCachedVote(identity.generation, match.id, res.voted, res.upvotes);
      } catch (reason) {
        setError(errorText(reason));
      } finally {
        setVoting(false);
      }
    }

    const subtitle = submittedId
      ? `Sent to Black 4 · Report ${submittedId.slice(0, 8)}`
      : match
        ? `Already on roadmap · ${columnName(match.column)}${match.upvotes ? ` · ${match.upvotes} ${match.upvotes === 1 ? "supporter" : "supporters"}` : ""}`
        : `${kindLabel(draft.kind)} · ${impactLabel(draft.impact)} · ${previewText(draft.details)}`;

    return h(React.Fragment, null,
      h(ui.MessageCard, { label: "Black 4 feedback draft" },
        identity
          ? h(ui.MessageRow, {
              title: draft.title,
              subtitle,
              actions: [
                match && engagement && h(ui.Button, {
                  key: "vote", size: "sm", variant: match.upvoted ? "subtle" : "outline", loading: voting, onClick: quickVote,
                }, match.upvoted ? "Following" : "+1 existing"),
                h(ui.Button, {
                  key: "send", size: "sm", variant: submittedId ? "outline" : "prominent",
                  onClick: () => setOpen(true),
                }, submittedId ? "Send again" : "Review & send to Black 4"),
              ].filter(Boolean),
            })
          : h(ui.MessageRow, {
              title: draft.title,
              subtitle: "Sign in to Black 4 to review and send this feedback.",
              actions: h(bridge.SignInPrompt),
            }),
        error && ui.ErrorLine(error)),
      open && identity && h(FeedbackForm, {
        key: `${identity.generation}:${match?.id ?? ""}`,
        bridge, identity,
        initial: { title: draft.title, details: draft.details, kind: draft.kind, impact: draft.impact, card: match ?? undefined },
        onSubmitted: (receipt) => setSubmittedId(receipt.id),
        close: () => setOpen(false),
      }));
  }

  function cardMeta(card, session, demandCount = 0) {
    const items = [];
    if (demandCount > 0) items.push(h(ui.Chip, { key: "demand", glyph: "people", label: `${demandCount} ${demandCount === 1 ? "customer" : "customers"}` }));
    if (card.work) items.push(h(ui.Badge, { key: "work", tone: "success" }, "Work chat"));
    if (card.source) items.push(h(ui.Chip, { key: "source", glyph: "link", label: channelLabel(session, card.source.channel) || "Source" }));
    else if (card.privateSource) items.push(h(ui.Badge, { key: "private" }, "Private"));
    if (card.shippedAt) items.push(h(ui.Badge, { key: "shipped", tone: "success" }, `Shipped ${formatShortDate(card.shippedAt)}`));
    return items.length ? items : undefined;
  }

  function cardRowMeta(card, session, demandCount = 0) {
    const parts = [];
    if (demandCount > 0) parts.push(`${demandCount} ${demandCount === 1 ? "customer" : "customers"}`);
    else if (card.upvotes > 0) parts.push(`+${card.upvotes}`);
    if (card.shippedAt) parts.push(`Shipped ${formatShortDate(card.shippedAt)}`);
    if (card.work) parts.push("Work chat");
    else if (card.source) parts.push(channelLabel(session, card.source.channel) || "Source");
    else if (card.privateSource) parts.push("Private");
    return parts.length ? parts.join(" · ") : undefined;
  }

  function stepFor(ordered, selectedId, onSelect) {
    if (!selectedId || !ordered.length) return undefined;
    const index = ordered.findIndex((item) => item.id === selectedId);
    if (index < 0) return undefined;
    return {
      position: index + 1,
      total: ordered.length,
      previous: index > 0 ? () => onSelect(ordered[index - 1].id) : undefined,
      next: index < ordered.length - 1 ? () => onSelect(ordered[index + 1].id) : undefined,
    };
  }

  function CardInspector({
    card, target, roadmapName, canWrite, step, onBack, onClose, refresh, onFeedback,
    demandCount = 0, onVote, voting = false,
  }) {
    const [section, setSection] = useState("overview");
    const [editing, setEditing] = useState(false);
    const [editTitle, setEditTitle] = useState(card.title);
    const [editDetails, setEditDetails] = useState(card.details);
    const [editColumn, setEditColumn] = useState(card.column);
    const [editorSource, setEditorSource] = useState(false);
    const [editorLinkOpen, setEditorLinkOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const inFlight = React.useRef(false);

    useEffect(() => {
      setEditTitle(card.title);
      setEditDetails(card.details);
      setEditColumn(card.column);
    }, [card.id, card.title, card.details, card.column]);

    async function perform(run) {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      setError("");
      try { await run(); }
      catch (reason) { setError(errorText(reason)); }
      finally { inFlight.current = false; setBusy(false); }
    }

    function saveEdit(event) {
      event?.preventDefault?.();
      if (!cleanTitle(editTitle)) { setError("Enter a title."); return; }
      void perform(async () => {
        await target.store.update(card.id, (latest) => {
          if (latest.title !== card.title || latest.details !== card.details || latest.column !== card.column)
            throw new Error("A teammate changed this card. Refresh to edit the latest version.");
          return { ...latest, title: cleanTitle(editTitle), details: cleanDetails(editDetails), column: editColumn };
        });
        await refresh();
        setEditing(false);
      });
    }

    const privateLink = target && card.privateSource ? target.origins.read(card.id) : undefined;
    const source = card.source ?? privateLink;
    const sourceName = source && target ? channelLabel(target.session, source.channel) : "";
    const needsTitle = !!target && card.privateSource && card.title === PRIVATE_TITLE;
    const canEmbedThread = !!(target?.session && card.work && HostThread);

    const header = h(ui.PanelHeader, {
      title: editing ? "Edit card" : columnName(card.column),
      navigation: onBack ? h(ui.IconButton, { label: "Back to roadmap", glyph: "back", large: true, onClick: onBack }) : null,
      actions: [
        !editing && step ? ui.Caption(`${step.position} of ${step.total}`) : null,
        !editing && step ? h(ui.IconButton, { key: "prev", label: "Previous card", glyph: "up", disabled: !step.previous, onClick: step.previous }) : null,
        !editing && step ? h(ui.IconButton, { key: "next", label: "Next card", glyph: "down", disabled: !step.next, onClick: step.next }) : null,
        canWrite && !editing ? h(ui.Button, { key: "edit", size: "sm", variant: "outline", disabled: busy, onClick: () => { setSection("overview"); setEditing(true); } }, "Edit") : null,
        onClose ? h(ui.IconButton, { key: "close", label: "Close card", glyph: "x", onClick: onClose }) : null,
      ].filter(Boolean),
    });

    const subbar = !editing && canEmbedThread
      ? h(ui.Toolbar, null, h(ui.Tabs, {
          label: "Card view", value: section,
          items: [{ value: "overview", label: "Overview" }, { value: "work", label: "Work chat" }],
          onChange: setSection,
        }))
      : null;

    if (editing) {
      const formBody = h(ui.PanelBody, null,
        h(ui.Stack, { as: "form", gap: 4, onSubmit: saveEdit },
          h(ui.Input, {
            "aria-label": "Title", placeholder: "Title", value: editTitle, maxLength: 160, autoFocus: true,
            onChange: (event) => setEditTitle(event.target.value),
          }),
          HostDocumentEditor
            ? h(ui.Stack, { gap: 2 },
                ui.Caption("Context (Markdown · Cmd+Enter to save)"),
                h(HostDocumentEditor, {
                  value: editDetails,
                  onChange: setEditDetails,
                  source: editorSource,
                  onSourceChange: setEditorSource,
                  linkOpen: editorLinkOpen,
                  onLinkOpenChange: setEditorLinkOpen,
                  editing: true,
                  disabled: busy,
                  maxLength: 1600,
                  onSave: saveEdit,
                  label: "Context",
                  placeholder: "Add context, links, or notes…",
                }))
            : h(ui.TextField, {
                label: "Context", optional: true, rows: 6, maxLength: 1600,
                value: editDetails, onChange: setEditDetails,
              }),
          h(ui.Tabs, {
            variant: "segmented", label: "Roadmap column", value: editColumn,
            items: COLUMNS.map(({ id, label }) => ({ value: id, label })),
            onChange: setEditColumn,
          }),
          error && ui.ErrorLine(error)));
      const editFooter = h(ui.DecisionBar, { status: busy ? ui.Status("Saving changes") : ui.Caption("Saved to #roadmap Canvas") },
        h(ui.Button, { key: "save", variant: "prominent", loading: busy, onClick: saveEdit }, "Save changes"),
        h(ui.Button, { key: "cancel", variant: "outline", disabled: busy, onClick: () => { setError(""); setEditing(false); } }, "Cancel"));
      return h(ui.Subview, { header, footer: editFooter }, formBody);
    }

    const workFooter = target
      ? h(ui.DecisionBar, {
          status: error
            ? ui.Line(error, { role: "alert", danger: true })
            : busy
              ? ui.Status("Updating card")
              : ui.Caption(card.work ? `Active in ${roadmapName || "#roadmap"}` : needsTitle ? "Add a shareable title first" : "Ready to start work"),
        },
        h(ui.Button, {
          key: "work", variant: "prominent", loading: busy, disabled: (!canWrite || needsTitle) && !card.work,
          onClick: () => perform(async () => {
            const destination = canWrite ? await target.startWork(card) : card.work;
            await refresh();
            await target.open(destination);
          }),
        }, card.work ? "Open work chat" : "Start work chat"))
      : (onFeedback || onVote)
        ? h(ui.DecisionBar, {
            status: ui.Caption(
              card.upvotes > 0
                ? `${card.upvotes} ${card.upvotes === 1 ? "person" : "people"} following this item`
                : "Published Black 4 roadmap",
            ),
          },
          onVote && h(ui.Button, {
            key: "vote", variant: card.upvoted ? "subtle" : "outline", loading: voting,
            onClick: () => onVote(card),
          }, card.upvoted ? `Following · ${card.upvotes ?? 1}` : `+1 · Follow${card.upvotes ? ` (${card.upvotes})` : ""}`),
          onFeedback && h(ui.Button, { key: "feedback", variant: "prominent", onClick: () => onFeedback(card) }, "Add context"))
        : null;

    if (section === "work" && canEmbedThread) {
      return h(ui.Subview, { header, footer: workFooter },
        subbar,
        h(ui.Fill, null, h(HostThread, {
          key: card.work.id,
          session: target.session,
          scope: target.session.scope,
          channelId: card.work.channel,
          channelName: (roadmapName || "roadmap").replace(/^#/, ""),
          messageId: card.work.id,
        })));
    }

    const overviewBody = h(ui.PanelBody, null,
      h(ui.Stack, { gap: 4 },
        ui.Title(card.title),
        canWrite && target
          ? h(ui.Tabs, {
              variant: "segmented", label: "Roadmap column", value: card.column,
              items: COLUMNS.map(({ id, label }) => ({ value: id, label })),
              onChange: (column) => perform(async () => {
                if (card.column === column) return;
                await target.store.update(card.id, (current) => current.column === column ? current : { ...current, column });
                await refresh();
              }),
            })
          : h(ui.ChipRow, null,
              h(ui.Badge, { tone: card.column === "done" ? "success" : "neutral" }, columnName(card.column)),
              card.shippedAt && h(ui.Badge, { tone: "success" }, `Shipped ${formatShortDate(card.shippedAt)}`),
              card.upvotes > 0 && h(ui.Chip, { glyph: "people", label: `${card.upvotes} ${card.upvotes === 1 ? "supporter" : "supporters"}` })),
        needsTitle && h(ui.Notice, { title: "Private capture" },
          ui.Note("Edit the card with a title you can share before starting a work chat.")),
        card.details
          ? h(CardMarkdown, { content: card.details, session: target?.session })
          : ui.Note(canWrite ? "No context added yet. Select Edit to add details or links." : "No additional context."),
        (target || source || demandCount > 0) && h(ui.Group, null,
          demandCount > 0 && h(ui.Row, {
            title: "Customer demand",
            description: `${demandCount} ${demandCount === 1 ? "customer" : "customers"} upvoted or reported this item`,
          }),
          source && h(ui.Row, {
            title: privateLink ? "Private source" : "Source conversation",
            description: privateLink ? "Stored only on this device" : (sourceName || "Buzz conversation"),
            trailing: h(ui.Button, {
              size: "sm", variant: "outline", disabled: busy,
              onClick: () => perform(() => target.open(source)),
            }, "Open"),
          }),
          target && h(ui.Row, {
            title: "Work chat",
            description: card.work ? `Active thread in ${roadmapName || "#roadmap"}` : "No work thread started yet",
          }))));

    return h(ui.Subview, { header, footer: workFooter }, subbar, overviewBody);
  }

  function CardsWorkspace({
    label, cards, session, canWrite, layout, query, columnFilter, onColumnFilter,
    selected, onSelect, onAddInColumn, onMoveCard, onVote, votingId, demandByRawId, detail,
  }) {
    const [dragId, setDragId] = useState(null);
    const [dropCol, setDropCol] = useState(null);
    const [dropBeforeId, setDropBeforeId] = useState(null);
    const matched = searchCards(cards, query);
    const counts = Object.fromEntries(COLUMNS.map(({ id }) => [id, 0]));
    for (const card of matched) counts[card.column] = (counts[card.column] ?? 0) + 1;

    if (layout === "list") {
      const visibleColumns = columnFilter === "all" ? COLUMNS : COLUMNS.filter(({ id }) => id === columnFilter);
      const listHeader = h(ui.Tabs, {
        label: "Filter by stage", value: columnFilter,
        items: [
          { value: "all", label: `All · ${matched.length}` },
          ...COLUMNS.map((col) => ({ value: col.id, label: `${col.label} · ${counts[col.id]}` })),
        ],
        onChange: onColumnFilter,
      });
      const groups = visibleColumns
        .map((col) => ({ ...col, items: matched.filter((card) => card.column === col.id) }))
        .filter((group) => group.items.length > 0);
      const list = groups.length
        ? h(ui.Stack, { gap: 4 }, ...groups.map((group) =>
            h(ui.ListGroup, { key: group.id, label: group.label, count: group.items.length },
              ...group.items.map((card) => h(ui.SelectRow, {
                key: card.id,
                title: card.title,
                subtitle: previewText(card.details) || (card.privateSource ? "Private capture — edit to add shareable context" : undefined),
                meta: cardRowMeta(card, session, demandByRawId?.get(card.id) ?? 0),
                selected: selected === card.id,
                onOpen: () => onSelect(card.id),
              })))))
        : h(ui.EmptyState, {
            glyph: "route",
            title: query ? "No matching cards" : "No cards in this stage",
            description: query ? "Try another keyword or clear the search filter." : "Add a card or pick another stage.",
            frame: "none",
          });
      const fallbackDetail = h(ui.EmptyState, {
        glyph: "route",
        title: matched.length ? "Choose a card" : "No cards yet",
        description: matched.length ? "Select any roadmap item to read its full context and work chat." : undefined,
        frame: "none",
      });
      return h(ui.Split, {
        label, listHeader, list, showing: !!detail,
        detail: (narrow) => (typeof detail === "function" ? detail(narrow) : detail) ?? fallbackDetail,
      });
    }

    const canDrag = !!(canWrite && onMoveCard);
    const board = query && !matched.length
      ? h(ui.EmptyState, {
          glyph: "route",
          title: "No matching cards",
          description: "Try a different keyword or clear the search filter.",
          frame: "none",
        })
      : h(ui.BoardColumns, { label }, COLUMNS.map((column) => {
          const items = matched.filter((card) => card.column === column.id);
          return h(ui.BoardColumn, {
            key: column.id,
            label: column.label,
            glyph: column.glyph,
            count: items.length,
            dropActive: canDrag && dropCol === column.id && !dropBeforeId,
            onDragOver: canDrag ? (event) => {
              event.preventDefault();
              if (dropCol !== column.id) setDropCol(column.id);
              if (dropBeforeId !== null) setDropBeforeId(null);
            } : undefined,
            onDragLeave: canDrag ? (event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setDropCol((prev) => prev === column.id ? null : prev);
              }
            } : undefined,
            onDrop: canDrag ? (event) => {
              event.preventDefault();
              const movedId = dragId || event.dataTransfer?.getData?.("text/plain");
              setDragId(null);
              setDropCol(null);
              setDropBeforeId(null);
              if (movedId) void onMoveCard(movedId, column.id, null);
            } : undefined,
            action: canWrite && onAddInColumn
              ? h(ui.IconButton, { label: `Add card to ${column.label}`, glyph: "plus", onClick: () => onAddInColumn(column.id) })
              : null,
          }, items.map((card, index) => {
            const demandCount = demandByRawId?.get(card.id) ?? 0;
            let trailing = null;
            if (canDrag) {
              const menuItems = [
                ...COLUMNS.filter((c) => c.id !== card.column).map((c) => ({
                  label: `Move to ${c.label}`,
                  onSelect: () => onMoveCard(card.id, c.id, null),
                })),
                ...(index > 0 ? [{ label: "Move up", onSelect: () => onMoveCard(card.id, card.column, items[index - 1].id) }] : []),
                ...(index < items.length - 1 ? [{
                  label: "Move down",
                  onSelect: () => onMoveCard(card.id, card.column, items[index + 2]?.id ?? null),
                }] : []),
              ];
              trailing = h(ui.Menu, { label: `Actions for ${card.title}`, variant: "ghost", items: menuItems });
            } else if (onVote) {
              trailing = h(ui.Button, {
                size: "sm",
                variant: card.upvoted ? "prominent" : "outline",
                loading: votingId === card.id,
                "aria-label": card.upvoted ? `Remove vote from ${card.title}` : `Upvote ${card.title}`,
                onClick: () => onVote(card),
              }, `+1${card.upvotes ? ` · ${card.upvotes}` : ""}`);
            }
            return h(ui.BoardCard, {
              key: card.id,
              title: card.title,
              summary: previewText(card.details),
              meta: cardMeta(card, session, demandCount),
              trailing,
              selected: selected === card.id,
              draggable: canDrag,
              dropBefore: canDrag && dropBeforeId === card.id && dragId !== card.id,
              onDragStart: canDrag ? (event) => {
                setDragId(card.id);
                try { event.dataTransfer?.setData?.("text/plain", card.id); } catch {}
              } : undefined,
              onDragEnd: canDrag ? () => { setDragId(null); setDropCol(null); setDropBeforeId(null); } : undefined,
              onDragOver: canDrag ? (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (dropCol !== column.id) setDropCol(column.id);
                if (dropBeforeId !== card.id) setDropBeforeId(card.id);
              } : undefined,
              onDragLeave: canDrag ? () => {
                setDropBeforeId((prev) => prev === card.id ? null : prev);
              } : undefined,
              onDrop: canDrag ? (event) => {
                event.preventDefault();
                event.stopPropagation();
                const movedId = dragId || event.dataTransfer?.getData?.("text/plain");
                setDragId(null);
                setDropCol(null);
                setDropBeforeId(null);
                if (movedId && movedId !== card.id) void onMoveCard(movedId, column.id, card.id);
              } : undefined,
              onOpen: () => onSelect(card.id),
            });
          }));
        }));

    return h(ui.BoardWorkspace, { label, board, detail, showing: !!detail });
  }

  function LinkCardDialog({ cards, report, onLink, close }) {
    const [query, setQuery] = useState("");
    const [linkingId, setLinkingId] = useState(null);
    const [error, setError] = useState("");
    const allCards = cards ?? [];
    const matches = query.trim()
      ? searchCards(allCards, query).slice(0, 12)
      : (() => {
          const suggested = report ? findSimilarCards(allCards, report.title, report.details, 5) : [];
          const seen = new Set(suggested.map((card) => card.id));
          return [...suggested, ...allCards.filter((card) => !seen.has(card.id))].slice(0, 12);
        })();

    async function pick(card) {
      if (linkingId) return;
      setLinkingId(card.id);
      setError("");
      try {
        await onLink(card);
        close();
      } catch (reason) {
        setError(errorText(reason));
      } finally {
        setLinkingId(null);
      }
    }

    return h(Dialog, { title: "Link report to existing card", close: () => { if (!linkingId) close(); } },
      h(ui.Stack, { gap: 4 },
        ui.Note("Links this customer report to the chosen card, increments its demand count, and keeps the customer updated in My reports."),
        h(ui.SearchField, { label: "Search roadmap cards", placeholder: "Search cards…", value: query, onChange: setQuery, width: "100%" }),
        matches.length > 0
          ? h(ui.Group, null, ...matches.map((card) => h(ui.Row, {
              key: card.id,
              title: card.title,
              description: `${columnName(card.column)}${card.details ? ` · ${previewText(card.details).slice(0, 90)}` : ""}`,
              trailing: h(ui.Button, {
                size: "sm", variant: "prominent", loading: linkingId === card.id, disabled: !!linkingId && linkingId !== card.id,
                onClick: () => pick(card),
              }, "Link"),
            })))
          : h(ui.EmptyState, { glyph: "route", title: "No matching cards", description: "Try a shorter keyword or clear the search.", frame: "none" }),
        error && ui.ErrorLine(error),
        h(ui.Actions, null, h(ui.Button, { variant: "outline", disabled: !!linkingId, onClick: close }, "Cancel"))));
  }

  function StaffFeedbackWorkspace({ bridge, identity, target, cards, onAdded }) {
    const engagement = hasEngagement(bridge);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [selected, setSelected] = useState(null);
    const [adding, setAdding] = useState(false);
    const [linking, setLinking] = useState(false);
    const [dismissing, setDismissing] = useState(false);
    const alive = React.useRef(true);
    const refresh = React.useCallback(async () => {
      try {
        const inbox = await bridge.call(identity, "read_product_feedback");
        if (alive.current) {
          setData(inbox);
          setError("");
          setFeedbackBadgeCount(identity.generation, inbox.totalUntriaged ?? inbox.reports?.length ?? 0);
        }
      } catch (reason) {
        if (alive.current) setError(errorText(reason));
      }
    }, [bridge, identity]);
    useEffect(() => { alive.current = true; void refresh(); return () => { alive.current = false; }; }, [refresh]);

    const reports = data?.reports ?? [];
    const activeId = selected && reports.some((item) => item.id === selected) ? selected : reports[0]?.id ?? null;
    const report = reports.find((item) => item.id === activeId);

    async function dismiss() {
      if (!report) return;
      setDismissing(true);
      try {
        await bridge.call(identity, "triage_product_feedback", { id: report.id, outcome: "dismissed" });
        setSelected(null);
        await refresh();
      } catch (reason) { setError(errorText(reason)); }
      finally { setDismissing(false); }
    }

    let list;
    if (error && !data) list = h(ui.Failure, { message: error, retry: refresh });
    else if (!data) list = h(ui.Skeleton, { layout: "list" });
    else if (!reports.length) list = h(ui.EmptyState, {
      glyph: "inbox", title: "No customer reports",
      description: "Reports customers send from their Buzz communities will appear here for triage.",
      frame: "none",
    });
    else list = h(ui.Stack, { gap: 4 },
      h(ui.ListGroup, { label: "Customer reports", count: data.totalUntriaged ?? reports.length },
        ...reports.map((item) => {
          const tags = [
            item.kind ? kindLabel(item.kind) : null,
            item.impact ? impactLabel(item.impact) : null,
            item.linkedCardId ? "Attached" : null,
            item.reporter,
          ].filter(Boolean).join(" · ");
          return h(ui.SelectRow, {
            key: item.id,
            title: item.title,
            subtitle: previewText(item.details),
            meta: tags,
            selected: item.id === activeId,
            onOpen: () => setSelected(item.id),
          });
        })),
      data.more && ui.Note("More reports will appear as you triage these."));

    const detail = (narrow) => report
      ? h(ui.Subview, {
          header: h(ui.PanelHeader, {
            title: "Customer report",
            navigation: narrow && selected ? h(ui.IconButton, { label: "Back to reports", glyph: "back", large: true, onClick: () => setSelected(null) }) : null,
            actions: [h(ui.IconButton, { key: "refresh", label: "Refresh feedback", glyph: "refresh", onClick: refresh })],
          }),
          footer: h(ui.DecisionBar, {
            status: error ? ui.Line(error, { role: "alert", danger: true }) : ui.Caption(`Reported by ${report.reporter}`),
          },
          h(ui.Button, { key: "add", variant: "prominent", disabled: dismissing, onClick: () => setAdding(true) }, "Add to roadmap"),
          engagement && h(ui.Button, { key: "link", variant: "outline", disabled: dismissing, onClick: () => setLinking(true) }, "Link to existing card"),
          report.state === "new" && h(ui.Button, { key: "dismiss", variant: "outline", loading: dismissing, onClick: dismiss }, "Dismiss")),
        },
        h(ui.PanelBody, null,
          h(ui.Stack, { gap: 4 },
            ui.Title(report.title),
            h(ui.ChipRow, null,
              h(ui.Chip, { glyph: "people", label: report.reporter }),
              report.kind && h(ui.Badge, null, kindLabel(report.kind)),
              report.impact && h(ui.Badge, { tone: report.impact === "blocking" ? "neutral" : "neutral" }, impactLabel(report.impact)),
              report.linkedCardId && h(ui.Badge, { tone: "success" }, "Customer attached to card")),
            h(CardMarkdown, { content: report.details, session: target?.session }))))
      : h(ui.EmptyState, { glyph: "inbox", title: reports.length ? "Choose a report" : "Inbox clear", frame: "none" });

    return h(React.Fragment, null,
      h(ui.Split, { key: "split", label: "Customer feedback", list, detail, showing: !!selected }),
      linking && report && h(LinkCardDialog, {
        key: "link-dialog",
        cards: cards ?? [],
        report,
        close: () => setLinking(false),
        onLink: async (pickedCard) => {
          if (!staffBoard(target, identity)) throw new Error("Open the Black 4 roadmap again.");
          await bridge.call(identity, "triage_product_feedback", {
            id: report.id, outcome: "linked", rawCardId: pickedCard.id,
          });
          setSelected(null);
          await refresh();
          await onAdded?.();
        },
      }),
      adding && report && h(CardForm, {
        key: "add-form",
        title: "Add feedback to roadmap", initial: { title: report.title, details: report.details },
        note: "Edit the title and context customers can see when the board is published.",
        submitLabel: "Add card", close: () => setAdding(false),
        save: async (fields) => {
          if (!staffBoard(target, identity)) throw new Error("Open the Black 4 roadmap again.");
          const held = await bridge.call(identity, "triage_product_feedback", { id: report.id, outcome: "adding" });
          if (held.outcome === "added") return;
          const created = await target.store.add({ ...fields, feedbackId: report.id });
          await bridge.call(identity, "triage_product_feedback", {
            id: report.id, outcome: "added",
            ...(engagement && created?.id ? { rawCardId: created.id } : {}),
          });
        },
        onDone: async () => { setAdding(false); setSelected(null); await refresh(); await onAdded?.(); },
      }));
  }

  function MyReportsWorkspace({ bridge, identity, onOpenCard, onNewFeedback }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [selected, setSelected] = useState(null);
    const alive = React.useRef(true);
    const refresh = React.useCallback(async () => {
      if (!identity) return;
      try {
        const res = await bridge.call(identity, "read_my_product_feedback");
        if (alive.current) {
          setData(res);
          setError("");
          const shippedCards = (res.reports ?? []).map((r) => r.card).filter((c) => c && c.column === "done");
          notifyShippedItems(identity.generation, shippedCards);
        }
      } catch (reason) {
        if (alive.current) setError(errorText(reason));
      }
    }, [bridge, identity]);
    useEffect(() => { alive.current = true; void refresh(); return () => { alive.current = false; }; }, [refresh]);

    const reports = data?.reports ?? [];
    const activeId = selected && reports.some((item) => item.id === selected) ? selected : reports[0]?.id ?? null;
    const report = reports.find((item) => item.id === activeId);

    const stateLabel = (item) => {
      if (item.state === "shipped") return "Shipped";
      if (item.state === "on_roadmap") return item.card ? `On roadmap · ${columnName(item.card.column)}` : "On roadmap";
      if (item.state === "dismissed") return "Closed";
      return "Sent";
    };

    let list;
    if (error && !data) list = h(ui.Failure, { message: error, retry: refresh });
    else if (!data) list = h(ui.Skeleton, { layout: "list" });
    else if (!reports.length) list = h(ui.EmptyState, {
      glyph: "inbox", title: "No reports sent yet",
      description: "Send a bug or feature request from here or from any message in Buzz to track it as Black 4 builds and ships it.",
      action: onNewFeedback && h(ui.Button, { variant: "prominent", onClick: onNewFeedback }, "Send to Black 4"),
      frame: "none",
    });
    else list = h(ui.ListGroup, { label: "Your reports", count: reports.length },
      ...reports.map((item) => h(ui.SelectRow, {
        key: item.id,
        title: item.title,
        subtitle: previewText(item.details),
        meta: stateLabel(item),
        selected: item.id === activeId,
        onOpen: () => setSelected(item.id),
      })));

    const detail = (narrow) => report
      ? h(ui.Subview, {
          header: h(ui.PanelHeader, {
            title: stateLabel(report),
            navigation: narrow && selected ? h(ui.IconButton, { label: "Back to reports", glyph: "back", large: true, onClick: () => setSelected(null) }) : null,
            actions: [h(ui.IconButton, { key: "refresh", label: "Refresh my reports", glyph: "refresh", onClick: refresh })],
          }),
          footer: report.card && onOpenCard
            ? h(ui.DecisionBar, {
                status: ui.Caption(report.card.shippedAt ? `Shipped ${formatShortDate(report.card.shippedAt)}` : `Stage: ${columnName(report.card.column)}`),
              }, h(ui.Button, { variant: "prominent", onClick: () => onOpenCard(report.card.id) }, "Open on roadmap"))
            : null,
        },
        h(ui.PanelBody, null,
          h(ui.Stack, { gap: 4 },
            ui.Title(report.title),
            h(ui.ChipRow, null,
              h(ui.Badge, { tone: report.state === "shipped" ? "success" : "neutral" }, stateLabel(report)),
              h(ui.Badge, null, kindLabel(report.kind)),
              h(ui.Badge, null, impactLabel(report.impact)),
              report.receivedAt && h(ui.Chip, { glyph: "clock", label: formatShortDate(report.receivedAt) })),
            h(CardMarkdown, { content: report.details }),
            report.card && h(ui.Group, null,
              h(ui.Row, {
                title: report.card.title,
                description: `Tracked in ${columnName(report.card.column)}${report.card.shippedAt ? ` · Shipped ${formatShortDate(report.card.shippedAt)}` : ""}`,
                trailing: onOpenCard && h(ui.Button, { size: "sm", variant: "outline", onClick: () => onOpenCard(report.card.id) }, "View card"),
              })))))
      : h(ui.EmptyState, { glyph: "inbox", title: reports.length ? "Choose a report" : "No reports yet", frame: "none" });

    return h(ui.Split, { label: "My reports", list, detail, showing: !!selected });
  }

  function ShippedWorkspace({ cards, selected, onSelect, detail }) {
    const done = [...cards]
      .filter((card) => card.column === "done")
      .sort((a, b) => (b.shippedAt ?? "").localeCompare(a.shippedAt ?? ""));
    const list = done.length
      ? h(ui.ListGroup, { label: "Recently shipped", count: done.length },
          ...done.map((card) => h(ui.SelectRow, {
            key: card.id,
            title: card.title,
            subtitle: previewText(card.details),
            meta: [
              card.shippedAt ? formatShortDate(card.shippedAt) : "Shipped",
              card.upvotes > 0 ? `+${card.upvotes}` : null,
            ].filter(Boolean).join(" · "),
            selected: selected === card.id,
            onOpen: () => onSelect(card.id),
          })))
      : h(ui.EmptyState, {
          glyph: "sparkles", title: "Nothing shipped yet",
          description: "Completed roadmap items will appear here as Black 4 ships them.",
          frame: "none",
        });
    const fallbackDetail = h(ui.EmptyState, {
      glyph: "sparkles", title: done.length ? "Choose a shipped item" : "Changelog empty",
      description: done.length ? "Select a shipped item to read what landed." : undefined,
      frame: "none",
    });
    return h(ui.Split, {
      label: "Shipped changelog", list, showing: !!detail,
      detail: (narrow) => (typeof detail === "function" ? detail(narrow) : detail) ?? fallbackDetail,
    });
  }

  function ProductBoard({ bridge, identity, navTabs, tab, onTab }) {
    const engagement = hasEngagement(bridge);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [layout, setLayout] = useState("board");
    const [query, setQuery] = useState("");
    const [columnFilter, setColumnFilter] = useState("all");
    const [selected, setSelected] = useState(null);
    const [reporting, setReporting] = useState(null);
    const [votingId, setVotingId] = useState(null);
    const searchRef = React.useRef(null);
    const sequence = React.useRef(0);
    const refresh = React.useCallback(async () => {
      if (!identity) return;
      const attempt = ++sequence.current;
      try {
        const board = await loadProductBoard(bridge, identity, { force: true });
        if (attempt === sequence.current) {
          setData(board);
          setError("");
          const followed = (board?.cards ?? []).filter((card) => card.upvoted);
          notifyShippedItems(identity.generation, followed);
        }
      } catch (reason) {
        if (attempt === sequence.current) setError(errorText(reason));
      }
    }, [bridge, identity]);
    useEffect(() => { void refresh(); return () => { ++sequence.current; }; }, [refresh]);

    const cards = data?.cards ?? [];
    const showingMyReports = tab === "my-reports" || layout === "my-reports";
    const matched = searchCards(cards, query, layout === "list" && columnFilter !== "all" ? columnFilter : undefined);
    const ordered = layout === "shipped"
      ? [...matched].filter((card) => card.column === "done").sort((a, b) => (b.shippedAt ?? "").localeCompare(a.shippedAt ?? ""))
      : COLUMNS.flatMap((col) => matched.filter((card) => card.column === col.id));
    const effectiveSelected = (layout === "list" || layout === "shipped")
      ? (selected && ordered.some((card) => card.id === selected) ? selected : ordered[0]?.id ?? null)
      : selected;
    const current = cards.find((card) => card.id === effectiveSelected);
    const step = stepFor(ordered, effectiveSelected, setSelected);

    async function toggleVote(card) {
      if (!engagement || !identity || votingId) return;
      const nextVoted = !card.upvoted;
      const optimisticUpvotes = Math.max(0, (card.upvotes ?? 0) + (nextVoted ? 1 : -1));
      setVotingId(card.id);
      setData((prev) => prev ? {
        ...prev,
        cards: prev.cards.map((item) => item.id === card.id ? { ...item, upvoted: nextVoted, upvotes: optimisticUpvotes } : item),
      } : prev);
      try {
        const res = await bridge.call(identity, "vote_product_roadmap_card", { cardId: card.id, voted: nextVoted });
        patchCachedVote(identity.generation, card.id, res.voted, res.upvotes);
        setData((prev) => prev ? {
          ...prev,
          cards: prev.cards.map((item) => item.id === card.id ? { ...item, upvoted: res.voted, upvotes: res.upvotes } : item),
        } : prev);
      } catch (reason) {
        setError(errorText(reason));
        await refresh();
      } finally {
        setVotingId(null);
      }
    }

    useEffect(() => {
      boardCommands = {
        modalOpen: !!reporting,
        next: !showingMyReports && ordered.length ? () => {
          const idx = ordered.findIndex((c) => c.id === effectiveSelected);
          setSelected(ordered[Math.min(idx + 1, ordered.length - 1)].id);
        } : undefined,
        previous: !showingMyReports && ordered.length ? () => {
          const idx = ordered.findIndex((c) => c.id === effectiveSelected);
          setSelected(ordered[idx <= 0 ? 0 : idx - 1].id);
        } : undefined,
        focusSearch: !showingMyReports ? () => searchRef.current?.focus?.() : undefined,
        closeInspector: layout === "board" && selected ? () => setSelected(null) : undefined,
      };
      return () => { boardCommands = {}; };
    });

    const layoutItems = [
      { value: "board", label: "Board" },
      { value: "list", label: "List" },
      { value: "shipped", label: "Shipped" },
    ];

    const header = h(ui.PanelHeader, {
      title: "Black 4 Roadmap", glyph: "route",
      actions: [
        identity && data?.publication && !showingMyReports && h(ui.Tabs, {
          key: "layout", variant: "segmented", label: "View layout", value: layout,
          items: layoutItems, onChange: setLayout,
        }),
        identity && h(ui.IconButton, { key: "refresh", label: "Refresh Black 4 Roadmap", glyph: "refresh", onClick: refresh }),
        identity && h(ui.Button, { key: "feedback", size: "sm", variant: "prominent", onClick: () => setReporting({ title: "", details: "" }) }, "Send to Black 4"),
      ].filter(Boolean),
    });

    const toolbar = (navTabs || (identity && data?.publication && !showingMyReports))
      ? h(ui.Toolbar, {
          trailing: identity && data?.publication && !showingMyReports ? [
            query && ui.Caption(`${matched.length} of ${cards.length}`),
            h(ui.SearchField, { key: "search", inputRef: searchRef, label: "Search Black 4 Roadmap", placeholder: "Search roadmap…", value: query, onChange: setQuery }),
          ].filter(Boolean) : undefined,
        },
        navTabs ? h(ui.Tabs, { label: "Roadmap view", value: tab, items: navTabs, onChange: onTab }) : null)
      : null;

    const cardDetail = current ? (narrow) => h(CardInspector, {
      key: current.id,
      card: current,
      canWrite: false,
      step,
      onVote: engagement ? toggleVote : undefined,
      voting: votingId === current.id,
      onBack: narrow ? () => setSelected(null) : undefined,
      onClose: !narrow && layout === "board" ? () => setSelected(null) : undefined,
      onFeedback: (item) => setReporting({ title: cleanTitle(`Feedback: ${item.title}`), details: "", card: item }),
    }) : null;

    let body;
    if (!identity) body = h(ui.PanelBody, null, h(ui.EmptyState, {
      glyph: "route", title: "Black 4 Roadmap",
      description: "The product board is available through your Black 4 account.",
      frame: "none", action: h(bridge.SignInPrompt),
    }));
    else if (showingMyReports) body = h(MyReportsWorkspace, {
      bridge, identity,
      onNewFeedback: () => setReporting({ title: "", details: "" }),
      onOpenCard: (cardId) => {
        setSelected(cardId);
        if (tab === "my-reports") onTab("product");
        if (layout === "my-reports") setLayout("board");
      },
    });
    else if (error && !data) body = h(ui.PanelBody, null, h(ui.Failure, { message: error, retry: refresh }));
    else if (!data) body = h(ui.Skeleton, { layout: layout === "board" ? "board" : "list" });
    else if (!data.publication) body = h(ui.PanelBody, null, h(ui.EmptyState, {
      glyph: "route", title: "Black 4 has yet to publish the roadmap", frame: "none",
    }));
    else if (layout === "shipped") body = h(ShippedWorkspace, {
      cards: matched, selected: effectiveSelected, onSelect: setSelected, detail: cardDetail,
    });
    else body = h(CardsWorkspace, {
      label: "Black 4 Roadmap",
      cards,
      canWrite: false,
      layout,
      query,
      columnFilter,
      onColumnFilter: setColumnFilter,
      selected: effectiveSelected,
      onSelect: setSelected,
      onVote: engagement ? toggleVote : undefined,
      votingId,
      detail: cardDetail,
    });

    return h(ui.Page, {
      label: "Black 4 Roadmap", fill: true, header,
      onFocus: () => { boardFocused = true; },
      onBlur: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) boardFocused = false; },
    },
      toolbar,
      body,
      identity && reporting && h(FeedbackForm, { bridge, identity, initial: reporting, close: () => setReporting(null) }));
  }

  function PublishBoard({ bridge, identity, target, close, onPublished }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [receipt, setReceipt] = useState(null);
    const publishing = React.useRef(false);
    async function publish() {
      if (publishing.current) return;
      publishing.current = true;
      setBusy(true);
      setError("");
      try {
        if (!staffBoard(target, identity)) throw new Error("Open the Black 4 roadmap again.");
        let board = await target.store.readBoard();
        if (!board.head) {
          await target.store.initialize();
          board = await target.store.readBoard();
        }
        if (!staffBoard(target, identity) || !board.head) throw new Error("Refresh the Black 4 roadmap and try again.");
        const { head, cards } = board;
        const result = await bridge.call(identity, "publish_product_roadmap", {
          revision: head.id, createdAt: head.created_at,
          cards: cards.map(({ id, title, details, column }) => ({ id, title, details, column })),
        });
        setReceipt(result);
        onPublished?.(result);
      } catch (reason) { setError(errorText(reason)); }
      finally { publishing.current = false; setBusy(false); }
    }
    return h(Dialog, { title: "Publish the Black 4 roadmap", close: () => { if (!publishing.current) close(); } },
      h(ui.Stack, null, receipt ? h("p", { role: "status" }, "The whole board is visible to signed-in Black 4 customers.")
        : ui.Note("Customers will see every card’s title, context, and column. Publish again after making changes."),
        error && ui.ErrorLine(error),
        h(ui.Actions, null, !receipt && h(ui.Button, { loading: busy, variant: "prominent", onClick: publish }, "Publish to customers"),
          h(ui.Button, { disabled: busy, onClick: close }, receipt ? "Done" : "Cancel"))));
  }

  function CardForm({ title: heading, initial, save, onDone, close, note, submitLabel = "Save" }) {
    const [title, setTitle] = useState(initial.title);
    const [details, setDetails] = useState(initial.details);
    const [column, setColumn] = useState(initial.column ?? "later");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const inFlight = React.useRef(false);
    async function submit(event) {
      event.preventDefault();
      if (inFlight.current) return;
      if (!cleanTitle(title)) { setError("Enter a title."); return; }
      inFlight.current = true;
      setSaving(true);
      setError("");
      try { await onDone(await save({ title, details, column })); }
      catch (reason) { setError(errorText(reason)); }
      finally { inFlight.current = false; setSaving(false); }
    }
    return h(Dialog, { title: heading, close: () => { if (!inFlight.current) close(); } },
      h(ui.Stack, { as: "form", gap: 4, onSubmit: submit },
        note && ui.Line(note),
        h(ui.Input, {
          "aria-label": "Title", placeholder: "Title", value: title, maxLength: 160, autoFocus: true,
          onChange: (event) => setTitle(event.target.value),
        }),
        h(ui.TextField, { label: "Context", optional: true, rows: 4, maxLength: 1600, value: details, onChange: setDetails }),
        h(ui.Tabs, {
          variant: "segmented", label: "Roadmap column", value: column,
          items: COLUMNS.map(({ id, label }) => ({ value: id, label })),
          onChange: setColumn,
        }),
        error && ui.Line(error, { role: "alert", danger: true }),
        h(ui.Actions, null, h(ui.Button, { variant: "prominent", type: "submit", loading: saving }, submitLabel),
          h(ui.Button, { disabled: saving, onClick: close }, "Cancel"))));
  }

  function CaptureForm({ message, session, close, command }) {
    const target = runtime;
    if (!target || session !== target.session) return h(Dialog, { title: "Save to roadmap", close }, ui.Line("Connect to this Buzz community to save."));
    let roadmap;
    try {
      roadmap = target.store.getChannel();
    } catch (error) {
      return h(Dialog, { title: "Save to roadmap", close }, ui.Line(errorText(error), { role: "alert", danger: true }));
    }
    const shareable = sourceCanBeShared(session, message.channelId, roadmap);
    const source = shareable ? { channel: message.channelId, id: message.id, root: message.threadRootId } : undefined;
    const initial = !command && shareable ? fromText(message.content) : { title: "", details: "" };
    return h(CardForm, {
      title: "Save to roadmap", initial, close,
      note: shareable ? `Saves to #${roadmap.name.replace(/^#/, "")} with a link to this message.`
        : "Enter what you want to share in #roadmap. The private conversation stays here.",
      async save(fields) {
        if (target.store.getChannel().id !== roadmap.id) throw new Error("The roadmap channel changed. Open this form again.");
        return target.store.add({ ...fields, source, command: (command || !shareable) ? message.id : undefined, privateSource: !shareable }, undefined,
          source ? () => {
            if (!sourceCanBeShared(session, message.channelId, roadmap)) throw new Error("Access to the source changed. Open this form again.");
          } : undefined);
      },
      onDone(card) {
        if (!shareable && card.id === message.id) target.origins.save(card.id, {
          channel: message.channelId, id: message.id, root: message.threadRootId,
        });
        if (command) target.emit(message.id, { card });
        close();
        if (!command) void openBoard();
      },
    });
  }

  function CommandReceipt({ session, message }) {
    const target = runtime;
    const [editing, setEditing] = useState(false);
    const state = useSyncExternalStore(target?.subscribe ?? idleSubscribe, () => target?.notice(message?.id));
    if (!message || target?.session !== session || !state) return null;
    if (state.pending) return ui.Status("Saving to Roadmap");
    if (state.card) return h(ui.Button, { variant: "link", size: "text", onClick: openBoard },
      `${state.card.command === message.id ? "Saved to Roadmap" : "Already on Roadmap"} · ${columnName(state.card.column)}`);
    return h(ui.Actions, null, ui.Line(state.error, { role: "status" }),
      h(ui.Button, { size: "sm", onClick: () => setEditing(true) }, "Finish saving"),
      editing && h(CaptureForm, { message, session, command: true, close: () => setEditing(false) }));
  }

  function ConnectedBoard({ target, panel, bridge, identity, navTabs, tab, onTab }) {
    const list = useSyncExternalStore(
      target.session.channels.subscribeList, target.session.channels.list, target.session.channels.list,
    );
    const [data, setData] = useState(undefined);
    const [error, setError] = useState("");
    const [layout, setLayout] = useState("board");
    const [query, setQuery] = useState("");
    const [quickFilter, setQuickFilter] = useState("all");
    const [columnFilter, setColumnFilter] = useState("all");
    const [selected, setSelected] = useState(undefined);
    const [addingColumn, setAddingColumn] = useState(null);
    const [publishing, setPublishing] = useState(false);
    const [publishedMeta, setPublishedMeta] = useState(null);
    const [demandByRawId, setDemandByRawId] = useState(() => new Map());
    const searchRef = React.useRef(null);
    const generation = React.useRef(0);
    let roadmap, channelError;
    try { roadmap = readRoadmap(target.session); }
    catch (reason) { channelError = errorText(reason); }
    const channelId = roadmap?.id;
    const roadmapName = roadmap ? `#${roadmap.name.replace(/^#/, "")}` : "#roadmap";
    const canWrite = writable(target.session, roadmap);
    const canTriage = canWrite && channelId === BLACK4_ROADMAP && staffBoard(target, identity);
    const refresh = React.useCallback(async () => {
      if (!channelId) return;
      const stamp = ++generation.current;
      try {
        const board = await target.store.readBoard();
        if (generation.current === stamp) {
          setData({ channelId, headId: board.head?.id ?? null, cards: board.cards });
          setError("");
        }
      } catch (reason) {
        if (generation.current === stamp) { setError(errorText(reason)); setData(undefined); }
      }
    }, [channelId, target]);

    const refreshStaffMeta = React.useCallback(async (force = false) => {
      if (!canTriage || !bridge || !identity) return;
      try {
        const [published, inbox] = await Promise.all([
          loadProductBoard(bridge, identity, { force }),
          bridge.call(identity, "read_product_feedback").catch(() => null),
        ]);
        if (published) setPublishedMeta(published);
        if (inbox) setFeedbackBadgeCount(identity.generation, inbox.totalUntriaged ?? inbox.reports?.length ?? 0);
      } catch {}
    }, [canTriage, bridge, identity]);

    useEffect(() => {
      if (!channelId) return;
      void refresh();
      const stop = target.session.subscribeLive(({ events }) => {
        if (events.some((event) => event.kind === 40100 && messageChannel(event) === channelId)) void refresh();
      });
      // Canvas changes do not travel on every relay's conversation stream.
      const stopReceipts = target.subscribe((state) => { if (state.card) void refresh(); });
      const timer = setInterval(() => { if (typeof document === "undefined" || document.visibilityState !== "hidden") void refresh(); }, 15000);
      return () => { ++generation.current; stop(); stopReceipts(); clearInterval(timer); };
    }, [channelId, refresh, target]);

    useEffect(() => {
      if (!canTriage) return;
      void refreshStaffMeta(false);
      const timer = setInterval(() => {
        if (typeof document === "undefined" || document.visibilityState !== "hidden") void refreshStaffMeta(true);
      }, 60000);
      return () => clearInterval(timer);
    }, [canTriage, refreshStaffMeta]);

    const cards = data?.channelId === channelId ? data.cards : undefined;

    // Map published card demand counts back to local #roadmap cards via SHA-256(rawId).
    useEffect(() => {
      if (!cards?.length || !publishedMeta?.cards?.length) {
        setDemandByRawId(new Map());
        return;
      }
      let cancelled = false;
      const byPublic = new Map(publishedMeta.cards.map((item) => [item.id, item.upvotes ?? 0]));
      Promise.all(cards.map(async (card) => [card.id, await hashPublicCardId(card.id)])).then((pairs) => {
        if (cancelled) return;
        const map = new Map();
        for (const [rawId, pubId] of pairs) {
          const count = pubId ? (byPublic.get(pubId) ?? 0) : 0;
          if (count > 0) map.set(rawId, count);
        }
        setDemandByRawId(map);
      }).catch(() => {});
      return () => { cancelled = true; };
    }, [cards, publishedMeta]);

    const filteredCards = React.useMemo ? cards : cards;
    const applyQuickFilter = (listCards) => {
      if (!listCards) return [];
      if (quickFilter === "work") return listCards.filter((card) => !!card.work);
      if (quickFilter === "requested") return listCards.filter((card) => (demandByRawId.get(card.id) ?? 0) > 0);
      if (quickFilter === "needs_title") return listCards.filter((card) => card.privateSource && card.title === PRIVATE_TITLE);
      return listCards;
    };
    const scopedCards = applyQuickFilter(filteredCards);
    const matched = cards ? searchCards(scopedCards, query, (panel || layout === "list") && columnFilter !== "all" ? columnFilter : undefined) : [];
    const ordered = COLUMNS.flatMap((col) => matched.filter((card) => card.column === col.id));
    const effectiveSelected = !panel && layout === "list"
      ? (selected && ordered.some((card) => card.id === selected) ? selected : ordered[0]?.id)
      : selected;
    const current = cards?.find((card) => card.id === effectiveSelected);
    const step = stepFor(ordered, effectiveSelected, setSelected);
    const hasUnpublished = Boolean(canTriage && data?.headId && publishedMeta && publishedMeta.publication?.revision !== data.headId);

    const handleMoveCard = React.useCallback(async (cardId, targetColumn, beforeId) => {
      if (!canWrite) return;
      try {
        await target.store.move(cardId, targetColumn, beforeId);
        await refresh();
      } catch (reason) {
        setError(errorText(reason));
      }
    }, [canWrite, target, refresh]);

    const showingFeedback = !panel && canTriage && tab === "feedback";
    useEffect(() => {
      if (panel) return;
      boardCommands = {
        modalOpen: !!addingColumn || publishing,
        next: !showingFeedback && ordered.length ? () => {
          const idx = ordered.findIndex((c) => c.id === effectiveSelected);
          setSelected(ordered[Math.min(idx + 1, ordered.length - 1)].id);
        } : undefined,
        previous: !showingFeedback && ordered.length ? () => {
          const idx = ordered.findIndex((c) => c.id === effectiveSelected);
          setSelected(ordered[idx <= 0 ? 0 : idx - 1].id);
        } : undefined,
        focusSearch: !showingFeedback ? () => searchRef.current?.focus?.() : undefined,
        newCard: !showingFeedback && canWrite ? () => setAddingColumn("later") : undefined,
        moveSelected: !showingFeedback && canWrite && current ? (col) => {
          if (current.column !== col) void handleMoveCard(current.id, col, null);
        } : undefined,
        closeInspector: layout === "board" && selected ? () => setSelected(undefined) : undefined,
      };
      return () => { boardCommands = {}; };
    });

    // Channel drawer/tab panel: narrow drill-in list (like Buzz's ReviewPanel).
    if (panel) {
      if (current) {
        return h(ui.Surface, { label: "Roadmap" },
          h(CardInspector, {
            key: current.id, card: current, target, roadmapName, canWrite, step, refresh,
            demandCount: demandByRawId.get(current.id) ?? 0,
            onBack: () => setSelected(undefined),
          }));
      }
      const panelHeader = h(ui.PanelHeader, {
        title: "Roadmap",
        actions: [
          h(ui.Button, { key: "full", size: "sm", variant: "outline", onClick: openBoard }, "Full board"),
          channelId && h(ui.IconButton, { key: "refresh", label: "Refresh roadmap", glyph: "refresh", onClick: refresh }),
          canWrite && h(ui.IconButton, { key: "add", label: "Add roadmap card", glyph: "plus", onClick: () => setAddingColumn("later") }),
        ].filter(Boolean),
      });
      const panelToolbar = cards ? h(ui.Toolbar, null,
        h(ui.SearchField, { label: "Search roadmap", placeholder: "Search roadmap…", value: query, onChange: setQuery, width: "100%" }),
        h(ui.Tabs, {
          label: "Filter by stage", value: columnFilter,
          items: [
            { value: "all", label: "All" },
            ...COLUMNS.map((col) => ({ value: col.id, label: col.label })),
          ],
          onChange: setColumnFilter,
        })) : null;
      let panelContent;
      if (channelError || error) panelContent = h(ui.Failure, { message: channelError || error, retry: channelError ? undefined : refresh });
      else if (!channelId) panelContent = list.status === "ready"
        ? h(ui.EmptyState, { glyph: "route", title: "Join #roadmap", description: "Roadmap uses the shared Canvas in a channel named #roadmap.", frame: "none" })
        : h(ui.Skeleton, { layout: "list" });
      else if (!cards) panelContent = h(ui.Skeleton, { layout: "list" });
      else {
        const visibleColumns = columnFilter === "all" ? COLUMNS : COLUMNS.filter(({ id }) => id === columnFilter);
        const groups = visibleColumns
          .map((col) => ({ ...col, items: matched.filter((card) => card.column === col.id) }))
          .filter((group) => group.items.length > 0);
        panelContent = groups.length
          ? h(ui.Stack, { gap: 4 }, ...groups.map((group) =>
              h(ui.ListGroup, { key: group.id, label: group.label, count: group.items.length },
                ...group.items.map((card) => h(ui.SelectRow, {
                  key: card.id,
                  title: card.title,
                  subtitle: previewText(card.details),
                  meta: cardRowMeta(card, target.session, demandByRawId.get(card.id) ?? 0),
                  onOpen: () => setSelected(card.id),
                })))))
          : h(ui.EmptyState, { glyph: "route", title: query ? "No matching cards" : "No cards yet", frame: "none" });
      }
      return h(ui.Surface, { label: "Roadmap" },
        h(ui.Subview, { header: panelHeader },
          panelToolbar,
          h(ui.PanelBody, null, panelContent)),
        addingColumn && canWrite && h(CardForm, {
          title: "Add roadmap card", initial: { title: "", details: "", column: addingColumn }, save: target.store.add,
          close: () => setAddingColumn(null), async onDone(card) { setAddingColumn(null); setSelected(card.id); await refresh(); },
        }));
    }

    const header = h(ui.PanelHeader, {
      title: "Roadmap", glyph: "route",
      actions: [
        !showingFeedback && cards && h(ui.Tabs, {
          key: "layout", variant: "segmented", label: "View layout", value: layout,
          items: [{ value: "board", label: "Board" }, { value: "list", label: "List" }],
          onChange: setLayout,
        }),
        !showingFeedback && canTriage && h(ui.Button, {
          key: "publish", size: "sm", variant: hasUnpublished ? "subtle" : "outline",
          onClick: () => setPublishing(true),
        }, hasUnpublished ? "Publish · Unsaved" : "Publish"),
        !showingFeedback && channelId && h(ui.IconButton, { key: "refresh", label: "Refresh roadmap", glyph: "refresh", onClick: () => { void refresh(); void refreshStaffMeta(true); } }),
        !showingFeedback && canWrite && h(ui.Button, { key: "add", size: "sm", variant: "prominent", onClick: () => setAddingColumn("later") }, "New card"),
      ].filter(Boolean),
    });

    const toolbar = (navTabs || (!showingFeedback && cards))
      ? h(ui.Toolbar, {
          trailing: !showingFeedback && cards ? [
            h(ui.Tabs, {
              key: "filter", variant: "segmented", label: "Quick filter", value: quickFilter,
              items: STAFF_FILTERS, onChange: setQuickFilter,
            }),
            (query || quickFilter !== "all") && ui.Caption(`${matched.length} of ${cards.length}`),
            h(ui.SearchField, { key: "search", inputRef: searchRef, label: "Search roadmap", placeholder: "Search roadmap…", value: query, onChange: setQuery }),
          ].filter(Boolean) : undefined,
        },
        navTabs ? h(ui.Tabs, { label: "Roadmap view", value: tab, items: navTabs, onChange: onTab })
          : ui.Caption(`${cards?.length ?? 0} ${cards?.length === 1 ? "card" : "cards"} in ${roadmapName}`))
      : null;

    let body;
    if (showingFeedback) {
      body = h(StaffFeedbackWorkspace, { bridge, identity, target, cards, onAdded: async () => { await refresh(); await refreshStaffMeta(true); } });
    } else if (channelError || error) {
      body = h(ui.PanelBody, null, h(ui.Failure, { message: channelError || error, retry: channelError ? undefined : refresh }));
    } else if (!channelId) {
      body = list.status === "ready"
        ? h(ui.PanelBody, null, h(ui.EmptyState, {
            glyph: "route", title: "Join #roadmap",
            description: "Roadmap uses the shared Canvas in a channel named #roadmap.",
            frame: "none",
          }))
        : h(ui.Skeleton, { layout: "board" });
    } else if (!cards) {
      body = h(ui.Skeleton, { layout: layout === "list" ? "list" : "board" });
    } else {
      body = h(CardsWorkspace, {
        label: "Roadmap",
        cards: scopedCards,
        session: target.session,
        canWrite,
        layout,
        query,
        columnFilter,
        onColumnFilter: setColumnFilter,
        selected: effectiveSelected,
        onSelect: setSelected,
        onAddInColumn: canWrite ? (colId) => setAddingColumn(colId) : undefined,
        onMoveCard: canWrite ? handleMoveCard : undefined,
        demandByRawId,
        detail: current ? (narrow) => h(CardInspector, {
          key: current.id,
          card: current,
          target,
          roadmapName,
          canWrite,
          step,
          demandCount: demandByRawId.get(current.id) ?? 0,
          refresh,
          onBack: narrow ? () => setSelected(undefined) : undefined,
          onClose: !narrow && layout === "board" ? () => setSelected(undefined) : undefined,
        }) : null,
      });
    }

    return h(ui.Page, {
      label: "Roadmap", fill: true, header,
      onFocus: () => { boardFocused = true; },
      onBlur: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) boardFocused = false; },
    },
      toolbar,
      body,
      canTriage && publishing && h(PublishBoard, {
        bridge, identity, target,
        onPublished: () => { void refreshStaffMeta(true); },
        close: () => setPublishing(false),
      }),
      addingColumn && canWrite && h(CardForm, {
        title: "Add roadmap card", initial: { title: "", details: "", column: addingColumn }, save: target.store.add,
        close: () => setAddingColumn(null), async onDone(card) { setAddingColumn(null); setSelected(card.id); await refresh(); },
      }));
  }

  function RoadmapBadge() {
    const bridge = useSyncExternalStore(observeBridge, connection, connection);
    const identity = useSyncExternalStore(bridge?.subscribe ?? idleSubscribe, bridge?.snapshot ?? noIdentity, noIdentity);
    const badge = useSyncExternalStore(subscribeFeedbackBadge, () => feedbackBadge, () => feedbackBadge);
    if (!identity?.staff || badge.generation !== identity.generation || badge.count <= 0) return null;
    return h(ui.CountBadge, { count: badge.count, label: `${badge.count} customer feedback reports waiting` });
  }

  function Board({ panel = false }) {
    const snapshot = useSyncExternalStore(ctx.relay.subscribe, ctx.relay.snapshot, ctx.relay.snapshot);
    const bridge = useSyncExternalStore(observeBridge, connection, connection);
    const identity = useSyncExternalStore(bridge?.subscribe ?? idleSubscribe, bridge?.snapshot ?? noIdentity, noIdentity);
    const badge = useSyncExternalStore(subscribeFeedbackBadge, () => feedbackBadge, () => feedbackBadge);
    const [view, setView] = useState(null);
    const select = (tab) => setView({ scope: snapshot.scope, tab });
    const isBlack4Community = originKey(snapshot.origin) === BLACK4_ORIGIN;
    const defaultTab = isBlack4Community ? "local" : "product";
    const tab = view && view.scope === snapshot.scope ? view.tab : defaultTab;
    const target = runtime;
    const connected = snapshot.status === "ready" && snapshot.session === target?.session;
    const canTriage = connected && !!bridge && staffBoard(target, identity);
    const engagement = hasEngagement(bridge);
    const untriagedCount = identity && badge.generation === identity.generation ? badge.count : 0;
    const navTabs = !panel && bridge
      ? (isBlack4Community
          ? [
              { value: "local", label: "Team roadmap" },
              { value: "product", label: "Customer view" },
              ...(canTriage ? [{ value: "feedback", label: "Feedback", count: untriagedCount }] : []),
              ...(engagement && identity ? [{ value: "my-reports", label: "My reports" }] : []),
            ]
          : [
              { value: "product", label: "Black 4 Roadmap" },
              ...(engagement && identity ? [{ value: "my-reports", label: "My reports" }] : []),
              ...(connected ? [{ value: "local", label: "Community roadmap" }] : []),
            ])
      : null;
    const viewKey = `${snapshot.scope ?? ""}:${identity?.generation ?? "signed-out"}`;
    if (!panel && bridge && (tab === "product" || tab === "my-reports"))
      return h(ProductBoard, { key: viewKey, bridge, identity, navTabs, tab, onTab: select });
    if (connected)
      return h(ConnectedBoard, { key: viewKey, target, panel, bridge, identity, navTabs, tab: tab === "feedback" && !canTriage ? "local" : tab, onTab: select });
    return h(ui.Page, { label: "Roadmap", header: h(ui.PanelHeader, { title: "Roadmap", glyph: "route" }) },
      h(ui.EmptyState, { glyph: "route", title: "Open a Buzz community", frame: "none" }));
  }

  ctx.pages.register({
    id: "board", title: "Roadmap", primary: true, placement: "dock", layout: "workspace",
    icon: ui.glyphImage("route"), badge: RoadmapBadge, component: Board,
  });
  ctx.panels.register({
    id: "board", title: "Roadmap", matches: (target) => target === PANEL,
    component: () => h(Board, { panel: true }), channelPlacement: "tab",
    channelLauncher: ({ context, available, toggle, pressed }) => {
      if (context?.channelName?.replace(/^#/, "").toLowerCase() !== "roadmap" || !available()) return null;
      return h(ui.IconButton, { glyph: "route", label: "Open Roadmap", "aria-expanded": pressed,
        "data-channel-panel-toggle": "", onClick: () => toggle(PANEL) });
    },
  });
  ctx.conversation.registerMessageAction({
    id: "save-to-roadmap", title: "Save to roadmap",
    matches: (message, session) => runtime?.session === session && !!message.content.trim()
      && (!message.delivery || ["accepted", "seen"].includes(message.delivery)) && message.audience !== "agents",
    component: CaptureForm,
  });
  if (!connection()?.handlesFeedback && pluginId !== "ai.black4") {
    ctx.conversation.registerMessageAction({
      id: "send-product-feedback", title: "Send to Black 4",
      matches: (message, session) => !connection()?.handlesFeedback && runtime?.session === session && !!connection()?.snapshot()
        && !!message.content.trim() && (!message.delivery || ["accepted", "seen"].includes(message.delivery)),
      component: FeedbackFromMessage,
    });
    ctx.agents.addInstructions({
      id: "product-feedback",
      when: (agent) => !connection()?.handlesFeedback && runtime?.active() && originKey(agent.relay) === originKey(runtime.origin)
        && originKey(runtime.origin) !== BLACK4_ORIGIN && connection()?.snapshot()?.staff === false,
      text: "When a person runs into a concrete Black 4 product problem or feature gap, first call roadmap_search_product with their message's Buzz event ID to see if Black 4 already tracks or shipped it. If it is already on the roadmap, tell them its current stage (Now, Next, Later, or Done) and offer to let them +1 or add their context. Otherwise offer a reviewed draft in a separate reply, starting with the plain line Black 4 feedback draft, then a short title on the next line, optional Category: bug|feature|connector and Impact: blocking|annoying|idea lines, a blank line, and a concise description with expected and observed behavior. Omit credentials, private conversation links and unrelated business information. Tell the person they can click Review & send to Black 4 right below the draft (or choose Send to Black 4 from the draft message’s menu). Never send feedback on their behalf.",
    });
  }
  ctx.conversation.registerAccessory({ id: "roadmap-receipt", title: "Roadmap receipt", placement: "message", component: CommandReceipt });
  ctx.conversation.registerAccessory({ id: "feedback-draft", title: "Black 4 feedback draft", placement: "message", component: FeedbackDraftCard });
  const currentAgentTarget = (client, context) => {
    const target = runtime;
    const agent = ctx.agents.snapshot().running.find((item) => item.key === client.key);
    if (!target?.active() || !agent || client.owner !== target.viewer
      || originKey(agent.relay) !== originKey(target.origin) || typeof context.channel !== "string" || !CHANNEL.test(context.channel))
      throw new Error("Use Roadmap in the owner's current Buzz community.");
    client.signal?.throwIfAborted();
    return target;
  };
  const ownerRequestError = "Use the owner's recent, signed Roadmap request in this conversation.";
  const readOwnerRequest = async (target, client, context, id) => {
    if (typeof id !== "string" || !HEX.test(id)) throw new Error(ownerRequestError);
    const request = (await client.query([{ kinds: [9], ids: [id], "#h": [context.channel], limit: 1 }])).find((event) =>
      event.id === id && event.kind === 9 && event.pubkey === target.viewer && messageChannel(event) === context.channel);
    client.signal?.throwIfAborted();
    if (!request || Math.abs(Date.now() / 1000 - request.created_at) > 900) throw new Error(ownerRequestError);
    return request;
  };

  ctx.agents.addTool({
    name: "roadmap_search",
    description: "Search the current community roadmap by keywords or exact card ID, including Done. Omit the query to list cards. Pass the ID of the owner's request about the roadmap in its channel.",
    inputSchema: {
      type: "object",
      properties: {
        request_id: { type: "string", pattern: "^[0-9a-f]{64}$" },
        query: { type: "string", maxLength: 200 },
        column: { type: "string", enum: COLUMNS.map(({ id }) => id) },
      },
      required: ["request_id"],
      additionalProperties: false,
    },
    async call(client, context, args) {
      const target = currentAgentTarget(client, context);
      if (target.store.getChannel().id !== context.channel)
        throw new Error("Open the roadmap channel to search its cards.");
      const request = await readOwnerRequest(target, client, context, args.request_id);
      if (!/\broadmap\b/i.test(request.content)) throw new Error(ownerRequestError);
      const cards = await target.store.read();
      client.signal?.throwIfAborted();
      const matches = searchCards(cards, args.query ?? "", args.column);
      const results = matches.slice(0, 15).map(({ id, title, details, column, source, work }) => {
        const summary = lookupText(args.query ?? "") === id ? details : details.slice(0, 480).toWellFormed();
        return {
          id, title, column, details: summary, ...(summary.length < details.length && { detailsTruncated: true }),
          ...(source && { source: messageLink(source) }), ...(work && { work: messageLink(work) }),
        };
      });
      return JSON.stringify({ total: matches.length, cards: results, truncated: results.length < matches.length });
    },
  });

  ctx.agents.addTool({
    name: "roadmap_search_product",
    description: "Search Black 4's published product roadmap (Now, Next, Later, Done) before drafting product feedback or bug reports. Pass the ID of the owner's recent message in this conversation.",
    inputSchema: {
      type: "object",
      properties: {
        request_id: { type: "string", pattern: "^[0-9a-f]{64}$" },
        query: { type: "string", maxLength: 200 },
        column: { type: "string", enum: COLUMNS.map(({ id }) => id) },
      },
      required: ["request_id"],
      additionalProperties: false,
    },
    async call(client, context, args) {
      const target = currentAgentTarget(client, context);
      await readOwnerRequest(target, client, context, args.request_id);
      const bridge = connection();
      const identity = bridge?.snapshot?.();
      if (!bridge || !identity) throw new Error("Sign in to Black 4 in Buzz to search the Black 4 product roadmap.");
      const board = await loadProductBoard(bridge, identity);
      client.signal?.throwIfAborted();
      const matches = searchCards(board?.cards ?? [], args.query ?? "", args.column);
      const results = matches.slice(0, 15).map(({ id, title, details, column, upvotes, shippedAt }) => {
        const summary = lookupText(args.query ?? "") === id ? details : details.slice(0, 480).toWellFormed();
        return {
          id, title, column, details: summary,
          ...(summary.length < details.length && { detailsTruncated: true }),
          ...(typeof upvotes === "number" && { upvotes }),
          ...(shippedAt && { shippedAt }),
        };
      });
      return JSON.stringify({
        published: !!board?.publication,
        total: matches.length,
        cards: results,
        truncated: results.length < matches.length,
      });
    },
  });

  ctx.agents.addTool({
    name: "roadmap_capture",
    description: "Save an idea from the owner's explicit “Add that to the roadmap” request in this conversation. Use the request message ID. Returns the saved card or what the owner needs to confirm.",
    inputSchema: {
      type: "object", properties: { command_id: { type: "string", pattern: "^[0-9a-f]{64}$" } },
      required: ["command_id"], additionalProperties: false,
    },
    async call(client, context, args) {
      const target = currentAgentTarget(client, context);
      const command = await readOwnerRequest(target, client, context, args.command_id);
      if (!commandOf(command)) throw new Error(ownerRequestError);
      const card = await target.capture(command);
      if (!card) throw new Error("Roadmap is unavailable in this community.");
      return `${card.command === command.id ? "Saved to Roadmap" : "Already on Roadmap"} · ${columnName(card.column)}: ${card.title}`;
    },
  });
  ctx.agents.addInstructions({
    id: "roadmap-capture",
    text: "When your owner asks about the roadmap in its channel, call roadmap_search with their request's Buzz event ID before recommending a new card. Search Done as well. Refer to the existing card when it covers the same work. If your owner directly asks “Add that to the roadmap” (optionally followed by a colon and a title), call roadmap_capture with that request's Buzz event ID. The plugin handles duplicate capture if the sender also saved it. Report the result briefly. Private conversations are saved as a private-source card. A title supplied after a colon is shared on the roadmap. Never copy private conversation text into a shared roadmap yourself.",
  });
}
  return { applyRoadmap };
})();
