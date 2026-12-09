import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flattenTree } from '../../utils/tree.js';
import { parseQuery, rankFiles, shouldRestoreEditorFocus } from './logic.js';

const LIST_ID = 'quick-open-list';
const OVERLAY_ID = 'quick-open';
const optId = (i) => `quick-open-opt-${i}`;

export default function QuickOpen({ api, theme }) {
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const panelRef = useRef(null);
  const timerRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  useEffect(() => api.events.on('quick-open:open', () => {
    clearTimeout(timerRef.current);
    setRaw('');
    setSelected(0);
    setOpen(true);
    // One modal at a time: closes e.g. the palette; the host closes us the same way
    // (reason 'superseded') or on Esc pressed anywhere (reason 'escape').
    api.overlays?.open(OVERLAY_ID, (reason) => closeRef.current?.(reason));
  }), [api]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const parsed = useMemo(() => parseQuery(raw), [raw]);
  const results = useMemo(() => {
    if (!open) return [];
    const paths = flattenTree(api.tree);
    return rankFiles(parsed.query, paths, api.tabs.map((t) => t.path));
  }, [open, parsed.query, api]);

  const index = results.length ? Math.min(selected, results.length - 1) : 0;

  useEffect(() => {
    listRef.current?.children[index]?.scrollIntoView?.({ block: 'nearest' });
  }, [index]);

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

  const run = (path) => {
    if (!path) return;
    close('run');
    api.openFile(path, parsed.line ? { line: parsed.line } : undefined);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected(results.length ? (index + 1) % results.length : 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected(results.length ? (index - 1 + results.length) % results.length : 0);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[index]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close('escape');
    }
  };

  const sb = theme.sidebar;

  return (
    <div
      className="fixed inset-0 z-[1000] flex justify-center items-start pt-[15vh]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close('outside'); }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Buka file cepat"
        className="w-[560px] max-w-[90vw] rounded-lg shadow-2xl overflow-hidden"
        style={{ background: sb.contextMenuBg, border: `1px solid ${sb.contextMenuBorder}`, color: sb.text }}
      >
        <input
          ref={inputRef}
          autoFocus
          role="combobox"
          aria-label="Cari file"
          aria-expanded="true"
          aria-controls={LIST_ID}
          aria-autocomplete="list"
          aria-activedescendant={results[index] ? optId(index) : undefined}
          value={raw}
          onChange={(e) => { setRaw(e.target.value); setSelected(0); }}
          onKeyDown={onKeyDown}
          placeholder="Ketik nama file (tambahkan :baris untuk lompat)…"
          className="w-full px-3 py-2 text-sm outline-none"
          style={{ background: sb.inputBg, color: sb.inputText, borderBottom: `1px solid ${sb.inputBorder}` }}
        />
        <div ref={listRef} id={LIST_ID} role="listbox" aria-label="Daftar file" className="max-h-[320px] overflow-y-auto">
          {results.length === 0 && (
            <div className="px-3 py-3 text-sm" style={{ color: sb.emptyText }}>File tidak ditemukan</div>
          )}
          {results.map((path, i) => {
            const cut = path.lastIndexOf('/') + 1;
            return (
              <div
                key={path}
                id={optId(i)}
                role="option"
                aria-selected={i === index}
                onMouseEnter={() => setSelected(i)}
                onMouseDown={(e) => { e.preventDefault(); run(path); }}
                className="flex items-baseline px-3 py-1.5 text-sm cursor-pointer"
                style={{ background: i === index ? sb.cardBg : 'transparent', color: sb.text }}
              >
                <span className="truncate shrink-0 max-w-[60%]">{path.slice(cut)}</span>
                {cut > 0 && (
                  <span className="ml-2 text-xs truncate" style={{ color: sb.textMuted }}>{path.slice(0, cut - 1)}</span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
