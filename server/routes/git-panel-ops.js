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

export const DEFAULT_TIMEOUT_MS = 15000; // status/add/reset/show; commit passes its own (see git-panel.js)
export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

// Commands that only read the repository: they get --no-optional-locks and may be killed
// (on timeout or when the HTTP client goes away) without leaving a lock file behind.
const READ_ONLY = new Set(['status', 'rev-parse', 'cat-file', 'show']);

// Environment variables that could redirect git to another repository/index/config or make it
// run programs (exec path, ssh, askpass, external diff, editors, pager).
const UNSAFE_ENV = /^(GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|NAMESPACE|EXEC_PATH|EXTERNAL_DIFF|ASKPASS|SSH|SSH_COMMAND|SSH_VARIANT|PROXY_COMMAND|EDITOR|SEQUENCE_EDITOR|PAGER|CONFIG|CONFIG_.*)|SSH_ASKPASS)$/i;

/** Environment for git child processes: inherited env minus redirection/exec overrides. */
export function gitEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (!UNSAFE_ENV.test(k)) out[k] = v;
  }
  out.GIT_TERMINAL_PROMPT = '0';
  out.GIT_OPTIONAL_LOCKS = '0';
  return out;
}

/**
 * Global options prepended to every git invocation. core.fsmonitor=false stops a repository's own
 * config from running a program on `git status` (the panel polls status without any click).
 */
export function gitGlobalArgs(args) {
  const head = ['-c', 'core.fsmonitor=false'];
  if (READ_ONLY.has(args[0])) head.push('--no-optional-locks');
  head.push('--literal-pathspecs');
  return head;
}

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
 * opts: { timeoutMs, maxBytes, signal, killOnTimeout }.
 *  - signal (AbortSignal): kills the child and resolves { aborted: true } - honoured for read-only
 *    commands only, so a write (add/reset/commit) is never interrupted half-way.
 *  - killOnTimeout (default true): false resolves { timedOut: true } but lets git finish on its
 *    own (used for commit: force-killing it can leave .git/index.lock behind).
 */
export function runGit(cwd, args, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const killOnTimeout = opts.killOnTimeout ?? true;
  const signal = READ_ONLY.has(args[0]) ? opts.signal : undefined;
  return new Promise((resolve) => {
    let child;
    let done = false;
    let timer;
    let onAbort;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      resolve(result);
    };
    if (signal?.aborted) {
      finish({ code: -1, stdout: '', stderr: 'aborted', aborted: true });
      return;
    }
    try {
      child = spawn('git', [...gitGlobalArgs(args), ...args], {
        cwd,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: gitEnv(process.env),
      });
    } catch (err) {
      finish({ code: -1, stdout: '', stderr: String(err.message || err), missing: true });
      return;
    }
    const out = [];
    const errc = [];
    let size = 0;
    child.stdout.on('data', (d) => {
      if (done) return; // drained after an un-killed timeout, or already over the cap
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
    if (signal) {
      onAbort = () => {
        if (done) return;
        killTree(child);
        finish({ code: -1, stdout: '', stderr: 'aborted', aborted: true });
      };
      signal.addEventListener('abort', onAbort, { once: true });
    }
    timer = setTimeout(() => {
      if (killOnTimeout) {
        killTree(child);
      } else {
        // Let git finish (and release its locks) in the background without keeping Node alive.
        child.unref();
        child.stdout?.unref?.();
        child.stderr?.unref?.();
      }
      finish({ code: -1, stdout: '', stderr: 'git timed out', timedOut: true });
    }, timeoutMs);
  });
}
