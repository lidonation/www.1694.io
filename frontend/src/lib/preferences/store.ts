import { isLocale } from '@/constants/locales';
import { preferencesCopySetting } from '@/lib/settings/definitions';
import { settings } from '@/lib/settings/service';
import { THEME_MEDIA_QUERY } from '@/lib/theme/types';
import {
  defaultPreferences,
  LEGACY_AI_PANEL_KEY,
  preferenceOptions,
  PREFERENCES_KEY,
  PREFERENCES_VERSION,
  type Preferences,
  type PreferencesSnapshot,
  type PreferenceStatus,
} from './types';

const serverSnapshot: PreferencesSnapshot = Object.freeze({
  preferences: Object.freeze(defaultPreferences()),
  resolvedTheme: 'light',
  status: 'saved',
  hydrated: false,
});
let snapshot = serverSnapshot;
let initialized = false;
let restoring: Promise<void> | undefined;
let pendingReset = false;
let changes = 0;
let media: MediaQueryList | undefined;
const listeners = new Set<() => void>();
const keys = Object.keys(preferenceOptions) as (keyof Preferences)[];

export function browserDefaults() {
  const language = window.navigator.language.toLowerCase().split('-')[0];
  return defaultPreferences(isLocale(language) ? language : undefined);
}

function validValue<K extends keyof Preferences>(
  key: K,
  value: unknown,
): value is Preferences[K] {
  return (preferenceOptions[key] as readonly unknown[]).includes(value);
}

function validated(value: unknown): Partial<Preferences> {
  const result: Partial<Preferences> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return result;
  for (const key of keys) {
    const choice = (value as Record<string, unknown>)[key];
    if (Object.hasOwn(value, key) && validValue(key, choice)) {
      Object.assign(result, { [key]: choice });
    }
  }
  return result;
}

function overridesIn(entry: unknown): Partial<Preferences> {
  return entry &&
    typeof entry === 'object' &&
    'v' in entry &&
    entry.v === PREFERENCES_VERSION
    ? validated(entry)
    : {};
}

function parse(raw: string | null): Preferences {
  let overrides: Partial<Preferences> = {};
  try {
    overrides = overridesIn(JSON.parse(raw || 'null'));
  } catch {}
  if (
    !overrides.aiPanel &&
    localStorage.getItem(LEGACY_AI_PANEL_KEY) === 'true'
  )
    overrides = { ...overrides, aiPanel: 'on' };
  return { ...browserDefaults(), ...overrides };
}

function publish(preferences: Readonly<Preferences>, status: PreferenceStatus) {
  let resolvedTheme: PreferencesSnapshot['resolvedTheme'] =
    preferences.theme === 'dark' ? 'dark' : 'light';
  if (preferences.theme === 'system')
    resolvedTheme = media?.matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = resolvedTheme;
  document.documentElement.style.colorScheme = resolvedTheme;
  if (preferences.textSize === 'standard')
    delete document.documentElement.dataset.textSize;
  else document.documentElement.dataset.textSize = preferences.textSize;
  if (preferences.reduceMotion === 'on')
    document.documentElement.dataset.motion = 'reduce';
  else delete document.documentElement.dataset.motion;
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute(
      'content',
      preferences.theme === 'system' ? 'light dark' : preferences.theme,
    );
  if (
    snapshot.hydrated &&
    snapshot.status === status &&
    snapshot.resolvedTheme === resolvedTheme &&
    keys.every((key) => snapshot.preferences[key] === preferences[key])
  )
    return;
  snapshot = Object.freeze({
    preferences: Object.freeze({ ...preferences }),
    resolvedTheme,
    status,
    hydrated: true,
  });
  listeners.forEach((listener) => listener());
}

function load() {
  try {
    publish(parse(window.localStorage.getItem(PREFERENCES_KEY)), 'saved');
    pendingReset = false;
  } catch {
    publish(
      initialized ? snapshot.preferences : browserDefaults(),
      'not saved',
    );
  }
  initialized = true;
}

function initialize() {
  if (typeof window === 'undefined') return false;
  media ??= window.matchMedia(THEME_MEDIA_QUERY);
  if (!initialized) {
    load();
    syncWithDatabase();
  }
  return true;
}

