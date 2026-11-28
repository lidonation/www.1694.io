export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = Exclude<ThemePreference, 'system'>;

export interface ThemeSnapshot {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  isSaved: boolean;
}

export { PREFERENCES_KEY } from '@/lib/preferences/types';
export const THEME_MEDIA_QUERY = '(prefers-color-scheme: dark)';
