const LABELS = {
  M: 'Dimodifikasi',
  A: 'Ditambahkan',
  D: 'Dihapus',
  R: 'Diganti nama',
  C: 'Disalin',
  U: 'Konflik',
  '?': 'Tidak terlacak',
};

/** Split porcelain entries into staged (index side) and unstaged (worktree side) groups. */
export function splitChanges(files) {
  const list = Array.isArray(files) ? files : [];
  const staged = [];
  const changes = [];
  for (const f of list) {
    if (f.index !== ' ' && f.index !== '?') staged.push({ ...f, status: f.index });
    if (f.worktree !== ' ') changes.push({ ...f, status: f.worktree });
  }
  return { staged, changes };
}

export function statusLabel(letter) {
  return LABELS[letter] || 'Berubah';
}

export function canCommit(message, stagedCount) {
  return typeof message === 'string' && message.trim().length > 0 && stagedCount > 0;
}

/** Number of distinct changed paths (shown in the status bar). */
export function changeCount(files) {
  return Array.isArray(files) ? files.length : 0;
}

export function baseName(p) {
  const i = p.lastIndexOf('/');
  return i >= 0 ? p.slice(i + 1) : p;
}

export function dirName(p) {
  const i = p.lastIndexOf('/');
  return i >= 0 ? p.slice(0, i) : '';
}

export function postJson(body) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}
