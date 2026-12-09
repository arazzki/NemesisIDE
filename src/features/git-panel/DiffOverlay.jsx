import React, { useEffect, useRef, useState } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import { X } from 'lucide-react';
import { getLanguageFromPath } from '../../utils/languageHelper.js';

const DIALOG_TITLE_ID = 'git-panel-diff-title';
const OVERLAY_ID = 'git-panel.diff';

export default function DiffOverlay({ api, theme }) {
  const [state, setState] = useState(null); // { path, status, original, modified, error }
  const closeRef = useRef(null);
  const returnFocusRef = useRef(null);

  useEffect(() => api.events.on('git-panel:diff', (payload) => {
    if (payload?.path) {
      returnFocusRef.current = document.activeElement;
      setState({ path: payload.path, status: 'loading', original: '', modified: '', error: '' });
    }
  }), [api]);

  const path = state?.path;
  useEffect(() => {
    if (!path) return undefined;
    const controller = new AbortController();
    (async () => {
      try {
        const [head, work] = await Promise.all([
          api.fetchApi(`/api/git-panel/show?path=${encodeURIComponent(path)}`, { signal: controller.signal }),
          api.fetchApi(`/api/file?path=${encodeURIComponent(path)}`, { signal: controller.signal }).catch((err) => {
            if (err?.name === 'AbortError') throw err;
            return { content: '' }; // deleted in the working tree
          })
        ]);
        if (controller.signal.aborted) return;
        setState((s) => (s && s.path === path ? { ...s, status: head.binary ? 'binary' : 'done', original: head.content, modified: work.content } : s));
      } catch (err) {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setState((s) => (s && s.path === path ? { ...s, status: 'error', error: err.message || 'Gagal memuat diff' } : s));
      }
    })();
    return () => controller.abort();
  }, [api, path]);

  useEffect(() => {
    if (!path) return undefined;
    closeRef.current?.focus();
    // One modal at a time: registering closes any other overlay (palette, quick open, ...);
    // the host's window-level Esc closes us whatever has focus.
    if (api.overlays) {
      api.overlays.open(OVERLAY_ID, () => setState(null));
      return () => api.overlays.close(OVERLAY_ID);
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setState(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [api, path]);

  const wasOpen = useRef(false);
  useEffect(() => {
    if (state) {
      wasOpen.current = true;
    } else if (wasOpen.current) {
      wasOpen.current = false;
      const el = returnFocusRef.current;
      if (el && document.contains(el)) el.focus();
    }
  }, [state]);

  if (!state) return null;
  const sb = theme.sidebar;
  const monacoTheme = theme.id || (theme.isLight ? 'vs' : 'vs-dark');

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.5)' }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) setState(null); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={DIALOG_TITLE_ID}
        className="w-[85vw] h-[80vh] rounded-lg shadow-2xl overflow-hidden flex flex-col"
        style={{ background: sb.bg, border: `1px solid ${sb.border}`, color: sb.text }}
      >
        <div className="flex items-center justify-between px-3 py-2 border-b" style={{ borderColor: sb.border }}>
          <div id={DIALOG_TITLE_ID} className="text-sm truncate">
            {`Perubahan: ${state.path}`}
            <span className="ml-2 text-xs" style={{ color: sb.textMuted }}>HEAD ↔ Berkas kerja</span>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Tutup diff"
            title="Tutup (Esc)"
            onClick={() => setState(null)}
            className={`p-1 rounded ${sb.itemHover}`}
            style={{ color: sb.text }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 min-h-0" role="region" aria-label="Perbandingan perubahan">
          {state.status === 'loading' && (
            <div role="status" className="p-3 text-sm" style={{ color: sb.textMuted }}>Memuat…</div>
          )}
          {state.status === 'error' && (
            <div role="alert" className="p-3 text-sm">{state.error}</div>
          )}
          {state.status === 'binary' && (
            <div role="status" className="p-3 text-sm" style={{ color: sb.textMuted }}>File biner tidak dapat ditampilkan</div>
          )}
          {state.status === 'done' && (
            <DiffEditor
              height="100%"
              theme={monacoTheme}
              language={getLanguageFromPath(state.path)}
              original={state.original}
              modified={state.modified}
              options={{ readOnly: true, renderSideBySide: true, automaticLayout: true, minimap: { enabled: false } }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
