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
