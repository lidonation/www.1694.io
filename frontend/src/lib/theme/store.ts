import { setPreference } from '@/lib/preferences/store';
import type { ThemePreference } from './types';

export function setTheme(theme: ThemePreference) {
  setPreference('theme', theme);
}
