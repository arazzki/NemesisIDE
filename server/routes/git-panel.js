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

  app.get('/api/git-panel/changes', async (req, res) => {
    const cwd = ctx.getWorkspaceDir();
    // The workspace must itself be the repository root; a plain folder nested inside
    // some parent repo is treated as non-git so status paths always match workspace paths.
    const top = await runGit(cwd, ['rev-parse', '--show-toplevel']);
    if (top.code !== 0 || !sameDir(top.stdout.trim(), cwd)) return res.json(NOT_GIT);
    const r = await runGit(cwd, ['status', '--porcelain=v1', '-b', '-z', '-uall']);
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
      const r = await runGit(ctx.getWorkspaceDir(), [...args, '--', ...rels]);
      if (r.code !== 0) return fail(res, 500, new Error(r.stderr.trim() || `git ${args[0]} failed`));
      res.json({ success: true });
    });
  }

  app.post('/api/git-panel/commit', async (req, res) => {
    const message = req.body?.message;
    if (typeof message !== 'string' || !message.trim()) return fail(res, 400, new Error('Pesan commit tidak boleh kosong'));
    const r = await runGit(ctx.getWorkspaceDir(), ['commit', '-m', message]);
    if (r.code !== 0) return fail(res, 500, new Error((r.stderr || r.stdout).trim() || 'git commit failed'));
    res.json({ success: true });
  });

  app.get('/api/git-panel/show', async (req, res) => {
    let rel;
    try {
      [rel] = toRelPaths([String(req.query.path || '')]);
    } catch (err) {
      return fail(res, 400, err);
    }
    const r = await runGit(ctx.getWorkspaceDir(), ['show', `HEAD:${rel}`]);
    res.json({ success: true, content: r.code === 0 ? r.stdout : '' });
  });
}
