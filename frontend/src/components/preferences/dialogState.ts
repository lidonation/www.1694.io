'use client';

import { useSyncExternalStore } from 'react';
import { getPreferencesSnapshot } from '@/lib/preferences/store';
import type { Locale } from '@/constants/locales';
import type { Preferences } from '@/lib/preferences/types';
import type { PreferencesDialogState } from './preferences.types';

const initial: PreferencesDialogState = {
  open: false,
  mobile: false,
  opener: null,
  undo: null,
  undoLocale: null,
  announcement: null,
  revision: 0,
};
let snapshot = initial;
const listeners = new Set<() => void>();
function publish(next: PreferencesDialogState) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}
export function openPreferences(opener: HTMLElement, mobile: boolean) {
  publish({ ...initial, open: true, opener, mobile });
}
export function closePreferences() {
  publish({
    ...snapshot,
    open: false,
    undo: null,
    undoLocale: null,
    announcement: null,
  });
}
export function preferencesAction(
  kind: 'saved' | 'reset',
  undo: Readonly<Preferences> | null = snapshot.undo,
  undoLocale: Locale | null = snapshot.undoLocale,
) {
  const { status } = getPreferencesSnapshot();
  publish({
    ...snapshot,
    undo,
    undoLocale,
    announcement: status === 'not saved' ? null : kind,
    revision: snapshot.revision + 1,
  });
}
export function preferencesFinalFocus() {
  if (snapshot.opener?.isConnected) return snapshot.opener;
  return document.querySelector<HTMLElement>(
    snapshot.mobile ? '[data-mobile-menu-trigger]' : '[data-wallet-trigger]',
  );
}
export function usePreferencesDialog() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => snapshot,
    () => initial,
  );
}
