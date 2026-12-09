import { fuzzyScore } from '../../utils/fuzzy.js';

const DEFAULT_LIMIT = 50;
const BASENAME_BONUS = 20;

export function parseQuery(raw) {
  const text = String(raw ?? '').trim();
  const m = /^(.*):(\d+)$/.exec(text);
  if (m && m[1] && Number(m[2]) > 0) return { query: m[1], line: Number(m[2]) };
  return { query: text };
}

function baseName(p) {
  return p.slice(p.lastIndexOf('/') + 1);
}

export function rankFiles(query, paths, openPaths, limit = DEFAULT_LIMIT) {
  const open = new Set(openPaths);
  if (!query) {
    const openFirst = openPaths.filter((p) => paths.includes(p));
    const rest = paths.filter((p) => !open.has(p)).sort((a, b) => a.localeCompare(b));
    return [...openFirst, ...rest].slice(0, limit);
  }
  const scored = [];
  for (let i = 0; i < paths.length; i++) {
    const p = paths[i];
    const full = fuzzyScore(query, p);
    const base = fuzzyScore(query, baseName(p));
    if (full === null && base === null) continue;
    const s = Math.max(full ?? -Infinity, base === null ? -Infinity : base + BASENAME_BONUS);
    scored.push({ p, s, o: open.has(p) ? 1 : 0, i });
  }
  scored.sort((a, b) => b.s - a.s || b.o - a.o || a.p.length - b.p.length || a.i - b.i);
  return scored.slice(0, limit).map((x) => x.p);
}

export function shouldRestoreEditorFocus({ reason, activeElementIsBodyOrPalette }) {
  return (reason === 'escape' || reason === 'outside') && !!activeElementIsBodyOrPalette;
}
