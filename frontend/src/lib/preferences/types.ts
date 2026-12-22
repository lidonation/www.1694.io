import { locales, type Locale } from '@/constants/locales';

export const PREFERENCES_KEY = '1694.preferences';
export const PREFERENCES_VERSION = 1;
/** Where the AI drafting panel kept its own state before it was a preference. */
export const LEGACY_AI_PANEL_KEY = 'voting-center-ai-panel-open';
export const preferenceOptions = {
  explorer: ['cardanoscan', 'cexplorer', 'adastat'],
  governanceActionView: ['1694', 'govtool', 'adastat'],
  theme: ['system', 'light', 'dark'],
  language: locales.variants,
  adaAmounts: ['full', 'short'],
  dates: ['date', 'relative'],
  timeOfDay: ['utc', 'local'],
  adaHandles: ['show', 'hide'],
  textSize: ['standard', 'large', 'largest'],
  reduceMotion: ['off', 'on'],
  aiPanel: ['off', 'on'],
  recentVisits: ['on', 'off'],
} as const;

export type Preferences = {
  [K in keyof typeof preferenceOptions]: (typeof preferenceOptions)[K][number];
};
export type PreferenceStatus = 'saved' | 'not saved' | 'reset';
export interface PreferencesSnapshot {
  readonly preferences: Readonly<Preferences>;
  readonly resolvedTheme: Exclude<Preferences['theme'], 'system'>;
  readonly status: PreferenceStatus;
  readonly hydrated: boolean;
}

export function defaultPreferences(
  language: Locale = locales.defaultLocale,
): Preferences {
  return {
    explorer: preferenceOptions.explorer[0],
    governanceActionView: preferenceOptions.governanceActionView[0],
    theme: preferenceOptions.theme[0],
    language,
    adaAmounts: preferenceOptions.adaAmounts[0],
    dates: preferenceOptions.dates[0],
    timeOfDay: preferenceOptions.timeOfDay[0],
    adaHandles: preferenceOptions.adaHandles[0],
    textSize: preferenceOptions.textSize[0],
    reduceMotion: preferenceOptions.reduceMotion[0],
    aiPanel: preferenceOptions.aiPanel[0],
    recentVisits: preferenceOptions.recentVisits[0],
  };
}
