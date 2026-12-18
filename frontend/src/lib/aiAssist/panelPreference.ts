import { useSyncExternalStore } from 'react';

const KEY = 'voting-center-ai-panel-open';
const listeners = new Set<() => void>();
// Used only where storage is blocked, so the toggle still works for this page.
let unsaved = false;

function read() {
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return unsaved;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function setAiPanelOpen(open: boolean) {
  try {
    localStorage.setItem(KEY, String(open));
  } catch {
    unsaved = open;
  }
  listeners.forEach((listener) => listener());
}

/** Whether the voter last left the AI drafting panel open; closed until they open it. */
export const useAiPanelOpen = () =>
  useSyncExternalStore(subscribe, read, () => false);
