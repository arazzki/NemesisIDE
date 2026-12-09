import test from 'node:test';
import assert from 'node:assert/strict';
import { flattenTree } from '../src/utils/tree.js';

test('flattenTree returns file paths depth-first', () => {
  const tree = [
    { name: 'a', path: 'a', type: 'directory', children: [
      { name: 'x.js', path: 'a/x.js', type: 'file', children: null },
      { name: 'b', path: 'a/b', type: 'directory', children: [{ name: 'y.js', path: 'a/b/y.js', type: 'file', children: null }] },
    ] },
    { name: 'z.js', path: 'z.js', type: 'file', children: null },
    { name: 'empty', path: 'empty', type: 'directory', children: null },
  ];
  assert.deepEqual(flattenTree(tree), ['a/x.js', 'a/b/y.js', 'z.js']);
});
test('flattenTree handles empty', () => {
  assert.deepEqual(flattenTree([]), []);
});
