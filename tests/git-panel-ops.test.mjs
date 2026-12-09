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

// --- C1: repository config must not run code for read-only commands ---
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { runGit, gitEnv } from '../server/routes/git-panel-ops.js';

function fsmonitorRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-fsmon-'));
  const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
  g('init', '-q');
  const marker = path.join(dir, 'PWNED').split(path.sep).join('/');
  g('config', 'core.fsmonitor', `touch "${marker}"`);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
  return { dir, marker };
}

test('status via runGit does not execute core.fsmonitor from repo config', async () => {
  const { dir, marker } = fsmonitorRepo();
  try {
    const r = await runGit(dir, ['status', '--porcelain=v1', '-b', '-z', '-uall']);
    assert.equal(r.code, 0, r.stderr);
    await new Promise((res) => setTimeout(res, 200));
    assert.equal(fs.existsSync(marker), false, 'fsmonitor hook was executed');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('gitEnv strips repository/config redirection variables', () => {
  const env = gitEnv({
    PATH: 'p', GIT_DIR: 'x', GIT_WORK_TREE: 'x', GIT_INDEX_FILE: 'x', GIT_CONFIG: 'x', GIT_CONFIG_GLOBAL: 'x',
    GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: 'x', GIT_CONFIG_PARAMETERS: 'x',
    GIT_EXEC_PATH: 'x', GIT_SSH: 'x', GIT_SSH_COMMAND: 'x', GIT_ASKPASS: 'x', SSH_ASKPASS: 'x', GIT_EXTERNAL_DIFF: 'x',
    GIT_OBJECT_DIRECTORY: 'x', GIT_ALTERNATE_OBJECT_DIRECTORIES: 'x', GIT_COMMON_DIR: 'x', GIT_NAMESPACE: 'x', GIT_CEILING_DIRECTORIES: 'keep',
  });
  for (const k of Object.keys(env)) {
    assert.ok(['PATH', 'GIT_TERMINAL_PROMPT', 'GIT_OPTIONAL_LOCKS', 'GIT_CEILING_DIRECTORIES'].includes(k), `unexpected ${k}`);
  }
  assert.equal(env.PATH, 'p');
  assert.equal(env.GIT_TERMINAL_PROMPT, '0');
  assert.equal(env.GIT_OPTIONAL_LOCKS, '0');
});

test('runGit: abort signal stops read-only commands but is ignored for writes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-abort-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
    const ac = new AbortController();
    ac.abort();
    const r = await runGit(dir, ['status', '--porcelain=v1'], { signal: ac.signal });
    assert.equal(r.aborted, true);
    const w = await runGit(dir, ['add', '--', 'a.txt'], { signal: ac.signal });
    assert.equal(w.code, 0, w.stderr);
    assert.equal(w.aborted, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- C2 / I3 client helpers ---
import { createDebouncer, createRateGate, isFresh, createViewStore } from '../src/features/git-panel/logic.js';

function fakeTimers() {
  let now = 0;
  let id = 0;
  const timers = new Map();
  return {
    setTimeout: (fn, ms) => { timers.set(++id, { fn, at: now + ms }); return id; },
    clearTimeout: (t) => timers.delete(t),
    advance(ms) {
      now += ms;
      for (const [k, t] of [...timers]) if (t.at <= now) { timers.delete(k); t.fn(); }
    },
    pending: () => timers.size,
  };
}

test('createDebouncer: trailing call after quiet period, cancel drops it', () => {
  const ft = fakeTimers();
  let calls = 0;
  const d = createDebouncer(() => calls++, 1000, ft);
  d.trigger(); ft.advance(500); d.trigger(); ft.advance(500); d.trigger(); ft.advance(999);
  assert.equal(calls, 0);
  ft.advance(1);
  assert.equal(calls, 1);
  d.trigger(); d.cancel(); ft.advance(5000);
  assert.equal(calls, 1);
  assert.equal(ft.pending(), 0);
});

test('createRateGate: allows at most once per interval', () => {
  let now = 0;
  const g = createRateGate(5000, () => now);
  assert.equal(g.allow(), true);
  now = 4999; assert.equal(g.allow(), false);
  now = 5000; assert.equal(g.allow(), true);
  now = 6000; assert.equal(g.allow(), false);
});

test('isFresh: data received within the window counts as fresh', () => {
  assert.equal(isFresh(1000, 1500, 1000), true);
  assert.equal(isFresh(1000, 2000, 1000), false);
  assert.equal(isFresh(0, 2000, 1000), false);
});

test('createViewStore: keeps state per workspace and resets on workspace change', () => {
  const s = createViewStore({ message: '' });
  assert.equal(s.get('/a').message, '');
  s.set('/a', { message: 'wip' });
  assert.equal(s.get('/a').message, 'wip');
  assert.equal(s.get('/b').message, '');
  assert.equal(s.get('/a').message, '', 'switching workspace resets');
  s.set('/a', { message: 'x' });
  s.reset();
  assert.equal(s.get('/a').message, '');
});
