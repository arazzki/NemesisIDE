import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Minus, Plus, RefreshCw } from 'lucide-react';
import { baseName, canCommit, dirName, postJson, splitChanges, statusLabel } from './logic.js';

const POLL_MS = 5000;

function FileRow({ file, sb, actionLabel, actionIcon: Icon, onAction, onOpen, busy }) {
  const dir = dirName(file.path);
  const label = `${statusLabel(file.status)}: ${file.path}`;
  return (
    <li role="listitem" className={`group flex items-center ${sb.itemHover}`}>
      <button
        type="button"
        onClick={() => onOpen(file)}
        title={label}
        aria-label={label}
        className="flex-1 min-w-0 flex items-baseline gap-2 px-3 py-0.5 text-left text-sm"
        style={{ color: sb.text }}
      >
        <span className="truncate">{baseName(file.path)}</span>
        {dir && <span className="text-xs truncate" style={{ color: sb.textMuted }}>{dir}</span>}
        <span aria-hidden="true" className="ml-auto text-xs font-mono shrink-0" style={{ color: sb.textMuted }}>{file.status}</span>
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => onAction(file)}
        title={`${actionLabel}: ${file.path}`}
        aria-label={`${actionLabel}: ${file.path}`}
        className="px-1.5 py-1 shrink-0 disabled:opacity-50"
        style={{ color: sb.text }}
      >
        <Icon size={14} aria-hidden="true" />
      </button>
    </li>
  );
}

export default function GitView({ api, theme }) {
  const sb = theme.sidebar;
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const textareaRef = useRef(null);
  const ctrlRef = useRef(null);
  const mountedRef = useRef(true);

  const refresh = useCallback(async () => {
    ctrlRef.current?.abort();
    const controller = new AbortController();
    ctrlRef.current = controller;
    try {
      const data = await api.fetchApi('/api/git-panel/changes', { signal: controller.signal });
      if (controller.signal.aborted) return;
      setInfo(data);
      setError('');
      api.events.emit('git-panel:changed');
    } catch (err) {
      if (controller.signal.aborted || err?.name === 'AbortError') return;
      setError(err.message || 'Gagal memuat status git');
    }
  }, [api]);

  useEffect(() => {
    mountedRef.current = true;
    refresh();
    const offTabs = api.events.on('tabs:changed', refresh);
    const offFocus = api.events.on('git-panel:focus', () => textareaRef.current?.focus());
    const onWinFocus = () => refresh();
    window.addEventListener('focus', onWinFocus);
    // The sidebar view is only mounted while visible, so polling here is "only while visible".
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
    return () => {
      mountedRef.current = false;
      offTabs();
      offFocus();
      window.removeEventListener('focus', onWinFocus);
      clearInterval(timer);
      ctrlRef.current?.abort();
    };
  }, [api, refresh]);

  const act = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      if (mountedRef.current) setError(err.message || 'Aksi git gagal');
    } finally {
      if (mountedRef.current) setBusy(false);
      refresh();
    }
  };

  const mutate = (kind, paths) => act(() => api.fetchApi(`/api/git-panel/${kind}`, postJson({ paths })));

  const { staged, changes } = splitChanges(info?.files);
  const commitEnabled = !busy && canCommit(message, staged.length);

  const commit = () => {
    if (!commitEnabled) return;
    act(async () => {
      await api.fetchApi('/api/git-panel/commit', postJson({ message }));
      if (mountedRef.current) setMessage('');
    });
  };

  const openDiff = (file) => api.events.emit('git-panel:diff', { path: file.path });

  const section = (id, title, files, rowProps) => (
    <section aria-labelledby={id} className="mb-2">
      <div className="flex items-center justify-between px-2 py-1">
        <h3 id={id} className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: sb.headerText }}>
          {title}
          <span className="ml-1 font-normal" style={{ color: sb.textMuted }}>{files.length}</span>
        </h3>
        {rowProps.bulk && files.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => rowProps.bulk(files.map((f) => f.path))}
            title={rowProps.bulkLabel}
            aria-label={rowProps.bulkLabel}
            className="p-0.5 disabled:opacity-50"
            style={{ color: sb.text }}
          >
            <rowProps.icon size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      <ul aria-labelledby={id}>
        {files.map((f) => (
          <FileRow
            key={`${id}-${f.path}`}
            file={f}
            sb={sb}
            busy={busy}
            actionLabel={rowProps.actionLabel}
            actionIcon={rowProps.icon}
            onAction={(file) => rowProps.bulk([file.path])}
            onOpen={openDiff}
          />
        ))}
      </ul>
    </section>
  );

  return (
    <div
      className="w-64 h-full border-r flex flex-col select-none"
      style={{ backgroundColor: sb.bg, borderColor: sb.border, color: sb.text }}
    >
      <div className="flex items-center justify-between p-2 border-b" style={{ borderColor: sb.border }}>
        <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: sb.headerText }}>Kontrol Sumber</div>
        <button
          type="button"
          onClick={refresh}
          title="Segarkan"
          aria-label="Segarkan status git"
          style={{ color: sb.text }}
        >
          <RefreshCw size={14} aria-hidden="true" />
        </button>
      </div>

      <div role="status" aria-live="polite" className="sr-only">
        {info?.isGit ? `${staged.length} disiapkan, ${changes.length} perubahan` : ''}
      </div>
      {error && <div role="alert" className="px-2 py-1 text-xs break-words">{error}</div>}

      {info && !info.isGit && (
        <div className="p-3 text-sm" style={{ color: sb.emptyText }}>Folder ini bukan repository git</div>
      )}

      {info?.isGit && (
        <>
          <div className="p-2 space-y-2 border-b" style={{ borderColor: sb.border }}>
            <textarea
              ref={textareaRef}
              aria-label="Pesan commit"
              value={message}
              rows={3}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  commit();
                }
              }}
              placeholder="Pesan commit (Ctrl+Enter untuk commit)"
              className="w-full px-2 py-1 text-sm rounded border outline-none resize-none"
              style={{ background: sb.inputBg, borderColor: sb.inputBorder, color: sb.inputText }}
            />
            <button
              type="button"
              disabled={!commitEnabled}
              onClick={commit}
              className="w-full px-2 py-1 text-sm rounded border disabled:opacity-50"
              style={{ background: sb.cardBg, borderColor: sb.cardBorder, color: sb.inputText }}
            >
              Commit
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {section('git-panel-staged', 'Disiapkan', staged, {
              icon: Minus, actionLabel: 'Batalkan stage', bulkLabel: 'Batalkan stage semua', bulk: (p) => mutate('unstage', p)
            })}
            {section('git-panel-changes', 'Perubahan', changes, {
              icon: Plus, actionLabel: 'Stage', bulkLabel: 'Stage semua', bulk: (p) => mutate('stage', p)
            })}
            {staged.length === 0 && changes.length === 0 && (
              <div className="px-3 py-2 text-sm" style={{ color: sb.emptyText }}>Tidak ada perubahan</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
