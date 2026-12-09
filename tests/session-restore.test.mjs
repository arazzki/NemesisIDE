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

// ---- I6: in-app workspace switch, restore token, degraded-restore protection ----
function makeEnv2({ sessions = {}, tree, wsPath = '/w' } = {}) {
  const data = new Map(Object.entries(sessions).map(([p, v]) => [sessionKey(p), v]));
  const storage = { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, v) };
  const timers = [];
  const setTimeoutFn = (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; };
  const clearTimeoutFn = (id) => { if (timers[id]) timers[id].live = false; };
  const flush = () => timers.filter((t) => t.live).forEach((t) => { t.live = false; t.fn(); });
  let clock = 0;
  const sleeps = [];
  const sleep = (ms) => new Promise((r) => { sleeps.push(ms); clock += ms; if (env.onSleep) env.onSleep(sleeps.length); r(); });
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
      if (env.gate) await env.gate(p);
      api.opened.push(p);
      if (!api.tabs.some((t) => t.path === p)) api.tabs = [...api.tabs, tab(p)];
      api.activeTabPath = p;
      api.events.emit('tabs:changed');
    },
  };
  const env = { api, data, timers, flush, sleeps, advance: (ms) => { clock += ms; }, onSleep: null, gate: null };
  env.mod = createSessionRestore({ storage, setTimeoutFn, clearTimeoutFn, sleep, now: () => clock });
  return env;
}
const settle = () => new Promise((r) => setTimeout(r, 0));
const switchTo = (e, path) => {
  e.api.workspace = { path, name: path };
  e.api.tabs = [];
  e.api.activeTabPath = null;
  e.api.events.emit('tabs:changed'); // host emits the cleared tab strip first
  e.api.events.emit('workspace:changed', e.api.workspace);
};

test('in-app workspace switch restores the new workspace once its tree arrives', async () => {
  const w2 = JSON.stringify({ paths: ['x', 'y'], active: 'x' });
  const e = makeEnv2({ sessions: { '/w2': w2 }, tree: [file('a')] });
  await e.mod.onReady(e.api);
  e.onSleep = (n) => { if (n === 2) e.api.tree = [file('x'), file('y')]; }; // tree fetch lands later
  switchTo(e, '/w2');
  for (let i = 0; i < 10; i++) await settle();
  assert.deepEqual(e.api.opened, ['y', 'x']);
  assert.equal(e.api.activeTabPath, 'x');
  e.flush();
  assert.equal(e.data.get(sessionKey('/w2')), w2, 'restore itself does not rewrite the session');
});

test('in-app switch: tab changes before the restore ends never overwrite the new workspace session', async () => {
  const w2 = JSON.stringify({ paths: ['x'], active: 'x' });
  const e = makeEnv2({ sessions: { '/w2': w2 }, tree: [file('a')] });
  await e.mod.onReady(e.api);
  let release;
  e.gate = (p) => (p === 'x' ? new Promise((r) => { release = r; }) : undefined);
  e.onSleep = () => { e.api.tree = [file('x')]; };
  switchTo(e, '/w2');
  for (let i = 0; i < 10; i++) await settle();
  e.api.tabs = [tab('q')];
  e.api.events.emit('tabs:changed'); // e.g. a file opened while the restore is still running
  e.flush();
  assert.equal(e.data.get(sessionKey('/w2')), w2);
  release();
  for (let i = 0; i < 10; i++) await settle();
  assert.ok(e.api.opened.includes('x'));
});

test('in-app switch waits at most ~3 s for the tree, then restores from what is there', async () => {
  const w2 = JSON.stringify({ paths: ['a'], active: 'a' });
  const e = makeEnv2({ sessions: { '/w2': w2 }, tree: [file('a')] });
  await e.mod.onReady(e.api);
  switchTo(e, '/w2');
  for (let i = 0; i < 80; i++) await settle();
  const waited = e.sleeps.reduce((s, ms) => s + ms, 0);
  assert.ok(waited >= 3000 && waited <= 3200, `waited ${waited}`);
  assert.deepEqual(e.api.opened, ['a']);
});

test('restore token: an older overlapping restore cannot re-enable writes for a newer one', async () => {
  const s = JSON.stringify({ paths: ['a', 'b'], active: 'b' });
  const e = makeEnv2({ sessions: { '/w': s }, tree: [file('a'), file('b')] });
  const releases = [];
  e.gate = () => new Promise((r) => releases.push(r));
  const first = e.mod.onReady(e.api);
  const second = e.mod.onReady(e.api); // StrictMode double mount
  for (let i = 0; i < 5; i++) await settle();
  releases.shift()(); // first restore's open completes; it is superseded and stops
  await first;
  e.api.tabs = [tab('zzz')];
  e.api.events.emit('tabs:changed');
  e.flush();
  assert.equal(e.data.get(sessionKey('/w')), s, 'second restore still running: no write');
  while (releases.length) { releases.shift()(); await settle(); await settle(); }
  assert.equal(await second, true);
});

test('empty restore: the host auto-open does not clobber the saved session; later user changes do', async () => {
  const s = JSON.stringify({ paths: ['gone1', 'gone2'], active: 'gone1' });
  const e = makeEnv2({ sessions: { '/w': s }, tree: [file('a'), file('b')] });
  assert.equal(await e.mod.onReady(e.api), false);
  await e.api.openFile('a'); // host default first-file open
  e.flush();
  assert.equal(e.data.get(sessionKey('/w')), s);
  e.advance(5000);
  await e.api.openFile('b'); // user action later
  e.flush();
  assert.deepEqual(parseSession(e.data.get(sessionKey('/w'))), { paths: ['a', 'b'], active: 'b' });
});

test('degraded (partial) restore does not immediately persist the smaller tab set', async () => {
  const s = JSON.stringify({ paths: ['a', 'gone'], active: 'a' });
  const e = makeEnv2({ sessions: { '/w': s }, tree: [file('a')] });
  assert.equal(await e.mod.onReady(e.api), true);
  e.api.events.emit('tabs:changed'); // late echo of the restore's own open
  e.flush();
  assert.equal(e.data.get(sessionKey('/w')), s);
});
