import React, { useEffect, useRef, useState } from 'react';
import { buildSearchUrl, DEFAULT_OPTS, searchViewStore, summarize } from './logic.js';

const TOGGLES = [
  { key: 'matchCase', label: 'Aa', title: 'Cocokkan huruf besar/kecil' },
  { key: 'wholeWord', label: 'ab', title: 'Cocokkan kata utuh' },
  { key: 'isRegex', label: '.*', title: 'Gunakan ekspresi reguler' }
];

export default function SearchView({ api, theme }) {
  const sb = theme.sidebar;
  // Query, toggles and last results live in a module-level store so they survive switching views.
  const [q, setQ] = useState(() => searchViewStore.get(api.workspace.path).q);
  const [opts, setOpts] = useState(() => searchViewStore.get(api.workspace.path).opts);
  const [state, setState] = useState(() => {
    const { result } = searchViewStore.get(api.workspace.path);
    return result ? { status: 'done', data: result.data, error: '' } : { status: 'idle', data: null, error: '' };
  });
  const inputRef = useRef(null);

  useEffect(() => {
    searchViewStore.set(api.workspace.path, { q, opts });
  }, [api, q, opts]);

  useEffect(() => api.events.on('workspace:changed', () => {
    searchViewStore.reset();
    setQ('');
    setOpts(DEFAULT_OPTS);
    setState({ status: 'idle', data: null, error: '' });
  }), [api]);

  useEffect(() => {
    inputRef.current?.focus();
    return api.events.on('search:focus', () => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [api]);

  useEffect(() => {
    if (!q.trim()) {
      searchViewStore.set(api.workspace.path, { result: null });
      setState({ status: 'idle', data: null, error: '' });
      return undefined;
    }
    const url = buildSearchUrl({ q, ...opts });
    // Remounting with the same query shows the stored results instead of searching again.
    const stored = searchViewStore.get(api.workspace.path).result;
    if (stored?.url === url) {
      setState({ status: 'done', data: stored.data, error: '' });
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setState((s) => ({ ...s, status: 'loading', error: '' }));
      try {
        const data = await api.fetchApi(url, { signal: controller.signal });
        if (controller.signal.aborted) return;
        searchViewStore.set(api.workspace.path, { result: { url, data } });
        setState({ status: 'done', data, error: '' });
      } catch (err) {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setState({ status: 'error', data: null, error: err.message || 'Pencarian gagal' });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, opts, api]);

  const toggle = (key) => setOpts((o) => ({ ...o, [key]: !o[key] }));
  const { status, data, error } = state;

  return (
    <div
      className="w-64 h-full border-r flex flex-col select-none"
      style={{ backgroundColor: sb.bg, borderColor: sb.border, color: sb.text }}
    >
      <div className="p-2 space-y-2 border-b" style={{ borderColor: sb.border }}>
        <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: sb.headerText }}>Cari</div>
        <div className="flex items-center rounded border" style={{ background: sb.inputBg, borderColor: sb.inputBorder }}>
          <input
            ref={inputRef}
            type="text"
            aria-label="Cari di semua file"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari"
            className="flex-1 min-w-0 px-2 py-1 text-sm bg-transparent outline-none"
            style={{ color: sb.inputText }}
          />
          {TOGGLES.map((t) => (
            <button
              key={t.key}
              type="button"
              title={t.title}
              aria-label={t.title}
              aria-pressed={opts[t.key]}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggle(t.key)}
              className="px-1 mx-0.5 text-xs font-mono rounded"
              style={{
                background: opts[t.key] ? sb.cardBg : 'transparent',
                border: `1px solid ${opts[t.key] ? sb.cardBorder : 'transparent'}`,
                color: opts[t.key] ? sb.inputText : sb.textMuted
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div role="status" aria-live="polite" className="text-xs min-h-[1rem]" style={{ color: sb.textMuted }}>
          {status === 'loading' && 'Mencari…'}
          {status === 'done' && summarize(data)}
        </div>
        {status === 'error' && (
          <div role="alert" className="text-xs break-words" style={{ color: sb.text }}>{error}</div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto text-sm">
        {status === 'done' && data.results.map((file) => (
          <div key={file.path} role="group" aria-label={file.path}>
            <div className="px-2 py-1 text-xs font-semibold truncate" style={{ color: sb.headerText }} title={file.path}>
              {file.name}
              <span className="ml-1 font-normal" style={{ color: sb.textMuted }}>{file.matches.length}</span>
            </div>
            {file.matches.map((m, i) => (
              <button
                key={`${m.line}-${i}`}
                type="button"
                onClick={() => api.openFile(file.path, { line: m.line })}
                className={`w-full flex items-baseline gap-2 px-3 py-0.5 text-left text-xs ${sb.itemHover}`}
                style={{ color: sb.text }}
                title={`${file.path}:${m.line}`}
              >
                <span className="shrink-0" style={{ color: sb.textMuted }}>{m.line}</span>
                <span className="truncate">{m.text.trim()}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
