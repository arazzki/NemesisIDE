import test from 'node:test';
import assert from 'node:assert/strict';
import { fuzzyScore, fuzzyFilter } from '../src/utils/fuzzy.js';

test('fuzzyScore matches subsequences', () => {
  assert.notEqual(fuzzyScore('abc', 'xaxbxc'), null);
  assert.equal(fuzzyScore('abd', 'abc'), null);
  assert.equal(fuzzyScore('', 'anything'), 0);
});

test('fuzzyScore is case-insensitive', () => {
  assert.notEqual(fuzzyScore('APP', 'app.js'), null);
});

test('fuzzyScore prefers consecutive matches', () => {
  assert.ok(fuzzyScore('app', 'app.js') > fuzzyScore('app', 'a_p_p.js'));
});

test('fuzzyFilter sorts by score and drops non-matches', () => {
  assert.deepEqual(fuzzyFilter('app', ['zapper.js', 'App.jsx'], (s) => s), ['App.jsx', 'zapper.js']);
  assert.deepEqual(fuzzyFilter('zzz', ['App.jsx'], (s) => s), []);
});
