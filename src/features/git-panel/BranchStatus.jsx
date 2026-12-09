import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GitBranch } from 'lucide-react';
import { changeCount } from './logic.js';

export default function BranchStatus({ api, theme }) {
  const [info, setInfo] = useState(null);
  const ctrlRef = useRef(null);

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
    refresh();
    const offs = [
      api.events.on('tabs:changed', refresh),
      api.events.on('git-panel:changed', refresh),
      api.events.on('workspace:changed', refresh)
    ];
    window.addEventListener('focus', refresh);
    return () => {
      offs.forEach((off) => off());
      window.removeEventListener('focus', refresh);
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
