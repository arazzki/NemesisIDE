import { flattenTree } from '../../utils/tree.js';
import { serializeSession, parseSession, planRestore, sessionKey } from './logic.js';

const DEBOUNCE_MS = 300;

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
} = {}) {
  let currentPath = null; // workspace the session is tracked for
  let restoring = false;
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

  const subscribe = (api) => {
    if (subscribed) return;
    subscribed = true;
    api.events.on('workspace:changed', (ws) => {
      if (!ws || ws.path === currentPath) return;
      currentPath = ws.path;
      cancelTimer(); // never write the old workspace's tabs under another key
    });
    api.events.on('tabs:changed', () => {
      if (restoring || !currentPath) return;
      cancelTimer();
      timer = setTimeoutFn(() => {
        timer = null;
        const path = api.workspace.path;
        if (restoring || !path || path !== currentPath) return;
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
      const startPath = api.workspace.path;
      currentPath = startPath;
      restoring = true;
      subscribe(api);
      let opened = 0;
      try {
        const plan = planRestore(parseSession(read(startPath)), flattenTree(api.tree));
        for (const p of plan.paths) {
          if (currentPath !== startPath) break; // workspace switched mid-restore
          try {
            await api.openFile(p);
            opened++;
          } catch {
            // a file that cannot be opened is skipped
          }
        }
      } finally {
        restoring = false;
      }
      return opened > 0;
    },
  };
}

export default createSessionRestore();
