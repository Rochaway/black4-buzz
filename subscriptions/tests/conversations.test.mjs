import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { apply } from '../../plugins/claude-subscription/plugin.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const flush = () => new Promise(resolve => setImmediate(resolve));
const history = JSON.stringify({ note: 'Context', messages: [1, 2, 3, 4, 5].map(id => ({ id })) });

function fixture() {
 let type, dispose;
 const launches = [];
 const scopes = [];
 const cursors = [];
 const context = 'Current request\n<buzz-event>\nExample\n</buzz-event>';
 apply({
  react: React,
  effect: setup => { dispose = setup(); },
  agents: {
   register: value => { type = value; },
   harness: {
    conversation: async (delivery, scope) => {
     scopes.push(scope);
     return { key: scope === 'channel' ? 'room' : `room/${delivery.thread}` };
    },
    turnPrompt: async (_delivery, _conversation, { cursor }) => {
     cursors.push(cursor);
     return { text: `<thread-context>\n${history}\n</thread-context>\n\n${context}`,
      cursor: `cursor-${cursors.length}`, restore() {} };
    },
    systemPrompt: async () => 'Instructions',
    tools: () => async () => ({}),
    reply: async () => {},
   },
  },
  host: {
   resolveDirectory: async path => path,
   serveMcp: async () => ({ url: 'http://localhost/mcp', headers: [], close: async () => {} }),
   spawn: async (_id, { args, cwd, onStdout }) => {
    if (args[0] === 'auth') {
     return {
      end: async () => onStdout(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' })),
      exited: Promise.resolve(0), kill: async () => {},
     };
    }
    let finish;
    const exited = new Promise(resolve => { finish = resolve; });
    const launch = {
     args, cwd,
     finish() { onStdout(JSON.stringify({ session_id: `session-${launches.indexOf(launch)}` })); finish(0); },
    };
    launches.push(launch);
    return { end: async prompt => { launch.prompt = prompt; }, kill: async () => finish(1), exited };
   },
  },
 });
 const start = (thread, config = {}, options = {}) => type.run({
  agent: { key: 'neon' }, thread, config, current: () => true,
  signal: new AbortController().signal, ...options,
 });
 return { type, start, launches, scopes, cursors, context, dispose };
}

test('limits parallel work per agent, skips canceled jobs and admits mentions before queued Attention', async t => {
 const h = fixture();
 t.after(h.dispose);
 const oneAtATime = { parallelWork: 1 };
 const started = [];
 const first = h.start('first', oneAtATime);
 const background = h.start('background', oneAtATime, {
  trigger: { type: 'attention' }, acknowledged: () => started.push('attention'),
 });
 const stopped = new AbortController();
 const canceled = h.start('canceled', oneAtATime, { signal: stopped.signal });
 const mention = h.start('mention', oneAtATime, {
  trigger: { type: 'mention' }, acknowledged: () => started.push('mention'),
 });
 const secondAgent = h.start('other', oneAtATime, { agent: { key: 'second' } });
 await flush();
 assert.equal(h.launches.length, 2);
 assert.match(h.launches[1].cwd, /second$/);
 stopped.abort();
 await canceled;
 h.launches[1].finish();
 await secondAgent;
 h.launches[0].finish();
 await first;
 await flush();
 assert.equal(h.launches.length, 3);
 assert.deepEqual(started, ['mention']);
 h.launches[2].finish();
 await mention;
 await flush();
 h.launches[3].finish();
 await background;
 assert.deepEqual(started, ['mention', 'attention']);
 assert.equal(h.launches.length, 4);
});

test('reuses a channel across threads, rotates by completed turns and limits injected context', async t => {
 const h = fixture();
 t.after(h.dispose);
 const settings = { scope: 'channel', freshSessionAfter: 10, contextMessageLimit: 4 };
 const first = h.start('one', settings);
 const second = h.start('two', settings);
 await flush();
 assert.equal(h.launches.length, 1);
 const prompt = h.launches[0].prompt;
 assert.ok(prompt.endsWith(h.context));
 assert.equal(JSON.parse(prompt.split('\n')[1]).messages.length, 4);
 assert.doesNotMatch(prompt, /"id":1/);
 h.launches[0].finish();
 await first;
 await flush();
 assert.ok(h.launches[1].args.includes('--resume'));
 h.launches[1].finish();
 await second;
 for (let index = 2; index <= 10; index++) {
  const turn = h.start('two', { ...settings, contextMessageLimit: 0 });
  await flush();
  assert.equal(h.launches[index].prompt, h.context);
  assert.equal(h.launches[index].args.includes('--resume'), index < 10);
  h.launches[index].finish();
  await turn;
 }
 assert.equal(h.cursors[0], undefined);
 assert.equal(h.cursors[1], 'cursor-1');
 assert.equal(h.cursors[10], undefined);
 assert.ok(h.scopes.every(scope => scope === 'channel'));
});

test('a configured turn limit stops the provider and frees the next conversation', async t => {
 const h = fixture();
 t.after(h.dispose);
 t.mock.timers.enable({ apis: ['setTimeout'] });
 const settings = { maxTurnMinutes: 5, parallelWork: 1 };
 const timed = assert.rejects(h.start('slow', settings), /Turn timed out/);
 const next = h.start('next', settings);
 await flush();
 t.mock.timers.tick(299_999);
 assert.equal(h.launches.length, 1);
 t.mock.timers.tick(1);
 await timed;
 await flush();
 assert.equal(h.launches.length, 2);
 h.launches[1].finish();
 await next;
});

test('runtime settings keep sign-in out of Identity, save choices and reset after a running turn', async t => {
 const h = fixture();
 t.after(h.dispose);
 const [settings] = h.type.tabs;
 const saves = [];
 const agent = { key: 'neon', config: { model: 'opus', effort: 'medium' } };
 const props = { agent, save: async config => saves.push(config) };
 let screen;
 await act(async () => { screen = create(React.createElement(settings.component, { ...props, settingsSection: 'identity' })); });
 assert.equal(screen.root.findAllByProps({ title: 'Sign-in' }).length, 0);
 await act(async () => {
  screen.update(React.createElement(settings.component, { ...props, settingsSection: 'runtime' }));
 });
 assert.ok(screen.root.findAllByProps({ title: 'Sign-in' }).length);
 const cap = screen.root.findAllByProps({ label: 'Parallel work' }).find(node => node.props.options);
 await act(async () => cap.props.onChange('1'));
 await act(async () => screen.root.findByType('form').props.onSubmit({ preventDefault() {} }));
 assert.deepEqual(saves, [{ ...agent.config, parallelWork: 1 }]);
 const running = h.start('one');
 await flush();
 const reset = screen.root.findAllByType('button').find(button =>
  button.findAllByType('span').some(span => span.children.includes('Reset sessions')));
 await act(async () => reset.props.onClick({}));
 h.launches[0].finish();
 await running;
 const after = h.start('one');
 await flush();
 assert.ok(!h.launches[1].args.includes('--resume'));
 h.launches[1].finish();
 await after;
 await act(async () => screen.unmount());
});
