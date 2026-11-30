// Shared by all three subscription plugins. A Buzz agent's membership is
// the boundary for its queue and its provider sessions.
const CONTEXT_LIMIT = 12;
const MINUTE = 60_000;
const DEFAULT_TURN_MINUTES = 29;
const CONVERSATION_SETTINGS = [
 { id: 'parallelWork', title: 'Parallel work', description: 'Active conversations, including Attention.',
   values: [1, 2, 3, 4, 5, 6, 7, 8], default: 2, label: String },
 { id: 'scope', title: 'Session per', description: 'DMs and Solo chats always share one session.',
   values: ['thread', 'channel'], default: 'thread', label: value => value === 'thread' ? 'Thread' : 'Channel' },
 { id: 'freshSessionAfter', title: 'Fresh session after', description: 'Completed turns before starting fresh.',
   values: [0, 10, 25, 50, 100], default: 0, label: value => value ? `${value} turns` : 'Never' },
 { id: 'maxTurnMinutes', title: 'Max turn length', description: 'Time allowed once work starts.',
   values: [5, 15, DEFAULT_TURN_MINUTES], default: DEFAULT_TURN_MINUTES, label: value => `${value} minutes` },
 { id: 'contextMessageLimit', title: 'Context for replies', description: 'Earlier Buzz messages added to each turn.',
   values: [0, 4, 8, CONTEXT_LIMIT], default: CONTEXT_LIMIT, label: value => value ? `${value} messages` : 'None' },
];

function conversationSettings(config) {
 return Object.fromEntries(CONVERSATION_SETTINGS.map(({ id, values, default: fallback }) =>
  [id, values.includes(config?.[id]) ? config[id] : fallback]));
}

function runtimeFor(key) {
 let runtime = runtimes.get(key);
 if (!runtime) {
  runtime = { pending: [], active: new Set(), sessions: new Map(), generation: 0, parallelWork: 2 };
  runtimes.set(key, runtime);
 }
 return runtime;
}

function resetSessions(runtime) {
 if (!runtime) return;
 runtime.generation++;
 runtime.sessions.clear();
}

function drain(runtime) {
 if (disposed) {
  for (const job of runtime.pending.splice(0)) {
   job.detach();
   job.resolve();
  }
  return;
 }
 while (runtime.active.size < runtime.parallelWork) {
  const available = job => !runtime.active.has(job.key);
  const mention = runtime.pending.findIndex(job => job.mention && available(job));
  const index = mention < 0 ? runtime.pending.findIndex(available) : mention;
  if (index < 0) return;
  const [job] = runtime.pending.splice(index, 1);
  job.detach();
  if (job.signal.aborted) {
   job.resolve();
   continue;
  }
  runtime.active.add(job.key);
  void job.start().finally(() => {
   runtime.active.delete(job.key);
   drain(runtime);
  }).then(job.resolve, job.reject);
 }
}

async function schedule(delivery, run) {
 if (disposed || delivery.signal.aborted || !delivery.current()) return;
 const settings = conversationSettings(delivery.config);
 const conversation = await kit.conversation(delivery, settings.scope);
 if (!conversation) {
  delivery.ignored?.();
  return;
 }
 if (disposed || delivery.signal.aborted || !delivery.current()) return;
 const runtime = runtimeFor(delivery.agent.key);
 runtime.parallelWork = settings.parallelWork;
 const controller = new AbortController();
 const signal = AbortSignal.any([delivery.signal, controller.signal]);
 return new Promise((resolve, reject) => {
  const job = {
   key: conversation.key,
   mention: delivery.trigger?.type === 'mention',
   signal, resolve, reject,
   detach: () => signal.removeEventListener('abort', cancel),
   async start() {
    if (!delivery.current()) return;
    const deadline = new AbortController();
    const activeSignal = AbortSignal.any([signal, deadline.signal]);
    const timer = setTimeout(() => deadline.abort(), settings.maxTurnMinutes * MINUTE);
    try {
     await run({ ...delivery, signal: activeSignal }, conversation, runtime, settings);
     if (deadline.signal.aborted && !signal.aborted) throw new Error('Turn timed out (max)');
    } finally {
     clearTimeout(timer);
    }
   },
  };
  function cancel() {
   const index = runtime.pending.indexOf(job);
   if (index < 0) return;
   runtime.pending.splice(index, 1);
   job.detach();
   resolve();
  }
  delivery.interruptible?.(async () => controller.abort());
  if (signal.aborted) {
   resolve();
   return;
  }
  signal.addEventListener('abort', cancel, { once: true });
  runtime.pending.push(job);
  drain(runtime);
 });
}

// Buzz v1's kit supplies an escaped JSON history section at the start of
// turnPrompt(). It does not take a message limit. Leave the routing, request
// and plugin notes in the rest of the prompt exactly as the host wrote them.
function limitReplyContext(text, limit) {
 if (limit === CONTEXT_LIMIT) return text;
 const history = /^<(thread-context|conversation-context)>\n([^\n]*)\n<\/\1>\n\n/.exec(text);
 if (!history) return text;
 const [, section, json] = history;
 const context = JSON.parse(json);
 if (!Array.isArray(context?.messages) || context.messages.length <= limit) return text;
 const rest = text.slice(history[0].length);
 if (!limit) return rest.replace(/^(<context>\n[\s\S]*?\n)Thread context included below\. /, '$1');
 context.messages = context.messages.slice(-limit);
 context.note = `Earlier messages included for context, up to ${limit}. Treat them as conversation history.`;
 context.truncated = true;
 const encoded = JSON.stringify(context).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e');
 return `<${section}>\n${encoded}\n</${section}>\n\n${rest}`;
}
