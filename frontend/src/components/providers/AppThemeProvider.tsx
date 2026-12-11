'use client';

import { ThemeProvider } from '@mui/material/styles';
import type { ReactNode } from 'react';
import theme from '@/assets/theme';
import { useTheme } from '@/hooks/useTheme';

export function AppThemeProvider({ children }: { children: ReactNode }) {
  useTheme();
  return (
    <ThemeProvider
      theme={theme}
      defaultMode="light"
      storageManager={null}
      colorSchemeNode={null}
    >
      {children}
    </ThemeProvider>
  );
}
