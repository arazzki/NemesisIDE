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

/** Trailing debounce with injectable timers (for tests). */
export function createDebouncer(fn, ms, timers = globalThis) {
  let t = null;
  return {
    trigger() {
      if (t !== null) timers.clearTimeout(t);
      t = timers.setTimeout(() => { t = null; fn(); }, ms);
    },
    cancel() {
      if (t !== null) timers.clearTimeout(t);
      t = null;
    },
  };
}

/** Lets an action through at most once per `minIntervalMs`. */
export function createRateGate(minIntervalMs, now = Date.now) {
  let last = -Infinity;
  return {
    allow() {
      const n = now();
      if (n - last < minIntervalMs) return false;
      last = n;
      return true;
    },
  };
}

/** True when data received at `receivedAt` is younger than `windowMs` at time `now`. */
export function isFresh(receivedAt, now, windowMs) {
  return !!receivedAt && now - receivedAt < windowMs;
}

/**
 * Module-level state that survives the sidebar view unmounting (switching views), scoped to one
 * workspace: reading it for a different workspace starts from `initial` again.
 */
export function createViewStore(initial) {
  let workspace = null;
  let state = { ...initial };
  return {
    get(ws) {
      if (ws !== workspace) {
        workspace = ws;
        state = { ...initial };
      }
      return state;
    },
    set(ws, patch) {
      if (ws !== workspace) {
        workspace = ws;
        state = { ...initial };
      }
      state = { ...state, ...patch };
    },
    reset() {
      workspace = null;
      state = { ...initial };
    },
  };
}

/** Shared by GitView (commit message, pending focus request from Ctrl+Shift+G). */
export const gitViewStore = createViewStore({ message: '' });
let focusRequested = false;
export function requestCommitFocus() { focusRequested = true; }
export function consumeCommitFocus() {
  const r = focusRequested;
  focusRequested = false;
  return r;
}
