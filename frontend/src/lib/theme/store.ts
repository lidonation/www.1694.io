import {
  PREFERENCES_KEY,
  THEME_MEDIA_QUERY,
  type ThemePreference,
  type ThemeSnapshot,
} from './types';

const defaults: ThemeSnapshot = {
  theme: 'system',
  resolvedTheme: 'light',
  isSaved: true,
};
let snapshot = defaults;
let media: MediaQueryList | undefined;
const listeners = new Set<() => void>();

function parsePreferences(raw: string | null): Record<string, unknown> {
  try {
    const value = JSON.parse(raw || 'null');
    return value?.v === 1 && !Array.isArray(value) ? value : { v: 1 };
  } catch {
    return { v: 1 };
  }
}

function preferenceFrom(raw: string | null): ThemePreference {
  const { theme } = parsePreferences(raw);
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

function publish(theme: ThemePreference, isSaved: boolean) {
  let resolvedTheme: ThemeSnapshot['resolvedTheme'] = 'light';
  if (theme !== 'system') resolvedTheme = theme;
  if (theme === 'system') resolvedTheme = media?.matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = resolvedTheme;
  document.documentElement.style.colorScheme = resolvedTheme;
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute('content', theme === 'system' ? 'light dark' : theme);
  if (
    snapshot.theme === theme &&
    snapshot.resolvedTheme === resolvedTheme &&
    snapshot.isSaved === isSaved
  )
    return;
  snapshot = { theme, resolvedTheme, isSaved };
  listeners.forEach((listener) => listener());
}

function load() {
  try {
    publish(preferenceFrom(window.localStorage.getItem(PREFERENCES_KEY)), true);
  } catch {
    publish(snapshot.theme, false);
  }
}

function onSystemChange() {
  if (snapshot.theme === 'system') publish('system', snapshot.isSaved);
}

function onStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== PREFERENCES_KEY) return;
  try {
    if (event.storageArea !== window.localStorage) return;
  } catch {
    return;
  }
  // Events can be queued before a newer write in this tab or another tab.
  load();
}

export function subscribeTheme(listener: () => void) {
  if (listeners.size === 0) {
    media = window.matchMedia(THEME_MEDIA_QUERY);
    media.addEventListener('change', onSystemChange);
    window.addEventListener('storage', onStorage);
    // An unsaved override belongs to this tab, including across route remounts.
    if (snapshot.isSaved) load();
    else publish(snapshot.theme, false);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      media?.removeEventListener('change', onSystemChange);
      window.removeEventListener('storage', onStorage);
    }
  };
}

export function setTheme(theme: ThemePreference) {
  if (!['light', 'dark', 'system'].includes(theme)) return;
  let isSaved = false;
  try {
    const preferences = parsePreferences(
      window.localStorage.getItem(PREFERENCES_KEY),
    );
    delete preferences.theme;
    if (theme !== 'system') preferences.theme = theme;
    if (Object.keys(preferences).length === 1) {
      window.localStorage.removeItem(PREFERENCES_KEY);
    } else {
      window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
    }
    isSaved = true;
  } catch {}
  publish(theme, isSaved);
}

export function retryThemeSave() {
  setTheme(snapshot.theme);
}
export function getThemeSnapshot() {
  return snapshot;
}
export function getServerThemeSnapshot() {
  return defaults;
}
