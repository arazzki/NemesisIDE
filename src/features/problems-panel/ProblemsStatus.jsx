import React, { useEffect, useState } from 'react';
import { XCircle, AlertTriangle } from 'lucide-react';
import { countBySeverity } from './logic.js';

const ZERO = { errors: 0, warnings: 0, infos: 0 };

export default function ProblemsStatus({ api, theme }) {
  const [counts, setCounts] = useState(ZERO);

  useEffect(() => {
    let unsubscribe = null;
    const attach = () => {
      unsubscribe?.dispose?.();
      unsubscribe = null;
      const monaco = api.getMonaco();
      if (!monaco) return;
      const update = () => {
        const next = countBySeverity(monaco.editor.getModelMarkers({}));
        setCounts((prev) => (prev.errors === next.errors && prev.warnings === next.warnings && prev.infos === next.infos ? prev : next));
      };
      update();
      unsubscribe = monaco.editor.onDidChangeMarkers(update);
    };
    attach();
    // editor:ready fires on every editor mount; re-subscribe each time.
    const off = api.events.on('editor:ready', attach);
    return () => {
      off();
      unsubscribe?.dispose?.();
    };
  }, [api]);

  if (counts.errors === 0 && counts.warnings === 0) return null;
  const label = `${counts.errors} kesalahan, ${counts.warnings} peringatan. Tampilkan Masalah`;

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => api.runCommand('problems.open')}
      className="flex items-center space-x-2 font-medium"
      style={{ color: theme.statusBar.text }}
    >
      <span className="flex items-center space-x-1" aria-hidden="true">
        <XCircle size={12} />
        <span>{counts.errors}</span>
      </span>
      <span className="flex items-center space-x-1" aria-hidden="true">
        <AlertTriangle size={12} />
        <span>{counts.warnings}</span>
      </span>
    </button>
  );
}
