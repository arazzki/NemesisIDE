import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeSession, parseSession, sessionKey, planRestore } from '../src/features/session-restore/logic.js';
import { createSessionRestore } from '../src/features/session-restore/index.js';

const EMPTY = { paths: [], active: null };
const tab = (path) => ({ path, name: path, content: 'SECRET', originalContent: 'SECRET', isDirty: true });

test('sessionKey is namespaced by workspace path', () => {
  assert.equal(sessionKey('/w/a'), 'nemesis.session:/w/a');
});

test('round-trip keeps order and active', () => {
  const raw = serializeSession([tab('b.js'), tab('a.js'), tab('c.js')], 'a.js');
  assert.deepEqual(parseSession(raw), { paths: ['b.js', 'a.js', 'c.js'], active: 'a.js' });
});

test('serializeSession stores paths only, never content', () => {
  const raw = serializeSession([tab('a.js')], 'a.js');
  assert.ok(!raw.includes('SECRET'));
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), ['active', 'paths']);
});

test('serializeSession nulls an active path that is not a tab', () => {
  assert.equal(JSON.parse(serializeSession([tab('a.js')], 'zzz')).active, null);
  assert.equal(JSON.parse(serializeSession([], null)).active, null);
});

test('parseSession tolerates null, corrupt JSON, wrong shapes', () => {
  assert.deepEqual(parseSession(null), EMPTY);
  assert.deepEqual(parseSession('{not json'), EMPTY);
  assert.deepEqual(parseSession('[]'), EMPTY);
  assert.deepEqual(parseSession('null'), EMPTY);
  assert.deepEqual(parseSession('{"paths":"x"}'), EMPTY);
  assert.deepEqual(parseSession(42), EMPTY);
});

test('parseSession drops non-string entries and dedupes', () => {
  const p = parseSession('{"paths":["a",1,null,"","b",{"x":1},"a"],"active":"b"}');
  assert.deepEqual(p, { paths: ['a', 'b'], active: 'b' });
});

test('parseSession nulls active not in paths or non-string', () => {
  assert.equal(parseSession('{"paths":["a"],"active":"zzz"}').active, null);
  assert.equal(parseSession('{"paths":["a"],"active":5}').active, null);
});

test('planRestore skips missing files and puts active last', () => {
  const plan = planRestore({ paths: ['a', 'gone', 'b', 'c'], active: 'a' }, ['a', 'b', 'c']);
  assert.deepEqual(plan, { paths: ['b', 'c', 'a'], active: 'a' });
});

test('planRestore: active deleted -> null, order kept', () => {
  const plan = planRestore({ paths: ['a', 'b'], active: 'a' }, ['b']);
  assert.deepEqual(plan, { paths: ['b'], active: null });
});

test('planRestore with nothing available', () => {
  assert.deepEqual(planRestore({ paths: ['a'], active: 'a' }, []), EMPTY);
});

// ---- glue with fake api / storage / timers ----
function makeEnv({ stored, tree, wsPath = '/w', failOpen = [] } = {}) {
  const data = new Map();
  if (stored !== undefined) data.set(sessionKey(wsPath), stored);
  const storage = {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, v),
  };
  const timers = [];
  const setTimeoutFn = (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; };
  const clearTimeoutFn = (id) => { if (timers[id]) timers[id].live = false; };
  const flush = () => timers.filter((t) => t.live).forEach((t) => { t.live = false; t.fn(); });
  const listeners = {};
  const api = {
    workspace: { path: wsPath, name: 'w' },
    tree,
    tabs: [],
    activeTabPath: null,
    opened: [],
    events: {
      on(n, fn) { (listeners[n] ||= new Set()).add(fn); return () => listeners[n].delete(fn); },
      emit(n, p) { (listeners[n] || []).forEach((f) => f(p)); },
    },
    async openFile(p) {
      if (failOpen.includes(p)) throw new Error('boom');
      api.opened.push(p);
      if (!api.tabs.some((t) => t.path === p)) api.tabs = [...api.tabs, tab(p)];
      api.activeTabPath = p;
      api.events.emit('tabs:changed');
    },
  };
  const mod = createSessionRestore({ storage, setTimeoutFn, clearTimeoutFn });
  return { api, mod, data, timers, flush };
}
const file = (p) => ({ name: p, path: p, type: 'file', children: null });

