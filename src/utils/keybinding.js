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
  const pressed = String(e.key).toLowerCase();
  if (pressed === key) return true;
  // A Latin letter/digit in e.key is authoritative: on Dvorak/AZERTY the physical key (e.code)
  // differs, and matching it would steal the editor's own shortcuts (e.g. Dvorak Ctrl+L).
  if (/^[a-z0-9]$/.test(pressed)) return false;
  // Shift/Option or a non-Latin layout change e.key (e.g. Shift+9 -> '(', Cyrillic 'з');
  // fall back to the physical key.
  return !!e.code && e.code === codeForKey(key);
}
