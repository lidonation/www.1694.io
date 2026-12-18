import { useSyncExternalStore } from 'react';

const changed = 'voting-center-ai-model-changed';
const unsaved = new Map<string, string | null>();
const serverSnapshot = () => null;

function subscribe(listener: () => void) {
  window.addEventListener(changed, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(changed, listener);
    window.removeEventListener('storage', listener);
  };
}

export function useAiModel(network: number, role: string, credential: string) {
  const key = `voting-center-ai-model:${network}:${role}:${credential}`;
  const model = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return unsaved.get(key) ?? null;
      }
    },
    serverSnapshot,
  );
  const setModel = (next: string | null) => {
    try {
      if (next === null) localStorage.removeItem(key);
      else localStorage.setItem(key, next);
    } catch {
      unsaved.set(key, next);
    }
    window.dispatchEvent(new Event(changed));
  };
  return [model, setModel] as const;
}