test('onReady restores existing files sequentially, active last, returns true', async () => {
  const e = makeEnv({
    stored: JSON.stringify({ paths: ['a', 'gone', 'b'], active: 'a' }),
    tree: [{ name: 'd', path: 'd', type: 'directory', children: [file('a')] }, file('b')],
  });
  const handled = await e.mod.onReady(e.api);
  assert.equal(handled, true);
  assert.deepEqual(e.api.opened, ['b', 'a']);
  assert.equal(e.api.activeTabPath, 'a');
});

test('onReady returns false with no or corrupt session, and survives throwing storage', async () => {
  for (const stored of [undefined, '{bad', '{"paths":["gone"],"active":null}']) {
    const e = makeEnv({ stored, tree: [file('a')] });
    assert.equal(await e.mod.onReady(e.api), false);
    assert.deepEqual(e.api.opened, []);
  }
  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  const e = makeEnv({ tree: [file('a')] });
  const mod = createSessionRestore({ storage: throwing, setTimeoutFn: e.timers.push.bind(e.timers) });
  assert.equal(await mod.onReady(e.api), false);
});

test('a file that fails to open is skipped, the rest restore', async () => {
  const e = makeEnv({
    stored: JSON.stringify({ paths: ['a', 'b'], active: 'b' }), tree: [file('a'), file('b')], failOpen: ['a'],
  });
  assert.equal(await e.mod.onReady(e.api), true);
  assert.deepEqual(e.api.opened, ['b']);
});

test('no write happens during restore; later tab changes write debounced at 300ms', async () => {
  const e = makeEnv({ stored: JSON.stringify({ paths: ['a'], active: 'a' }), tree: [file('a'), file('b')] });
  await e.mod.onReady(e.api);
  assert.equal(e.timers.length, 0);
  await e.api.openFile('b');
  await e.api.openFile('a');
  assert.equal(e.timers.filter((t) => t.live).length, 1);
  assert.equal(e.timers[0].ms, 300);
  e.flush();
  assert.deepEqual(parseSession(e.data.get('nemesis.session:/w')), { paths: ['a', 'b'], active: 'a' });
});

test('workspace switch mid-restore aborts the restore and writes nothing for the old workspace', async () => {
  const seeded = JSON.stringify({ paths: ['a', 'b', 'c'], active: 'c' });
  const e = makeEnv({ stored: seeded, tree: [file('a'), file('b'), file('c')] });
  const orig = e.api.openFile;
  e.api.openFile = async (p) => {
    await orig(p);
    if (p === 'a') { e.api.workspace = { path: '/other', name: 'o' }; e.api.events.emit('workspace:changed', e.api.workspace); }
  };
  await e.mod.onReady(e.api);
  assert.deepEqual(e.api.opened, ['a']);
  e.flush();
  assert.equal(e.data.get('nemesis.session:/w'), seeded);
  assert.equal(e.data.has('nemesis.session:/other'), false);
});

test('workspace switch after restore: pending write is dropped, later writes use the new path', async () => {
  const seeded = JSON.stringify({ paths: ['a'], active: 'a' });
  const e = makeEnv({ stored: seeded, tree: [file('a')] });
  await e.mod.onReady(e.api);
  e.api.events.emit('tabs:changed'); // schedules a write for /w
  e.api.workspace = { path: '/other', name: 'o' };
  e.api.events.emit('workspace:changed', e.api.workspace);
  e.flush();
  assert.equal(e.data.get('nemesis.session:/w'), seeded);
  e.api.tabs = [];
  e.api.activeTabPath = null;
  e.api.events.emit('tabs:changed');
  e.flush();
  assert.deepEqual(parseSession(e.data.get('nemesis.session:/other')), EMPTY);
});
