import { fuzzyFilter } from '../../utils/fuzzy.js';

export function rankCommands(query, commands) {
  const visible = commands.filter((c) => !c.hidden);
  if (!query) return visible;
  return fuzzyFilter(query, visible, (c) => c.title);
}

export function shouldRestoreEditorFocus({ reason, activeElementIsBodyOrPalette }) {
  return (reason === 'escape' || reason === 'outside') && !!activeElementIsBodyOrPalette;
}
