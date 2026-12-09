import fs from 'fs';
import path from 'path';
import { runGit, parsePorcelainZ } from './git-panel-ops.js';

const NOT_GIT = { success: true, isGit: false, branch: '', ahead: 0, behind: 0, files: [] };

function sameDir(a, b) {
  try {
    const norm = (p) => fs.realpathSync(p).replace(/[\\/]+$/, '');
    const x = norm(a);
    const y = norm(b);
    return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
  } catch {
    return false;
  }
}

export default function register(app, ctx) {
  const limits = ctx.gitPanel || {}; // optional overrides (tests): { maxBytes, timeoutMs, commitTimeoutMs }
  const git = (args, extra = {}) => runGit(ctx.getWorkspaceDir(), args, { maxBytes: limits.maxBytes, timeoutMs: limits.timeoutMs, ...extra });

  // Shared guard: the workspace must itself be the repository root. Otherwise repo-root-relative
  // git semantics (HEAD:path, whole-index commit) could reach files outside the workspace.
  async function isRepoRoot(signal) {
    const cwd = ctx.getWorkspaceDir();
    const top = await git(['rev-parse', '--show-toplevel'], { signal });
    return top.code === 0 && sameDir(top.stdout.trim(), cwd);
  }

  // Resolve user paths through ctx.resolveInside and return workspace-relative, forward-slash paths.
  function toRelPaths(paths) {
    const root = path.resolve(ctx.getWorkspaceDir());
    return paths.map((p) => {
      if (typeof p !== 'string' || !p) throw new Error('Invalid path');
      const abs = ctx.resolveInside(p);
      const rel = path.relative(root, abs).split(path.sep).join('/');
      if (!rel || rel.startsWith('..')) throw new Error('Access denied: path outside workspace.');
      return rel;
    });
  }

  const fail = (res, status, err) => res.status(status).json({ success: false, error: err?.message || String(err) });
  const gitFail = (res, r, fallback) => {
    if (r.timedOut) return fail(res, 504, new Error('Perintah git melebihi batas waktu'));
    if (r.tooLarge) return fail(res, 413, new Error('File terlalu besar untuk ditampilkan'));
    return fail(res, 500, new Error((r.stderr || '').trim() || fallback));
  };
  const NOT_ROOT = 'Folder kerja bukan akar repository git';

  // Abort read-only git work when the client goes away before the response was sent
  // (runGit honours the signal for read-only commands only).
  const clientGone = (res) => {
    const ac = new AbortController();
    res.on('close', () => { if (!res.writableFinished) ac.abort(); });
    return ac.signal;
  };

  app.get('/api/git-panel/changes', async (req, res) => {
    const signal = clientGone(res);
    if (!(await isRepoRoot(signal))) return signal.aborted ? undefined : res.json(NOT_GIT);
    const r = await git(['status', '--porcelain=v1', '-b', '-z', '-uall'], { signal });
    if (r.aborted) return undefined;
    if (r.tooLarge || r.timedOut) return gitFail(res, r, 'git status failed');
    if (r.code !== 0) return res.json(NOT_GIT);
    res.json({ success: true, isGit: true, ...parsePorcelainZ(r.stdout) });
  });

  for (const [name, args] of [['stage', ['add']], ['unstage', ['reset', '-q']]]) {
    app.post(`/api/git-panel/${name}`, async (req, res) => {
      const paths = req.body?.paths;
      if (!Array.isArray(paths) || paths.length === 0) return fail(res, 400, new Error('paths is required'));
      let rels;
      try {
        rels = toRelPaths(paths);
      } catch (err) {
        return fail(res, 400, err);
      }
      if (!(await isRepoRoot())) return fail(res, 409, new Error(NOT_ROOT));
      const r = await git([...args, '--', ...rels]);
      if (r.code !== 0) return gitFail(res, r, `git ${args[0]} failed`);
      res.json({ success: true });
    });
  }

  app.post('/api/git-panel/commit', async (req, res) => {
    const message = req.body?.message;
    if (typeof message !== 'string' || !message.trim()) return fail(res, 400, new Error('Pesan commit tidak boleh kosong'));
    if (!(await isRepoRoot())) return fail(res, 409, new Error(NOT_ROOT));
    // Commit may run hooks (husky/lint-staged). It is never killed - neither on timeout nor when
    // the client disconnects - because a force-killed commit leaves .git/index.lock behind; after
    // a long timeout the request answers 504 while git finishes in the background.
    const r = await git(['commit', '-m', message], { timeoutMs: limits.commitTimeoutMs ?? 10 * 60 * 1000, killOnTimeout: false });
    if (r.code !== 0) return gitFail(res, r, (r.stdout || '').trim() || 'git commit failed');
    res.json({ success: true });
  });

  app.get('/api/git-panel/show', async (req, res) => {
    let rel;
    try {
      [rel] = toRelPaths([String(req.query.path || '')]);
    } catch (err) {
      return fail(res, 400, err);
    }
    const signal = clientGone(res);
    if (!(await isRepoRoot(signal))) return signal.aborted ? undefined : res.json({ success: true, content: '' });
    const spec = `HEAD:./${rel}`;
    const type = await git(['cat-file', '-t', spec], { signal });
    if (type.aborted) return undefined;
    if (type.timedOut) return gitFail(res, type, 'git failed');
    if (type.code !== 0) return res.json({ success: true, content: '' }); // untracked / no HEAD
    if (type.stdout.trim() !== 'blob') return fail(res, 400, new Error('Path bukan file'));
    const r = await git(['cat-file', 'blob', spec], { signal });
    if (r.aborted) return undefined;
    if (r.tooLarge || r.timedOut) return gitFail(res, r, 'git failed');
    if (r.code !== 0) return res.json({ success: true, content: '' });
    if (r.stdout.slice(0, 8000).includes('\0')) return res.json({ success: true, content: '', binary: true });
    res.json({ success: true, content: r.stdout });
  });
}
