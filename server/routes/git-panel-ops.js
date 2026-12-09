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

/** Run git with an argument array (never a shell). Resolves with code -1 + ENOENT stderr if git is missing. */
export function runGit(cwd, args) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn('git', args, { cwd, shell: false, windowsHide: true });
    } catch (err) {
      resolve({ code: -1, stdout: '', stderr: String(err.message || err), missing: true });
      return;
    }
    const out = [];
    const errc = [];
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => errc.push(d));
    child.on('error', (err) => {
      resolve({ code: -1, stdout: '', stderr: String(err.message || err), missing: err.code === 'ENOENT' });
    });
    child.on('close', (code) => {
      resolve({
        code: code ?? -1,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(errc).toString('utf8'),
      });
    });
  });
}
