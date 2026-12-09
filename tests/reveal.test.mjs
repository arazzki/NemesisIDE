import test from 'node:test';
import assert from 'node:assert/strict';
import { createRevealController, modelMatchesPath } from '../src/features/reveal.js';

function fakeEditor(modelPath) {
  const e = { calls: [], disposers: [], modelPath };
  e.getModel = () => (e.modelPath ? { uri: { path: '/' + e.modelPath } } : null);
  e.onDidDispose = (cb) => e.disposers.push(cb);
  e.dispose = () => e.disposers.forEach((cb) => cb());
  e.revealLineInCenter = (l) => e.calls.push(['reveal', l]);
  e.setPosition = (p) => e.calls.push(['pos', p.lineNumber, p.column]);
  e.focus = () => e.calls.push(['focus']);
  return e;
}
const sched = (fn) => setTimeout(fn, 0);

test('modelMatchesPath compares normalized paths', () => {
  assert.equal(modelMatchesPath({ uri: { path: '/src/App.jsx' } }, 'src/app.jsx'), true);
  assert.equal(modelMatchesPath({ uri: { path: '/src/App.jsx' } }, 'other.jsx'), false);
  assert.equal(modelMatchesPath(null, 'a'), false);
});

test('reveal moves cursor when the model matches', async () => {
  const c = createRevealController({ schedule: sched });
  const e = fakeEditor('a.js');
  await c.attach(e, {});
  assert.equal(await c.reveal('a.js', { line: 5, column: 2 }), true);
  assert.deepEqual(e.calls, [['reveal', 5], ['pos', 5, 2], ['focus']]);
});

test('waits for the model swap', async () => {
  const c = createRevealController({ schedule: sched });
  const e = fakeEditor('old.js');
  await c.attach(e, {});
  const p = c.reveal('new.js', { line: 3 });
  setTimeout(() => { e.modelPath = 'new.js'; }, 5);
  assert.equal(await p, true);
  assert.deepEqual(e.calls[0], ['reveal', 3]);
});

test('disposed editor is cleared and reveal is queued until the next editor', async () => {
  const c = createRevealController({ schedule: sched });
  const e1 = fakeEditor('a.js');
  await c.attach(e1, {});
  e1.dispose();
  assert.equal(c.getEditor(), null);
  assert.equal(c.getMonaco(), null);
  assert.equal(await c.reveal('b.js', { line: 9 }), false);
  assert.deepEqual(e1.calls, []);
  const e2 = fakeEditor('b.js');
  assert.equal(await c.attach(e2, {}), true);
  assert.deepEqual(e2.calls[0], ['reveal', 9]);
});

test('gives up after maxTries when model never matches', async () => {
  const c = createRevealController({ schedule: sched, maxTries: 3 });
  const e = fakeEditor('a.js');
  await c.attach(e, {});
  assert.equal(await c.reveal('zzz.js', { line: 1 }), false);
  assert.deepEqual(e.calls, []);
});
