import { flattenTree } from '../../utils/tree.js';
import { serializeSession, parseSession, planRestore, sessionKey } from './logic.js';

const DEBOUNCE_MS = 300;
// After an in-app workspace switch, wait for api.tree to reflect the new folder (App fetches it
// after emitting workspace:changed): poll every TREE_POLL_MS for at most TREE_WAIT_MS.
const TREE_POLL_MS = 100;
const TREE_WAIT_MS = 3000;
// After a degraded/empty restore, tab changes in this window (the restore's own late echoes, the
// host's default first-file open) are not persisted, so they cannot clobber a larger saved session.
const HOLD_AFTER_DEGRADED_MS = 1500;

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function createSessionRestore({
  storage = defaultStorage(),
  setTimeoutFn = (fn, ms) => setTimeout(fn, ms),
  clearTimeoutFn = (id) => clearTimeout(id),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
} = {}) {
  let currentPath = null; // workspace the session is tracked for
  let restoreToken = 0; // bumped by every restore; only the latest one may finish
  let activeRestore = null; // token of the restore in flight (writes are blocked meanwhile)
  let holdUntil = 0;
  let timer = null;
  let subscribed = false;

  const read = (path) => {
    try {
      return storage ? storage.getItem(sessionKey(path)) : null;
    } catch {
      return null;
    }
  };

  const cancelTimer = () => {
    if (timer !== null) clearTimeoutFn(timer);
    timer = null;
  };

  const writesBlocked = () => activeRestore !== null || now() < holdUntil;

  // Opens the saved tabs of `path`; returns the number of files opened.
  async function restore(api, path) {
    const token = ++restoreToken;
    activeRestore = token;
    cancelTimer();
    let opened = 0;
    let saved = 0;
    try {
      const session = parseSession(read(path));
      saved = session.paths.length;
      const plan = planRestore(session, flattenTree(api.tree));
      for (const p of plan.paths) {
        // Superseded by a newer restore or a workspace switch: stop here.
        if (token !== restoreToken || currentPath !== path) break;
        try {
          await api.openFile(p);
          opened++;
        } catch {
          // a file that cannot be opened is skipped
        }
      }
    } finally {
      if (activeRestore === token) {
        activeRestore = null;
        if (saved > 0 && opened < saved) holdUntil = now() + HOLD_AFTER_DEGRADED_MS;
      }
    }
    return opened;
  }

  async function restoreAfterSwitch(api, path, treeAtSwitch) {
    const token = ++restoreToken;
    activeRestore = token; // block writes for the new workspace right away
    for (let waited = 0; waited < TREE_WAIT_MS; waited += TREE_POLL_MS) {
      if (api.workspace.path === path && api.tree !== treeAtSwitch) break;
      await sleep(TREE_POLL_MS);
      if (token !== restoreToken || currentPath !== path) return; // superseded meanwhile
    }
    if (token !== restoreToken || currentPath !== path) return;
    await restore(api, path);
  }

  const subscribe = (api) => {
    if (subscribed) return;
    subscribed = true;
    api.events.on('workspace:changed', (ws) => {
      if (!ws || ws.path === currentPath) return;
      currentPath = ws.path;
      cancelTimer(); // never write the old workspace's tabs under another key
      holdUntil = 0;
      restoreAfterSwitch(api, ws.path, api.tree).catch(() => {});
    });
    api.events.on('tabs:changed', () => {
      if (writesBlocked() || !currentPath) return;
      cancelTimer();
      timer = setTimeoutFn(() => {
        timer = null;
        const path = api.workspace.path;
        if (writesBlocked() || !path || path !== currentPath) return;
        try {
          if (storage) storage.setItem(sessionKey(path), serializeSession(api.tabs, api.activeTabPath));
        } catch {
          // quota exceeded / storage disabled: session persistence is best-effort
        }
      }, DEBOUNCE_MS);
    });
  };

  return {
    id: 'session-restore',
    async onReady(api) {
      currentPath = api.workspace.path;
      subscribe(api);
      return (await restore(api, currentPath)) > 0;
    },
  };
}

export default createSessionRestore();
