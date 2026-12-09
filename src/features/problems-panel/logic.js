// Monaco MarkerSeverity: Hint 1, Info 2, Warning 4, Error 8.
const ERROR = 8;
const WARNING = 4;
const INFO = 2;
const DEFAULT_CAP = 500;

export function countBySeverity(markers) {
  const out = { errors: 0, warnings: 0, infos: 0 };
  for (const m of markers) {
    if (m.severity === ERROR) out.errors++;
    else if (m.severity === WARNING) out.warnings++;
    else if (m.severity === INFO) out.infos++;
  }
  return out;
}

// Monaco model URIs have a leading '/' (and may carry a file:// scheme); tab paths are workspace-relative.
export function markerToPath(resourcePath) {
  let p = String(resourcePath ?? '').replace(/^file:\/\//, '');
  try { p = decodeURIComponent(p); } catch { /* keep raw */ }
  return p.startsWith('/') ? p.slice(1) : p;
}

// Drops hints, sorts (errors first, then by line), caps the rendered entries and groups by file.
export function groupMarkers(markers, cap = DEFAULT_CAP) {
  const shown = markers
    .filter((m) => m.severity === ERROR || m.severity === WARNING || m.severity === INFO)
    .sort((a, b) => b.severity - a.severity || a.startLineNumber - b.startLineNumber);
  const total = shown.length;
  const groups = [];
  const byPath = new Map();
  for (const m of shown.slice(0, cap)) {
    const path = markerToPath(m.resource?.path);
    let group = byPath.get(path);
    if (!group) {
      group = { path, items: [] };
      byPath.set(path, group);
      groups.push(group);
    }
    group.items.push({ severity: m.severity, message: m.message, line: m.startLineNumber, column: m.startColumn });
  }
  groups.sort((a, b) => a.path.localeCompare(b.path));
  return { groups, total, hidden: Math.max(0, total - cap) };
}

export function shouldRestoreEditorFocus({ reason, activeElementIsBodyOrPalette }) {
  return (reason === 'escape' || reason === 'outside') && !!activeElementIsBodyOrPalette;
}

// Tailwind class for the severity icon; info returns '' so the caller uses the theme muted colour.
export function severityClass(severity) {
  if (severity === ERROR) return 'text-red-500';
  if (severity === WARNING) return 'text-amber-500';
  return '';
}
