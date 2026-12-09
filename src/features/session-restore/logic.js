export function sessionKey(workspacePath) {
  return 'nemesis.session:' + workspacePath;
}

export function serializeSession(tabs, activeTabPath) {
  const paths = (tabs || []).map((t) => t && t.path).filter((p) => typeof p === 'string' && p);
  const active = paths.includes(activeTabPath) ? activeTabPath : null;
  return JSON.stringify({ paths, active });
}

export function parseSession(raw) {
  const empty = { paths: [], active: null };
  if (typeof raw !== 'string') return empty;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.paths)) return empty;
  const paths = [...new Set(data.paths.filter((p) => typeof p === 'string' && p))];
  const active = typeof data.active === 'string' && paths.includes(data.active) ? data.active : null;
  return { paths, active };
}

// Keep only files that still exist; open the active one last so it ends up focused.
export function planRestore(session, availablePaths) {
  const available = new Set(availablePaths);
  const paths = session.paths.filter((p) => available.has(p));
  const active = session.active !== null && paths.includes(session.active) ? session.active : null;
  if (active === null) return { paths, active };
  return { paths: [...paths.filter((p) => p !== active), active], active };
}
