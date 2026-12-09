import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePorcelainZ } from '../server/routes/git-panel-ops.js';

test('parses branch, ahead/behind, modified, untracked and renamed', () => {
  const out = '## main...origin/main [ahead 1, behind 2]\0 M a.txt\0?? b.txt\0R  new.txt\0old.txt\0';
  assert.deepEqual(parsePorcelainZ(out), {
    branch: 'main',
    ahead: 1,
    behind: 2,
    files: [
      { path: 'a.txt', index: ' ', worktree: 'M' },
      { path: 'b.txt', index: '?', worktree: '?' },
      { path: 'new.txt', origPath: 'old.txt', index: 'R', worktree: ' ' },
    ],
  });
});

test('detached HEAD yields branch HEAD', () => {
  const r = parsePorcelainZ('## HEAD (no branch)\0');
  assert.equal(r.branch, 'HEAD');
  assert.deepEqual(r.files, []);
});

test('empty output yields no files', () => {
  assert.deepEqual(parsePorcelainZ(''), { branch: '', ahead: 0, behind: 0, files: [] });
});

test('branch without upstream and initial commit', () => {
  assert.equal(parsePorcelainZ('## feat/x\0').branch, 'feat/x');
  assert.equal(parsePorcelainZ('## No commits yet on main\0?? a\0').branch, 'main');
  assert.equal(parsePorcelainZ('## main...origin/main [behind 3]\0').behind, 3);
});

import { splitChanges, canCommit, changeCount } from '../src/features/git-panel/logic.js';

test('splitChanges separates staged and unstaged', () => {
  const { staged, changes } = splitChanges([
    { path: 'a', index: 'M', worktree: 'M' },
    { path: 'b', index: '?', worktree: '?' },
    { path: 'c', index: 'A', worktree: ' ' },
  ]);
  assert.deepEqual(staged.map((f) => f.path), ['a', 'c']);
  assert.deepEqual(changes.map((f) => f.path), ['a', 'b']);
  assert.equal(changeCount([1, 2]), 2);
});

test('canCommit needs non-blank message and staged files', () => {
  assert.equal(canCommit('  ', 1), false);
  assert.equal(canCommit('x', 0), false);
  assert.equal(canCommit('x', 1), true);
});
