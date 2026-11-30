import test from 'node:test';
import assert from 'node:assert/strict';
import { apply as applyClaude } from '../../plugins/claude-subscription/plugin.js';
import { apply as applyGemini } from '../../plugins/gemini-subscription/plugin.js';
import { apply as applyGrok } from '../../plugins/grok-subscription/plugin.js';

const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

function setupAcp(applyFn, provider) {
 let type, cleanup, mcpHandler, onStdout, promptId, resolvePromptSent, closed = 0, killed = 0;
 const promptSent = new Promise(r => { resolvePromptSent = r; });
 const replies = [], writes = [];
 const kit = {
  conversation: async () => ({ key: 'thread' }),
  turnPrompt: async () => ({ text: 'do long work', cursor: 'c1', restore() {} }),
  systemPrompt: async () => 'Buzz instructions',
  tools: () => async () => ({ result: { ok: true } }),
  reply: async (a, c, t) => replies.push(t),
 };
 applyFn({
  react: { createElement() {} },
  effect: fn => { cleanup = fn(); },
  agents: { harness: kit, register: t => { type = t; } },
  host: {
   resolveDirectory: async p => p,
   readFile: async () => new Uint8Array(),
   serveMcp: async h => {
    mcpHandler = h;
    return { url: 'http://127.0.0.1:1/mcp', headers: [], close: async () => { closed++; } };
   },
   spawn: async (id, o) => {
    onStdout = o.onStdout;
    let resolveExit;
    const exited = new Promise(r => { resolveExit = r; });
    return {
     exited,
     kill: async () => { killed++; resolveExit(0); },
     end: async () => resolveExit(0),
     write: async s => {
      const m = JSON.parse(s);
      writes.push(m);
      if (m.method === 'session/prompt') { promptId = m.id; resolvePromptSent(); return; }
      let result = {};
      if (m.method === 'authenticate') result = { _meta: { auth_mode: 'Oidc' } };
      if (m.method === 'session/new') result = { sessionId: 's1', models: { availableModels: [] } };
      if (m.method === 'session/set_config_option') result = { configOptions: [{ id: m.params.configId, currentValue: m.params.value }] };
      if (m.id !== undefined && m.method) {
       o.onStdout(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\n');
      }
     },
    };
   },
  },
 });
 const delivery = {
  agent: { key: 'agent' },
  config: provider === 'grok' ? { model: 'grok-4.6', effort: 'low' } : {},
  signal: new AbortController().signal,
  current: () => true,
 };
 return {
  type,
  replies,
  writes,
  promptSent,
  closed: () => closed,
  killed: () => killed,
  mcp: () => mcpHandler,
  sendUpdate: text => onStdout(JSON.stringify({ jsonrpc: '2.0', method: 'session/update', params: { update: { sessionUpdate: 'agent_message_chunk', content: { text } } } }) + '\n'),
  sendPermission: id => onStdout(JSON.stringify({ jsonrpc: '2.0', id, method: 'session/request_permission', params: { options: [{ kind: 'allow_once', optionId: 'allow' }] } }) + '\n'),
  finishPrompt: () => onStdout(JSON.stringify({ jsonrpc: '2.0', id: promptId, result: { stopReason: 'end_turn' } }) + '\n'),
  start: () => type.run(delivery),
  cleanup: () => cleanup(),
 };
}

test('subscription plugins register a 30-minute turn timeoutMs (Buzz max)', () => {
 for (const [name, applyFn] of [['claude', applyClaude], ['gemini', applyGemini], ['grok', applyGrok]]) {
  let type, cleanup;
  applyFn({
   react: { createElement() {} },
   effect: fn => { cleanup = fn(); },
   agents: { harness: {}, register: t => { type = t; } },
   host: { resolveDirectory: async p => p, serveMcp: async () => ({ url: '', headers: [], close: async () => {} }), spawn: async () => ({ exited: new Promise(() => {}), kill: async () => {} }) },
  });
  assert.equal(type.timeoutMs, 1800000, `${name} timeoutMs should be 30 minutes (Buzz cap)`);
  cleanup();
 }
});

test('Gemini session/prompt stays alive past idleTimeoutMs on session/update, permission requests, and MCP activity', async (t) => {
 t.mock.timers.enable({ apis: ['setTimeout'] });
 const h = setupAcp(applyGemini, 'gemini');
 const run = h.start();
 await h.promptSent;

 // Advance 5 min, send a session/update (resets 10m idle timer).
 t.mock.timers.tick(300000);
 h.sendUpdate('part 1 ');
 await flush();

 // Advance another 8 min (13 min total, past 10m idle timeout) and send a Buzz MCP tool call.
 t.mock.timers.tick(480000);
 await h.mcp()({ method: 'tools/call', params: { name: 'send', arguments: { text: 'progress' } } });
 await flush();

 // Advance another 8 min (21 min total) and send a session/request_permission.
 t.mock.timers.tick(480000);
 h.sendPermission(99);
 await flush();

 // Advance another 5 min (26 min total), send final update and finish turn.
 t.mock.timers.tick(300000);
 h.sendUpdate('part 2');
 h.finishPrompt();
 await run;

 assert.deepEqual(h.replies, ['part 1 part 2']);
 assert.equal(h.closed(), 1);
 h.cleanup();
});

test('Grok session/prompt stays alive past idleTimeoutMs on session/update and MCP activity', async (t) => {
 t.mock.timers.enable({ apis: ['setTimeout'] });
 const h = setupAcp(applyGrok, 'grok');
 const run = h.start();
 await h.promptSent;

 t.mock.timers.tick(450000);
 h.sendUpdate('grok ');
 await flush();

 t.mock.timers.tick(450000);
 await h.mcp()({ method: 'tools/call', params: { name: 'read', arguments: {} } });
 await flush();

 t.mock.timers.tick(450000);
 h.sendUpdate('done');
 h.finishPrompt();
 await run;

 assert.deepEqual(h.replies, ['grok done']);
 assert.equal(h.closed(), 1);
 h.cleanup();
});

for (const [name, applyFn] of [['gemini', applyGemini], ['grok', applyGrok]]) {
 test(`${name} session/prompt times out cleanly when completely idle past idleTimeoutMs`, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setupAcp(applyFn, name);
  const settled = assert.rejects(h.start(), /session\/prompt timed out \(idle\)/);
  await h.promptSent;

  // Still alive just before 10m of silence.
  t.mock.timers.tick(599999);
  await flush();
  assert.equal(h.closed(), 0);

  // Fires at 600,000 ms of complete silence.
  t.mock.timers.tick(1);
  await settled;
  assert.equal(h.closed(), 1);
  assert.equal(h.killed(), 1);
  h.cleanup();
 });

 test(`${name} session/prompt enforces the hard maxTimeoutMs ceiling despite continuous activity`, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setupAcp(applyFn, name);
  const settled = assert.rejects(h.start(), /session\/prompt timed out \(max\)/);
  await h.promptSent;

  // Keep sending activity every 5 minutes up to 25 minutes (1,500,000 ms).
  for (let i = 0; i < 5; i++) {
   t.mock.timers.tick(300000);
   h.sendUpdate('.');
   await flush();
  }
  assert.equal(h.closed(), 0, 'still alive at 25 minutes with continuous activity');

  // 4 more minutes hits the 29-minute (1,740,000 ms) hard ceiling.
  t.mock.timers.tick(240000);
  await settled;
  assert.equal(h.closed(), 1);
  assert.equal(h.killed(), 1);
  h.cleanup();
 });
}
