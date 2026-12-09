import { normalizeKeybinding } from '../utils/keybinding.js';

export function buildRegistry(modules) {
  const commands = [];
  const sidebarViews = [];
  const statusItems = [];
  const overlays = [];
  const onReadyHooks = [];
  const commandIds = new Set();
  const keybindings = new Set();
  const viewIds = new Set();

  for (const mod of modules) {
    if (!mod || !mod.id) throw new Error('Feature module missing id');
    for (const cmd of mod.commands || []) {
      if (commandIds.has(cmd.id)) throw new Error(`Duplicate command id: ${cmd.id}`);
      commandIds.add(cmd.id);
      if (cmd.keybinding) {
        const kb = normalizeKeybinding(cmd.keybinding);
        if (keybindings.has(kb)) throw new Error(`Duplicate keybinding: ${kb}`);
        keybindings.add(kb);
      }
      commands.push(cmd);
    }
    for (const view of mod.sidebarViews || []) {
      if (viewIds.has(view.id)) throw new Error(`Duplicate sidebar view id: ${view.id}`);
      viewIds.add(view.id);
      sidebarViews.push(view);
    }
    statusItems.push(...(mod.statusItems || []));
    overlays.push(...(mod.overlays || []));
    if (mod.onReady) onReadyHooks.push(mod.onReady);
  }

  statusItems.sort((a, b) => {
    if (a.align !== b.align) return a.align === 'left' ? -1 : 1;
    return a.priority - b.priority;
  });

  return { commands, sidebarViews, statusItems, overlays, onReadyHooks };
}
