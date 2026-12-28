'use client';

import { ThemeProvider } from '@mui/material/styles';
import type { ReactNode } from 'react';
import theme from '@/assets/theme';
import { useTheme } from '@/hooks/useTheme';

/**
 * Follows the saved theme from a leaf. In the provider, the first client render
 * would change MUI's context and make React hydrate the whole page at once.
 */
function ThemeSync() {
  useTheme();
  return null;
}

export function AppThemeProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider
      theme={theme}
      defaultMode="light"
      storageManager={null}
      colorSchemeNode={null}
    >
      <ThemeSync />
      {children}
    </ThemeProvider>
  );
}
