import React, { useEffect, useMemo, useRef, useState } from 'react';
import { rankCommands, shouldRestoreEditorFocus } from './logic.js';

const OVERLAY_ID = 'command-palette';

export default function Palette({ api, theme }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const panelRef = useRef(null);
  const timerRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  useEffect(() => api.events.on('command-palette:open', () => {
    clearTimeout(timerRef.current);
    setQuery('');
    setSelected(0);
    setOpen(true);
    // One modal at a time: closes e.g. the diff or quick open; the host closes us the same way
    // (reason 'superseded') or on Esc pressed anywhere (reason 'escape').
    api.overlays?.open(OVERLAY_ID, (reason) => closeRef.current?.(reason));
  }), [api]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const results = useMemo(() => (open ? rankCommands(query, api.commands) : []), [open, query, api]);

  useEffect(() => {
    listRef.current?.children[selected]?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);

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

  const run = (cmd) => {
    if (!cmd) return;
    close('run');
    api.runCommand(cmd.id);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected((s) => (results.length ? (s + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected((s) => (results.length ? (s - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[selected]);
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
        aria-label="Palet perintah"
        className="w-[560px] max-w-[90vw] rounded-lg shadow-2xl overflow-hidden"
        style={{ background: sb.contextMenuBg, border: `1px solid ${sb.contextMenuBorder}`, color: sb.text }}
      >
        <input
          ref={inputRef}
          autoFocus
          role="combobox"
          aria-label="Cari perintah"
          aria-expanded="true"
          aria-controls="command-palette-list"
          aria-autocomplete="list"
          aria-activedescendant={results[selected] ? `command-palette-opt-${results[selected].id}` : undefined}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setSelected(0); }}
          onKeyDown={onKeyDown}
          placeholder="Ketik perintah…"
          className="w-full px-3 py-2 text-sm outline-none"
          style={{ background: sb.inputBg, color: sb.inputText, borderBottom: `1px solid ${sb.inputBorder}` }}
        />
        <div ref={listRef} id="command-palette-list" role="listbox" aria-label="Daftar perintah" className="max-h-[320px] overflow-y-auto">
          {results.length === 0 && (
            <div className="px-3 py-3 text-sm" style={{ color: sb.emptyText }}>Perintah tidak ditemukan</div>
          )}
          {results.map((cmd, i) => (
            <div
              key={cmd.id}
              id={`command-palette-opt-${cmd.id}`}
              role="option"
              aria-selected={i === selected}
              onMouseEnter={() => setSelected(i)}
              onMouseDown={(e) => { e.preventDefault(); run(cmd); }}
              className="flex items-center justify-between px-3 py-1.5 text-sm cursor-pointer"
              style={{ background: i === selected ? sb.cardBg : 'transparent', color: sb.text }}
            >
              <span className="truncate">{cmd.title}</span>
              {cmd.keybinding && (
                <span className="ml-4 text-xs shrink-0" style={{ color: sb.textMuted }}>{cmd.keybinding}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
