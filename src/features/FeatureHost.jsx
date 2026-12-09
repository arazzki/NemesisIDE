import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { buildRegistry } from './registry';
import { matchesKeybinding } from '../utils/keybinding';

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

  const registryRef = useRef(registry);
  registryRef.current = registry;

  useEffect(() => {
    const onKeyDown = (e) => {
      const cmd = registryRef.current.commands.find((c) => c.keybinding && matchesKeybinding(e, c.keybinding));
      if (!cmd) return;
      e.preventDefault();
      e.stopPropagation();
      api.runCommand(cmd.id);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [api]);

  const prevTabsRef = useRef({ tabs: api.tabs, activeTabPath: api.activeTabPath });
  useEffect(() => {
    const prev = prevTabsRef.current;
    if (prev.tabs !== api.tabs || prev.activeTabPath !== api.activeTabPath) {
      prevTabsRef.current = { tabs: api.tabs, activeTabPath: api.activeTabPath };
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
