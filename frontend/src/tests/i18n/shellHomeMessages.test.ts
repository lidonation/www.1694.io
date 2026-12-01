import { describe, expect, test } from 'vitest';
import { catalogLeaves } from './catalogGuards';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';
import knownEnglish from '../../../messages/known-english.json';
import knownDrift from '../../../messages/known-glossary-drift.json';

// The shell, home, Learn and system screens (#270), plus Preferences, which
// repeats the header's Theme and Language labels.
const phase = new Set([
  'Index',
  'shell',
  'home',
  'learn',
  'system',
  'common',
  'ui',
  'feedback',
  'notificationMenu',
  'footer',
  'comingLater',
  'cipReader',
  'homeOpening',
  'cipHistory',
  'homePanels',
  'preferences',
]);
const inPhase = (key: string) => phase.has(key.split('.')[0]);

// Same English, different meaning: "System" the menu section vs the theme choice.
const distinctMeaning = new Set(['preferences.choices.system']);

// Values that stay English by design: network names, a placeholder-only
// pattern, and words the language uses unchanged.
const acceptedEnglish: Record<string, string[]> = {
  de: [
    'cipReader.commit',
    'cipReader.status',
    'feedback.mainnet',
    'feedback.preview',
    'learn.aboutDreps.actions.7.label',
    'shell.offChain',
    'shell.onChain',
    'shell.system',
    'shell.wallet',
    'ui.labelledValue',
  ],
  ja: ['feedback.mainnet', 'feedback.preview'],
  sw: [
    'cipReader.commit',
    'feedback.mainnet',
    'feedback.preview',
    'homeOpening.epochLabel',
    'ui.labelledValue',
  ],
  zh: ['feedback.mainnet', 'feedback.preview'],
  vi: [
    'feedback.mainnet',
    'feedback.preview',
    'homeOpening.epochLabel',
    'shell.menu',
    'ui.labelledValue',
  ],
};

const source = catalogLeaves(en);
const catalogs = { de, ja, sw, vi, zh };

describe.each(Object.entries(catalogs))(
  '%s shell and home strings',
  (locale, catalog) => {
    const translated = catalogLeaves(catalog);

    test('home panels are translated, not English copies', () => {
      const copies = Object.keys(source).filter(
        (key) =>
          key.startsWith('homePanels.') &&
          key !== 'homePanels.cip' &&
          translated[key] === source[key],
      );
      expect(copies).toEqual([]);
    });

    test('one English string has one translation across these screens', () => {
      const byEnglish = new Map<string, string[]>();
      for (const key of Object.keys(source).filter(inPhase)) {
        if (distinctMeaning.has(key)) continue;
        byEnglish.set(source[key], [
          ...(byEnglish.get(source[key]) ?? []),
          key,
        ]);
      }
      const drift = [...byEnglish.entries()]
        .filter(
          ([, keys]) => new Set(keys.map((key) => translated[key])).size > 1,
        )
        .map(([english, keys]) => ({
          english,
          values: Object.fromEntries(keys.map((key) => [key, translated[key]])),
        }));
      expect(drift).toEqual([]);
    });

    test('only accepted English values and no glossary drift remain in the baselines', () => {
      const english = (knownEnglish as Record<string, string[]>)[locale].filter(
        inPhase,
      );
      const glossary = (knownDrift as Record<string, string[]>)[locale].filter(
        inPhase,
      );
      expect(
        english.filter((key) => !acceptedEnglish[locale].includes(key)),
      ).toEqual([]);
      expect(glossary).toEqual([]);
    });
  },
);

test('Swahili "Home" is Mwanzo everywhere it appears', () => {
  const translated = catalogLeaves(sw);
  const homes = Object.keys(source).filter((key) => source[key] === 'Home');
  expect(homes.length).toBeGreaterThan(0);
  expect(homes.filter((key) => translated[key] !== 'Mwanzo')).toEqual([]);
});
