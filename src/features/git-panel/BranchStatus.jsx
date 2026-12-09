import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GitBranch } from 'lucide-react';
import { changeCount, createDebouncer, createRateGate, isFresh } from './logic.js';

const DEBOUNCE_MS = 1000; // trailing refetch after tab/workspace changes
const FOCUS_MIN_INTERVAL_MS = 5000; // window focus refetches at most this often

export default function BranchStatus({ api, theme }) {
  const [info, setInfo] = useState(null);
  const ctrlRef = useRef(null);
  const freshAtRef = useRef(0);

  const refresh = useCallback(async () => {
    ctrlRef.current?.abort();
    const controller = new AbortController();
    ctrlRef.current = controller;
    try {
      const data = await api.fetchApi('/api/git-panel/changes', { signal: controller.signal });
      if (!controller.signal.aborted) setInfo(data);
    } catch {
      /* aborted or server unavailable: keep last state */
    }
  }, [api]);

  useEffect(() => {
    // Skip the debounced fetch if GitView just shared fresh data with us.
    const debounced = createDebouncer(() => {
      if (!isFresh(freshAtRef.current, Date.now(), DEBOUNCE_MS)) refresh();
    }, DEBOUNCE_MS);
    const focusGate = createRateGate(FOCUS_MIN_INTERVAL_MS);
    focusGate.allow(); // the mount fetch below counts as the first one
    refresh();
    const onGitChanged = (payload) => {
      if (payload && payload.data) {
        // GitView already fetched: reuse its result instead of starting another git status.
        freshAtRef.current = Date.now();
        ctrlRef.current?.abort();
        debounced.cancel();
        setInfo(payload.data);
      } else {
        debounced.trigger();
      }
    };
    const onWinFocus = () => { if (focusGate.allow()) debounced.trigger(); };
    const offs = [
      api.events.on('tabs:changed', debounced.trigger),
      api.events.on('git-panel:changed', onGitChanged),
      api.events.on('workspace:changed', debounced.trigger)
    ];
    window.addEventListener('focus', onWinFocus);
    return () => {
      offs.forEach((off) => off());
      window.removeEventListener('focus', onWinFocus);
      debounced.cancel();
      ctrlRef.current?.abort();
    };
  }, [api, refresh]);

  if (!info || !info.isGit) return null;
  const count = changeCount(info.files);
  const label = `Cabang ${info.branch}, ${count} perubahan. Buka Kontrol Sumber`;

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => api.setActiveView('git')}
      className="flex items-center space-x-1.5 font-medium"
      style={{ color: theme.statusBar.text }}
    >
      <GitBranch size={12} aria-hidden="true" />
      <span>{info.branch}</span>
      {info.ahead > 0 && <span aria-hidden="true">{`↑${info.ahead}`}</span>}
      {info.behind > 0 && <span aria-hidden="true">{`↓${info.behind}`}</span>}
      {count > 0 && <span aria-hidden="true">{`● ${count}`}</span>}
    </button>
  );
}
