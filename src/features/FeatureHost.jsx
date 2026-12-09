import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { buildRegistry } from './registry';
import { matchesKeybinding } from '../utils/keybinding';
import { createOverlayStack, shouldDispatchCommand, tabsSignature } from './hostLogic';

const EMPTY_REGISTRY = buildRegistry([]);
const FeatureContext = createContext({ registry: EMPTY_REGISTRY, api: null, theme: null });

export function useFeatures() {
  return useContext(FeatureContext);
}

export default function FeatureHost({ modules, api, theme, children }) {
  const registry = useMemo(() => buildRegistry(modules), [modules]);

  // Let the api (built in App) reach the registry and the onReady runner.
  api.__host = {
    registry,
    async runReady() {
      let handled = false;
      for (const hook of registry.onReadyHooks) {
        try {
          if ((await hook(api)) === true) handled = true;
        } catch (err) {
          console.error('[features] onReady failed:', err);
        }
      }
      return handled;
    }
  };

  // One-modal-at-a-time contract for overlays (see FeatureApi.overlays in the plan):
  // an overlay calls api.overlays.open(id, close) when it opens (every other open overlay is
  // closed first and 'overlay:open' {id} is emitted) and api.overlays.close(id) when it closes.
  // The stack lives on the (stable) api object so StrictMode double renders share one instance.
  if (!api.overlays) {
    const stack = createOverlayStack((id) => api.events.emit('overlay:open', { id }));
    api.overlays = {
      open: (id, close) => stack.open(id, close),
      close: (id) => stack.close(id),
      closeTop: () => stack.closeTop(),
      isOpen: () => stack.size() > 0
    };
  }

  const registryRef = useRef(registry);
  registryRef.current = registry;

  useEffect(() => {
    const modalOpen = () => api.overlays.isOpen() || !!document.querySelector('[aria-modal="true"]');
    const onKeyDown = (e) => {
      const cmd = registryRef.current.commands.find((c) => c.keybinding && matchesKeybinding(e, c.keybinding));
      if (!cmd) return;
      e.preventDefault();
      e.stopPropagation();
      // Commands that do not replace the current modal must not act on what is underneath it.
      if (!shouldDispatchCommand(cmd, modalOpen())) return;
      Promise.resolve(api.runCommand(cmd.id)).catch((err) => console.warn(`[features] command ${cmd.id} failed:`, err));
    };
    // Bubble phase: an overlay's own Esc handler (which calls preventDefault) wins; otherwise the
    // topmost overlay is closed regardless of where focus is.
    const onEscape = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
      if (api.overlays.closeTop()) e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keydown', onEscape);
    };
  }, [api]);

  // Emit 'tabs:changed' only when tab paths, dirty flags or the active tab change - not on every
  // keystroke (tabs carry their content, so the array identity changes while typing).
  const prevTabsSigRef = useRef(tabsSignature(api.tabs, api.activeTabPath));
  useEffect(() => {
    const sig = tabsSignature(api.tabs, api.activeTabPath);
    if (sig !== prevTabsSigRef.current) {
      prevTabsSigRef.current = sig;
      api.events.emit('tabs:changed');
    }
  });

  const value = useMemo(() => ({ registry, api, theme }), [registry, api, theme]);

  return (
    <FeatureContext.Provider value={value}>
      {children}
      {registry.overlays.map((Overlay, i) => (
        <Overlay key={i} api={api} theme={theme} />
      ))}
    </FeatureContext.Provider>
  );
}
