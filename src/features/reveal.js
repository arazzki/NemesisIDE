const normalize = (p) => String(p || '').split(String.fromCharCode(92)).join('/').replace(/^\.?\//, '').toLowerCase();

export function modelMatchesPath(model, filePath) {
  if (!model || !model.uri) return false;
  let uriPath = model.uri.path || '';
  try { uriPath = decodeURIComponent(uriPath); } catch { /* keep raw path */ }
  const target = normalize(filePath);
  const actual = normalize(uriPath);
  return actual === target || actual.endsWith(`/${target}`);
}

const defaultSchedule = (fn) => (typeof globalThis.requestAnimationFrame === 'function' ? globalThis.requestAnimationFrame(fn) : setTimeout(fn, 16));

// Holds the live Monaco editor (cleared when it is disposed) and a queued reveal for when none is mounted.
export function createRevealController({ schedule = defaultSchedule, maxTries = 60 } = {}) {
  let editor = null;
  let monaco = null;
  let pending = null;

  async function doReveal(target, pos) {
    for (let i = 0; i < maxTries; i++) {
      if (editor !== target) return false;
      if (modelMatchesPath(target.getModel(), pos.path)) break;
      await new Promise((resolve) => schedule(resolve));
    }
    if (editor !== target || !modelMatchesPath(target.getModel(), pos.path)) return false;
    target.revealLineInCenter(pos.line);
    target.setPosition({ lineNumber: pos.line, column: pos.column || 1 });
    target.focus();
    return true;
  }

  return {
    getEditor: () => editor,
    getMonaco: () => monaco,
    attach(newEditor, newMonaco) {
      editor = newEditor;
      monaco = newMonaco;
      newEditor.onDidDispose(() => {
        if (editor === newEditor) {
          editor = null;
          monaco = null;
        }
      });
      if (pending) {
        const queued = pending;
        pending = null;
        return doReveal(newEditor, queued);
      }
      return Promise.resolve(false);
    },
    reveal(path, opts) {
      const pos = { path, line: opts.line, column: opts.column };
      if (!editor) {
        pending = pos;
        return Promise.resolve(false);
      }
      return doReveal(editor, pos);
    }
  };
}
