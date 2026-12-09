export function buildSearchUrl({ q, matchCase, wholeWord, isRegex }) {
  return `/api/search?q=${encodeURIComponent(q)}&matchCase=${!!matchCase}&wholeWord=${!!wholeWord}&isRegex=${!!isRegex}`;
}

export function summarize(res) {
  const files = res.results.length;
  if (!files || !res.totalMatches) return 'Tidak ada hasil';
  return `${res.totalMatches} hasil di ${files} file${res.truncated ? ' (hasil dipotong)' : ''}`;
}

/**
 * Module-level state that survives the sidebar view unmounting (switching views), scoped to one
 * workspace: reading it for a different workspace starts from `initial` again.
 */
export function createViewStore(initial) {
  let workspace = null;
  let state = { ...initial };
  const ensure = (ws) => {
    if (ws !== workspace) {
      workspace = ws;
      state = { ...initial };
    }
  };
  return {
    get(ws) {
      ensure(ws);
      return state;
    },
    set(ws, patch) {
      ensure(ws);
      state = { ...state, ...patch };
    },
    reset() {
      workspace = null;
      state = { ...initial };
    },
  };
}

export const DEFAULT_OPTS = { matchCase: false, wholeWord: false, isRegex: false };

/** SearchView state: query, toggles and the last finished result ({ url, data }). */
export const searchViewStore = createViewStore({ q: '', opts: DEFAULT_OPTS, result: null });
