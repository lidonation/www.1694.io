'use client';

import { useSyncExternalStore } from 'react';
import {
  getPreferencesSnapshot,
  getServerPreferencesSnapshot,
  resetPreferences,
  retryPreferencesSave,
  setPreference,
  subscribePreferences,
  updatePreferences,
} from '@/lib/preferences/store';

export function usePreferences() {
  const snapshot = useSyncExternalStore(
    subscribePreferences,
    getPreferencesSnapshot,
    getServerPreferencesSnapshot,
  );
  return {
    ...snapshot,
    setPreference,
    updatePreferences,
    reset: resetPreferences,
    retry: retryPreferencesSave,
  };
}
