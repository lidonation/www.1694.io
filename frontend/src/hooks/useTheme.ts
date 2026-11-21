'use client';

import { useSyncExternalStore } from 'react';
import {
  getServerThemeSnapshot,
  getThemeSnapshot,
  retryThemeSave,
  setTheme,
  subscribeTheme,
} from '@/lib/theme/store';

export function useTheme() {
  const snapshot = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot,
  );
  return { ...snapshot, setTheme, retry: retryThemeSave };
}
