import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, rankFiles, shouldRestoreEditorFocus } from '../src/features/quick-open/logic.js';

test('parseQuery extracts a trailing :line', () => {
  assert.deepEqual(parseQuery('app.js:42'), { query: 'app.js', line: 42 });
});

test('parseQuery keeps non-numeric suffix in the query', () => {
  assert.deepEqual(parseQuery('app.js:abc'), { query: 'app.js:abc' });
});

test('parseQuery ignores line 0 and trims', () => {
  assert.deepEqual(parseQuery('  app:10 '), { query: 'app', line: 10 });
  assert.deepEqual(parseQuery('app:0'), { query: 'app:0' });
});

test('empty query lists open files first, then the rest alphabetically', () => {
  assert.deepEqual(rankFiles('', ['b.js', 'a.js', 'c.js'], ['c.js']), ['c.js', 'a.js', 'b.js']);
});

test('basename match outranks directory match', () => {
  const r = rankFiles('app', ['src/zapper.js', 'src/App.jsx'], []);
  assert.equal(r[0], 'src/App.jsx');
});

test('non-matching paths are dropped', () => {
  assert.deepEqual(rankFiles('zzz', ['a.js'], []), []);
});

test('result length is capped at 50 by default and honours limit', () => {
  const paths = Array.from({ length: 200 }, (_, i) => `src/file${i}.js`);
  assert.equal(rankFiles('file', paths, []).length, 50);
  assert.equal(rankFiles('', paths, []).length, 50);
  assert.equal(rankFiles('file', paths, [], 5).length, 5);
});

test('Review Focus 1: ranks 10 000 paths in under 200 ms', () => {
  const paths = Array.from({ length: 10000 }, (_, i) => `src/module${i % 100}/component${i}/index${i}.jsx`);
  const t0 = performance.now();
  const r = rankFiles('cmpidx', paths, ['src/module1/component1/index1.jsx']);
  const dt = performance.now() - t0;
  assert.ok(r.length > 0 && r.length <= 50);
  assert.ok(dt < 200, `took ${dt}ms`);
});

test('shouldRestoreEditorFocus only on escape/outside with neutral focus', () => {
  assert.equal(shouldRestoreEditorFocus({ reason: 'escape', activeElementIsBodyOrPalette: true }), true);
  assert.equal(shouldRestoreEditorFocus({ reason: 'outside', activeElementIsBodyOrPalette: true }), true);
  assert.equal(shouldRestoreEditorFocus({ reason: 'run', activeElementIsBodyOrPalette: true }), false);
  assert.equal(shouldRestoreEditorFocus({ reason: 'escape', activeElementIsBodyOrPalette: false }), false);
});

test('shouldRestoreEditorFocus does not steal focus when superseded by another overlay', () => {
  assert.equal(shouldRestoreEditorFocus({ reason: 'superseded', activeElementIsBodyOrPalette: true }), false);
});
