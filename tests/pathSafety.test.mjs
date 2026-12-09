import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveInside } from '../server/pathSafety.js';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nemesis-ws-'));
const root = path.join(base, 'ws');
fs.mkdirSync(root);
fs.mkdirSync(path.join(base, 'ws-evil'));

test('resolves normal and nested paths inside the workspace', () => {
  assert.equal(resolveInside(root, 'a/b.txt'), path.join(root, 'a', 'b.txt'));
  assert.equal(resolveInside(root, 'a/../b'), path.join(root, 'b'));
  assert.equal(resolveInside(root, ''), root);
});

test('rejects traversal, absolute paths and sibling-prefix directories', () => {
  assert.throws(() => resolveInside(root, '../x'), /outside workspace/);
  assert.throws(() => resolveInside(root, 'a/../../x'), /outside workspace/);
  assert.throws(() => resolveInside(root, '../ws-evil/f'), /outside workspace/);
  assert.throws(() => resolveInside(root, path.join(base, 'ws-evil', 'f')), /outside workspace/);
});

test('rejects symlinks that point outside the workspace', (t) => {
  const link = path.join(root, 'link');
  try {
    fs.symlinkSync(path.join(base, 'ws-evil'), link, 'junction');
  } catch {
    return t.skip('symlinks not permitted here');
  }
  assert.throws(() => resolveInside(root, 'link/secret.txt'), /outside workspace/);
});
