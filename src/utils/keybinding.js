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

const PUNCT_CODES = {
  '/': 'Slash', '.': 'Period', ',': 'Comma', ';': 'Semicolon', "'": 'Quote', '-': 'Minus', '=': 'Equal',
  '[': 'BracketLeft', ']': 'BracketRight', '`': 'Backquote'
};

function codeForKey(key) {
  if (/^[a-z]$/.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  return PUNCT_CODES[key] || null;
}

export function matchesKeybinding(e, combo) {
  if (e.isComposing) return false;
  const { mods, key } = parse(combo);
  if ((e.ctrlKey || e.metaKey) !== mods.has('ctrl')) return false;
  if (!!e.shiftKey !== mods.has('shift')) return false;
  if (!!e.altKey !== mods.has('alt')) return false;
  if (String(e.key).toLowerCase() === key) return true;
  // Shift/Option change e.key (e.g. Shift+9 -> '('); fall back to the physical key.
  return !!e.code && e.code === codeForKey(key);
}
