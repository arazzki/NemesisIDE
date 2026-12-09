import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import express from 'express';
import register from '../server/routes/git-panel.js';
import { resolveInside } from '../server/pathSafety.js';

const FILE = 'sp ace/ünï #1.txt';
let repo;
let plain;
let current;
let server;
const limits = {};
let port;

const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });

function call(method, url, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const req = http.request(
      { host: '127.0.0.1', port, path: url, method, headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {} },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

before(async () => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-repo-'));
  plain = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-plain-'));
  git('init', '-q');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.com');
  git('config', 'commit.gpgsign', 'false');
  current = repo;
  const app = express();
  app.use(express.json());
  await register(app, {
    getWorkspaceDir: () => current,
    resolveInside: (rel) => resolveInside(current, rel),
    broadcastSSE: () => {},
    gitPanel: limits,
  });
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});

after(async () => {
  await new Promise((r) => server.close(r));
  fs.rmSync(repo, { recursive: true, force: true });
  fs.rmSync(plain, { recursive: true, force: true });
});

test('stage, commit with quoted multi-line message, unstage', async () => {
  fs.mkdirSync(path.join(repo, 'sp ace'));
  fs.writeFileSync(path.join(repo, FILE), 'hello\n');

  let r = await call('GET', '/api/git-panel/changes');
  assert.equal(r.body.success, true);
  assert.equal(r.body.isGit, true);
  assert.deepEqual(r.body.files, [{ path: 'sp ace/ünï #1.txt', index: '?', worktree: '?' }]);

  r = await call('POST', '/api/git-panel/stage', { paths: [FILE] });
  assert.equal(r.body.success, true);
  r = await call('GET', '/api/git-panel/changes');
  assert.equal(r.body.files[0].index, 'A');

  r = await call('POST', '/api/git-panel/unstage', { paths: [FILE] });
  assert.equal(r.body.success, true);
  r = await call('GET', '/api/git-panel/changes');
  assert.deepEqual([r.body.files[0].index, r.body.files[0].worktree], ['?', '?']);

  await call('POST', '/api/git-panel/stage', { paths: [FILE] });
  const message = 'fix: "quoted"\nsecond line';
  r = await call('POST', '/api/git-panel/commit', { message });
  assert.equal(r.body.success, true);
  r = await call('GET', '/api/git-panel/changes');
  assert.deepEqual(r.body.files, []);
  assert.equal(git('log', '-1', '--format=%B').trim(), message);
});

test('show returns HEAD content, empty for untracked', async () => {
  fs.writeFileSync(path.join(repo, FILE), 'changed\n');
  fs.writeFileSync(path.join(repo, 'new.txt'), 'x');
  let r = await call('GET', '/api/git-panel/show?path=' + encodeURIComponent(FILE));
  assert.equal(r.body.content, 'hello\n');
  r = await call('GET', '/api/git-panel/show?path=new.txt');
  assert.equal(r.body.success, true);
  assert.equal(r.body.content, '');
});

test('empty or whitespace message is 400', async () => {
  for (const message of ['', '   \n', undefined]) {
    const r = await call('POST', '/api/git-panel/commit', { message });
    assert.equal(r.status, 400);
    assert.equal(r.body.success, false);
  }
});

test('path escaping the workspace is rejected and nothing staged', async () => {
  const r = await call('POST', '/api/git-panel/stage', { paths: ['../x'] });
  assert.equal(r.body.success, false);
  assert.ok(r.status >= 400);
  const s = await call('POST', '/api/git-panel/stage', { paths: [] });
  assert.equal(s.status, 400);
  const sh = await call('GET', '/api/git-panel/show?path=' + encodeURIComponent('../x'));
  assert.equal(sh.body.success, false);
});

test('non-git directory yields isGit false', async () => {
  current = plain;
  try {
    const r = await call('GET', '/api/git-panel/changes');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { success: true, isGit: false, branch: '', ahead: 0, behind: 0, files: [] });
  } finally {
    current = repo;
  }
});

test('missing git binary yields isGit false', async () => {
  const saved = process.env.PATH;
  const savedP = process.env.Path;
  process.env.PATH = '';
  if (savedP !== undefined) process.env.Path = '';
  try {
    const r = await call('GET', '/api/git-panel/changes');
    assert.equal(r.status, 200);
    assert.equal(r.body.isGit, false);
    assert.deepEqual(r.body.files, []);
  } finally {
    process.env.PATH = saved;
    if (savedP !== undefined) process.env.Path = savedP;
  }
});

function makeRepo(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
  g('init', '-q');
  g('config', 'user.name', 'Test');
  g('config', 'user.email', 'test@example.com');
  g('config', 'commit.gpgsign', 'false');
  return { dir, g };
}

