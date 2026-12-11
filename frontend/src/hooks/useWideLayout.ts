'use client';
import { useSyncExternalStore } from 'react';

function mediaQuery() {
  const width = getComputedStyle(document.documentElement)
    .getPropertyValue('--breakpoint-wide')
    .trim();
  return width ? window.matchMedia(`(min-width: ${width})`) : null;
}
function subscribe(notify: () => void) {
  const media = mediaQuery();
  media?.addEventListener('change', notify);
  return () => media?.removeEventListener('change', notify);
}
const snapshot = () => mediaQuery()?.matches ?? false;
const serverSnapshot = () => false;

export function useWideLayout() {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
