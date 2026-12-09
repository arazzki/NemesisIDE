import React, { useEffect, useMemo, useRef, useState } from 'react';
import { XCircle, AlertTriangle, Info } from 'lucide-react';
import { groupMarkers, severityClass, shouldRestoreEditorFocus } from './logic.js';

const LIST_ID = 'problems-list';
const OVERLAY_ID = 'problems-panel';
const optId = (i) => `problems-opt-${i}`;
const SEVERITY = {
  8: { icon: XCircle, label: 'Kesalahan' },
  4: { icon: AlertTriangle, label: 'Peringatan' },
  2: { icon: Info, label: 'Info' }
};

export default function ProblemsOverlay({ api, theme }) {
  const [open, setOpen] = useState(false);
  const [markers, setMarkers] = useState([]);
  const [selected, setSelected] = useState(0);
  const listRef = useRef(null);
  const panelRef = useRef(null);
  const timerRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  useEffect(() => api.events.on('problems:open', () => {
    clearTimeout(timerRef.current);
    setSelected(0);
    setOpen(true);
    // One modal at a time: closes e.g. the palette; the host closes us the same way
    // (reason 'superseded') or on Esc pressed anywhere (reason 'escape').
    api.overlays?.open(OVERLAY_ID, (reason) => closeRef.current?.(reason));
  }), [api]);

  // While open, read markers and keep them live (re-subscribed if the editor remounts).
  useEffect(() => {
    if (!open) return undefined;
    let sub = null;
    const attach = () => {
      sub?.dispose?.();
      sub = null;
      const monaco = api.getMonaco();
      if (!monaco) { setMarkers([]); return; }
      const read = () => setMarkers(monaco.editor.getModelMarkers({}));
      read();
      sub = monaco.editor.onDidChangeMarkers(read);
    };
    attach();
    const off = api.events.on('editor:ready', attach);
    return () => { off(); sub?.dispose?.(); };
  }, [open, api]);

  useEffect(() => {
    if (open) listRef.current?.focus();
  }, [open]);

  const { groups, total, hidden } = useMemo(() => groupMarkers(markers), [markers]);
  const flat = useMemo(() => groups.flatMap((g) => g.items.map((item) => ({ ...item, path: g.path }))), [groups]);
  const index = flat.length ? Math.min(selected, flat.length - 1) : 0;

  useEffect(() => {
    listRef.current?.querySelector(`#${optId(index)}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [index, open]);

  if (!open) return null;

  const close = (reason) => {
    api.overlays?.close(OVERLAY_ID);
    setOpen(false);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const el = document.activeElement;
      const activeElementIsBodyOrPalette = !el || el === document.body || !!panelRef.current?.contains(el);
      if (shouldRestoreEditorFocus({ reason, activeElementIsBodyOrPalette })) api.getEditor()?.focus();
    }, 0);
  };

  closeRef.current = close;

  const run = (entry) => {
    if (!entry) return;
    close('run');
    api.openFile(entry.path, { line: entry.line, column: entry.column });
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected(flat.length ? (index + 1) % flat.length : 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected(flat.length ? (index - 1 + flat.length) % flat.length : 0);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(flat[index]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close('escape');
    }
  };

  const sb = theme.sidebar;
  let flatIndex = 0;

  return (
    <div
      className="fixed inset-0 z-[1000] flex justify-center items-start pt-[15vh]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close('outside'); }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Masalah"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onFocus={(e) => { if (e.target === e.currentTarget) listRef.current?.focus(); }}
        className="w-[640px] max-w-[90vw] rounded-lg shadow-2xl overflow-hidden"
        style={{ background: sb.contextMenuBg, border: `1px solid ${sb.contextMenuBorder}`, color: sb.text }}
      >
        <div className="px-3 py-2 text-xs font-semibold" style={{ color: sb.headerText, borderBottom: `1px solid ${sb.border}` }}>
          {`Masalah (${total})`}
        </div>
        <div
          ref={listRef}
          id={LIST_ID}
          role="listbox"
          tabIndex={0}
          aria-label="Daftar masalah"
          aria-activedescendant={flat[index] ? optId(index) : undefined}
          className="max-h-[360px] overflow-y-auto outline-none"
        >
          {flat.length === 0 && (
            <div className="px-3 py-3 text-sm" style={{ color: sb.emptyText }}>Tidak ada masalah</div>
          )}
          {groups.map((g) => (
            <div key={g.path} role="group" aria-label={g.path}>
              <div className="px-3 py-1 text-xs font-semibold truncate" style={{ color: sb.headerText, background: sb.cardBg }}>
                {`${g.path} (${g.items.length})`}
              </div>
              {g.items.map((item) => {
                const i = flatIndex++;
                const sev = SEVERITY[item.severity];
                const Icon = sev.icon;
                return (
                  <div
                    key={i}
                    id={optId(i)}
                    role="option"
                    aria-selected={i === index}
                    aria-label={`${sev.label}: ${item.message}, baris ${item.line}, kolom ${item.column}`}
                    onMouseEnter={() => setSelected(i)}
                    onMouseDown={(e) => { e.preventDefault(); run({ path: g.path, ...item }); }}
                    className="flex items-center px-3 py-1.5 text-sm cursor-pointer"
                    style={{ background: i === index ? sb.cardBg : 'transparent', color: sb.text }}
                  >
                    <Icon
                      size={14}
                      aria-hidden="true"
                      className={`shrink-0 mr-2 ${severityClass(item.severity)}`}
                      style={item.severity === 8 || item.severity === 4 ? undefined : { color: sb.textMuted }}
                    />
                    <span className="truncate flex-1">{item.message}</span>
                    <span className="ml-2 text-xs shrink-0" style={{ color: sb.textMuted }}>{`${item.line}:${item.column}`}</span>
                  </div>
                );
              })}
            </div>
          ))}
          {hidden > 0 && (
            <div className="px-3 py-2 text-xs" style={{ color: sb.textMuted }}>{`dan ${hidden} lainnya`}</div>
          )}
        </div>
      </div>
    </div>
  );
}