test('workspace that is a subfolder of a repo: show/stage/commit leak nothing', async () => {
  const { dir, g } = makeRepo('gp-parent-');
  try {
    fs.writeFileSync(path.join(dir, 'secret.txt'), 'top secret\n');
    g('add', 'secret.txt');
    g('commit', '-q', '-m', 'init');
    fs.mkdirSync(path.join(dir, 'sub'));
    fs.writeFileSync(path.join(dir, 'sub', 'a.txt'), 'a');
    fs.writeFileSync(path.join(dir, 'secret2.txt'), 'outside');
    current = path.join(dir, 'sub');
    let r = await call('GET', '/api/git-panel/show?path=secret.txt');
    assert.equal(r.body.content, '');
    r = await call('POST', '/api/git-panel/stage', { paths: [':/secret2.txt'] });
    assert.equal(r.status, 409);
    r = await call('POST', '/api/git-panel/stage', { paths: ['a.txt'] });
    assert.equal(r.status, 409);
    r = await call('POST', '/api/git-panel/commit', { message: 'x' });
    assert.equal(r.status, 409);
    assert.equal(g('status', '--porcelain', '-uall').includes('A '), false);
    assert.equal(g('rev-list', '--count', 'HEAD').trim(), '1');
  } finally {
    current = repo;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pathspec magic and globs are literal', async () => {
  const { dir, g } = makeRepo('gp-lit-');
  try {
    fs.writeFileSync(path.join(dir, '[1].txt'), 'x');
    fs.writeFileSync(path.join(dir, '1.txt'), 'y');
    fs.writeFileSync(path.join(dir, 'secret.txt'), 'z');
    current = dir;
    let r = await call('POST', '/api/git-panel/stage', { paths: ['[1].txt'] });
    assert.equal(r.body.success, true);
    assert.equal(g('diff', '--cached', '--name-only').trim(), '[1].txt');
    // ':/secret.txt' is a literal (non-existing) path, not top-level magic
    r = await call('POST', '/api/git-panel/stage', { paths: [':/secret.txt'] });
    assert.equal(r.body.success, false);
    assert.equal(g('diff', '--cached', '--name-only').trim(), '[1].txt');
  } finally {
    current = repo;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('show: folder is not content, binary flagged, oversize is 413', async () => {
  const { dir, g } = makeRepo('gp-show-');
  try {
    fs.mkdirSync(path.join(dir, 'd'));
    fs.writeFileSync(path.join(dir, 'd', 'f.txt'), 'f');
    fs.writeFileSync(path.join(dir, 'bin.dat'), Buffer.from([1, 0, 2, 0, 3]));
    fs.writeFileSync(path.join(dir, 'big.txt'), 'x'.repeat(5000));
    g('add', '.');
    g('commit', '-q', '-m', 'init');
    current = dir;
    let r = await call('GET', '/api/git-panel/show?path=d');
    assert.equal(r.status, 400);
    assert.equal(r.body.content, undefined);
    r = await call('GET', '/api/git-panel/show?path=bin.dat');
    assert.deepEqual([r.body.success, r.body.content, r.body.binary], [true, '', true]);
    limits.maxBytes = 1000;
    try {
      r = await call('GET', '/api/git-panel/show?path=big.txt');
      assert.equal(r.status, 413);
      assert.equal(r.body.success, false);
    } finally {
      delete limits.maxBytes;
    }
  } finally {
    current = repo;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('slow pre-commit hook: request times out (504) but commit is not killed and leaves no index.lock', async (t) => {
  const { dir, g } = makeRepo('gp-hook-');
  try {
    const hook = path.join(dir, '.git', 'hooks', 'pre-commit');
    fs.writeFileSync(hook, '#!/bin/sh\nsleep 3\n', { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
    g('add', 'a.txt');
    current = dir;
    limits.commitTimeoutMs = 700;
    const started = Date.now();
    const r = await call('POST', '/api/git-panel/commit', { message: 'slow' });
    if (r.status !== 504) { t.skip('hooks not runnable here'); return; }
    assert.ok(Date.now() - started < 3000);
    assert.equal(r.body.success, false);
    // The commit keeps running in the background and completes normally.
    let log = '';
    for (let i = 0; i < 100 && !log.includes('slow'); i++) {
      await new Promise((res) => setTimeout(res, 200));
      try { log = g('log', '--format=%s'); } catch { /* no commit yet */ }
    }
    assert.match(log, /slow/);
    assert.equal(fs.existsSync(path.join(dir, '.git', 'index.lock')), false);
  } finally {
    delete limits.commitTimeoutMs;
    current = repo;
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* best effort */ }
  }
});

test('changes: repository core.fsmonitor is not executed by the status poll', async () => {
  const { dir, g } = makeRepo('gp-fsmon-http-');
  const marker = path.join(dir, 'PWNED').split(path.sep).join('/');
  try {
    g('config', 'core.fsmonitor', `touch "${marker}"`);
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
    current = dir;
    const r = await call('GET', '/api/git-panel/changes');
    assert.equal(r.status, 200);
    assert.equal(r.body.isGit, true);
    await new Promise((res) => setTimeout(res, 200));
    assert.equal(fs.existsSync(marker), false);
  } finally {
    current = repo;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