// localStorage leads because the first paint has to read it synchronously. The
// settings database keeps the durable copy and gives it back if that is lost.
function syncWithDatabase() {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(PREFERENCES_KEY);
  } catch {
    return;
  }
  if (raw) {
    try {
      saveToDatabase(JSON.parse(raw));
    } catch {}
    return;
  }
  const before = changes;
  restoring = settings
    .load()
    .then(() => {
      const overrides = overridesIn(settings.get(preferencesCopySetting));
      if (
        changes === before &&
        Object.keys(overrides).length > 0 &&
        window.localStorage.getItem(PREFERENCES_KEY) === null
      )
        updatePreferences(overrides);
    })
    .catch(() => {})
    .finally(() => {
      restoring = undefined;
    });
}

function saveToDatabase(entry: Record<string, unknown> | null) {
  if (entry) settings.set(preferencesCopySetting, entry);
  else settings.reset(preferencesCopySetting);
}

function persist() {
  changes += 1;
  let status: PreferenceStatus = 'not saved';
  try {
    const entry: Record<string, unknown> = { v: PREFERENCES_VERSION };
    const defaults = browserDefaults();
    for (const key of keys) {
      if (snapshot.preferences[key] !== defaults[key])
        entry[key] = snapshot.preferences[key];
    }
    const empty = pendingReset || Object.keys(entry).length === 1;
    if (empty) window.localStorage.removeItem(PREFERENCES_KEY);
    else window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(entry));
    if (window.localStorage.getItem(LEGACY_AI_PANEL_KEY) !== null)
      window.localStorage.removeItem(LEGACY_AI_PANEL_KEY);
    saveToDatabase(empty ? null : entry);
    status = pendingReset ? 'reset' : 'saved';
    pendingReset = false;
  } catch {}
  publish(snapshot.preferences, status);
}

function onSystemChange() {
  if (snapshot.preferences.theme === 'system')
    publish(snapshot.preferences, snapshot.status);
}

function onStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== PREFERENCES_KEY) return;
  try {
    if (event.storageArea !== window.localStorage) return;
  } catch {
    return;
  }
  changes += 1;
  // Re-read: a queued event may predate a more recent local or remote write.
  load();
}

export function subscribePreferences(listener: () => void) {
  if (!initialize()) return () => {};
  if (listeners.size === 0) {
    media?.addEventListener('change', onSystemChange);
    window.addEventListener('storage', onStorage);
    // Unsaved choices belong to the tab, including across route remounts.
    if (snapshot.status !== 'not saved') load();
    else publish(snapshot.preferences, snapshot.status);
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

export function updatePreferences(next: Partial<Preferences>) {
  if (!initialize()) return;
  // Preserve writes from other tabs even before their storage event arrives.
  if (snapshot.status !== 'not saved') load();
  const updates = validated(next);
  if (Object.keys(updates).length === 0) return;
  pendingReset = false;
  publish({ ...snapshot.preferences, ...updates }, 'not saved');
  persist();
}

export function setPreference<K extends keyof Preferences>(
  key: K,
  value: Preferences[K],
) {
  updatePreferences({ [key]: value });
}

export function resetPreferences() {
  if (!initialize()) return;
  pendingReset = true;
  publish(browserDefaults(), 'not saved');
  persist();
}

export function retryPreferencesSave() {
  if (initialize()) persist();
}

// A queued storage event (or a gap between subscribers) can leave Show stale.
// Keep subscribed renders in memory; recheck storage at dispatch and remount.
export function canShowAdaHandles(dispatch = false) {
  if (!snapshot.hydrated || snapshot.preferences.adaHandles !== 'show')
    return false;
  if (!dispatch && listeners.size > 0) return true;
  try {
    return (
      parse(window.localStorage.getItem(PREFERENCES_KEY)).adaHandles === 'show'
    );
  } catch {
    return false;
  }
}

/** Pending while the settings database may still give preferences back. */
export function preferencesRestore() {
  initialize();
  return restoring;
}

/** For code outside React, which may run before any component subscribes. */
export function currentPreferences() {
  initialize();
  return snapshot.preferences;
}

export function getPreferencesSnapshot() {
  return snapshot;
}
export function getServerPreferencesSnapshot() {
  return serverSnapshot;
}
