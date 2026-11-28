'use client';

import { usePreferences } from '@/hooks/usePreferences';
import { setTheme } from '@/lib/theme/store';

export function useTheme() {
  const { preferences, resolvedTheme, status, retry } = usePreferences();
  return {
    theme: preferences.theme,
    resolvedTheme,
    isSaved: status !== 'not saved',
    setTheme,
    retry,
  };
}
