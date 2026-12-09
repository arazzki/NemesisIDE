import { spawn } from 'child_process';

/** Parse `git status --porcelain=v1 -b -z` output. */
export function parsePorcelainZ(out) {
  const result = { branch: '', ahead: 0, behind: 0, files: [] };
  if (!out) return result;
  const parts = out.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i];
    if (!entry) continue;
    if (entry.startsWith('## ')) {
      let head = entry.slice(3);
      const m = head.match(/ \[(.*)\]$/);
      if (m) {
        const a = m[1].match(/ahead (\d+)/);
        const b = m[1].match(/behind (\d+)/);
        if (a) result.ahead = Number(a[1]);
        if (b) result.behind = Number(b[1]);
        head = head.slice(0, m.index);
      }
      const noCommits = head.match(/^No commits yet on (.+)$/) || head.match(/^Initial commit on (.+)$/);
      if (noCommits) head = noCommits[1];
      if (head.startsWith('HEAD (no branch)')) head = 'HEAD';
      const dots = head.indexOf('...');
      result.branch = dots >= 0 ? head.slice(0, dots) : head;
      continue;
    }
    const index = entry[0];
    const worktree = entry[1];
    const file = { path: entry.slice(3), index, worktree };
    if (index === 'R' || index === 'C' || worktree === 'R' || worktree === 'C') {
      file.origPath = parts[++i] || '';
    }
    result.files.push(file);
  }
  return result;
}

export const DEFAULT_TIMEOUT_MS = 15000; // status/add/reset/show; callers may pass a longer one (commit uses 60 s)
export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

function killTree(child) {
  try {
    if (process.platform === 'win32' && child.pid) {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { shell: false, windowsHide: true, stdio: 'ignore' }).on('error', () => {});
    }
    child.kill();
  } catch {
    /* already gone */
  }
}

/**
 * Run git with an argument array (never a shell). Pathspecs are always literal.
 * Resolves with { code, stdout, stderr, missing?, timedOut?, tooLarge? }; never rejects.
 * opts: { timeoutMs, maxBytes }.
 */
export function runGit(cwd, args, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  return new Promise((resolve) => {
    let child;
    let done = false;
    let timer;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(result);
    };
    try {
      child = spawn('git', ['--literal-pathspecs', ...args], {
        cwd,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      });
    } catch (err) {
      finish({ code: -1, stdout: '', stderr: String(err.message || err), missing: true });
      return;
    }
    const out = [];
    const errc = [];
    let size = 0;
    child.stdout.on('data', (d) => {
      size += d.length;
      if (size > maxBytes) {
        killTree(child);
        finish({ code: -1, stdout: '', stderr: 'Output too large', tooLarge: true });
        return;
      }
      out.push(d);
    });
    child.stderr.on('data', (d) => { if (errc.length < 64) errc.push(d); });
    child.on('error', (err) => {
      finish({ code: -1, stdout: '', stderr: String(err.message || err), missing: err.code === 'ENOENT' });
    });
    child.on('close', (code) => {
      finish({
        code: code ?? -1,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(errc).toString('utf8'),
      });
    });
    timer = setTimeout(() => {
      killTree(child);
      finish({ code: -1, stdout: '', stderr: 'git timed out', timedOut: true });
    }, timeoutMs);
  });
}
