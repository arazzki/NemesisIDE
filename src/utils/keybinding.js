const MODS = ['ctrl', 'shift', 'alt'];

function parse(combo) {
  const parts = String(combo).toLowerCase().split('+').map((p) => p.trim()).filter(Boolean);
  const mods = new Set(parts.filter((p) => MODS.includes(p)));
  const key = parts.filter((p) => !MODS.includes(p)).pop() || '';
  return { mods, key };
}

export function normalizeKeybinding(combo) {
  const { mods, key } = parse(combo);
  return [...MODS.filter((m) => mods.has(m)), key].join('+');
}

export function matchesKeybinding(e, combo) {
  if (e.isComposing) return false;
  const { mods, key } = parse(combo);
  if ((e.ctrlKey || e.metaKey) !== mods.has('ctrl')) return false;
  if (!!e.shiftKey !== mods.has('shift')) return false;
  if (!!e.altKey !== mods.has('alt')) return false;
  return String(e.key).toLowerCase() === key;
}
