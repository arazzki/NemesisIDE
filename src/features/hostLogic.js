// Pure helpers used by FeatureHost (kept framework-free so they can be unit-tested).

/**
 * Cheap signature of the tab strip: tab paths (in order), their dirty flags and the active path.
 * Content is deliberately excluded so typing does not emit 'tabs:changed' on every keystroke.
 */
export function tabsSignature(tabs, activeTabPath) {
  const list = Array.isArray(tabs) ? tabs : [];
  return `${activeTabPath ?? ''}\u0001${list.map((t) => `${t.isDirty ? '*' : ''}${t.path}`).join('\u0000')}`;
}

/**
 * One-modal-at-a-time registry for feature overlays.
 * open(id, close): registers `close` for `id` and closes every other registered overlay first
 *   (calling their close('superseded')).
 * close(id): forgets `id` (call it from the overlay's own close path).
 * closeTop(): closes the topmost overlay with close('escape') (window-level Esc); returns
 *   whether one was closed.
 */
export function createOverlayStack(onOpen) {
  let entries = [];
  const callClose = (entry, reason) => {
    try {
      entry.close(reason);
    } catch (err) {
      console.error('[features] overlay close failed:', err);
    }
  };
  return {
    open(id, close) {
      const others = entries.filter((e) => e.id !== id);
      entries = [];
      others.forEach((e) => callClose(e, 'superseded'));
      entries.push({ id, close });
      if (onOpen) onOpen(id);
    },
    close(id) {
      entries = entries.filter((e) => e.id !== id);
    },
    closeTop() {
      const top = entries[entries.length - 1];
      if (!top) return false;
      entries = entries.slice(0, -1);
      callClose(top, 'escape');
      return true;
    },
    top() {
      return entries[entries.length - 1] || null;
    },
    size() {
      return entries.length;
    }
  };
}

/**
 * Keybinding dispatcher gate: while a modal is open only commands flagged `allowInModal`
 * (those that replace the current modal, e.g. palette / quick open) may run.
 */
export function shouldDispatchCommand(cmd, modalOpen) {
  return !modalOpen || !!(cmd && cmd.allowInModal);
}
