import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createTranslator } from 'next-intl';
import {
  parse,
  TYPE,
  type MessageFormatElement,
} from '@formatjs/icu-messageformat-parser';
import { describe, expect, test } from 'vitest';
import { locales } from '@/constants/locales';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';
import knownEnglish from '../../../messages/known-english.json';
import { catalogLeaves, englishCopies, parseGlossary } from './catalogGuards';

// Namespaces rendered by the Phase 8 screens: Timeline, Votes, Impact, the reference card, rationale dialogs and Preferences.
const phase8 = [
  'timeline',
  'votesTab',
  'votesRecovery',
  'impact',
  'voter',
  'governanceReference',
  'ownerRationale',
  'preferences',
] as const;
const catalogs = { en, de, ja, sw, vi, zh };
const translatedLocales = locales.variants.filter((locale) => locale !== 'en');

function phase8Leaves(catalog: object) {
  return Object.fromEntries(
    phase8.flatMap((namespace) =>
      Object.entries(
        catalogLeaves(
          (catalog as Record<string, object>)[namespace],
          namespace,
        ),
      ),
    ),
  );
}

const source = phase8Leaves(en);

function sampleValues(message: string, count: number) {
  const values: Record<string, unknown> = {};
  function visit(elements: MessageFormatElement[]) {
    for (const element of elements) {
      if (element.type === TYPE.tag) {
        values[element.value] = (chunks: unknown) => chunks;
        visit(element.children);
      } else if (element.type === TYPE.plural || element.type === TYPE.number) {
        values[element.value] = count;
      } else if (element.type === TYPE.date || element.type === TYPE.time) {
        values[element.value] = new Date(Date.UTC(2026, 0, 2));
      } else if (
        element.type === TYPE.argument ||
        element.type === TYPE.select
      ) {
        values[element.value] ??= 'other';
      }
      if (element.type === TYPE.plural || element.type === TYPE.select)
        for (const option of Object.values(element.options))
          visit(option.value);
    }
  }
  visit(parse(message));
  return values;
}

function translator(locale: keyof typeof catalogs, errors: unknown[] = []) {
  return createTranslator({
    locale,
    messages: catalogs[locale],
    onError: (error) => errors.push(error),
  });
}

describe('Phase 8 message catalogs', () => {
  test.each(translatedLocales)(
    '%s has a draft for every Phase 8 string and no English-copy exceptions',
    (locale) => {
      const translated = phase8Leaves(catalogs[locale]);
      expect(Object.keys(translated).sort()).toEqual(
        Object.keys(source).sort(),
      );
      expect(englishCopies(source, translated)).toEqual([]);
      expect(
        knownEnglish[locale].filter((key) =>
          (phase8 as readonly string[]).includes(key.split('.')[0]),
        ),
      ).toEqual([]);
    },
  );

  // The glossary guard only matches whole messages, so a sentence can still name the tab with another word.
  test.each(translatedLocales)(
    '%s names the Timeline with its glossary term inside Phase 8 sentences',
    (locale) => {
      const target = parseGlossary(
        readFileSync(
          resolve(__dirname, `../../../messages/glossary/${locale}.csv`),
          'utf8',
        ),
      ).find((entry) => entry.source === 'Timeline')?.target;
      expect(target).toBeTruthy();
      // Head noun only, so a demonstrative may sit inside the term (sw "mfuatano huu wa matukio").
      const head = target!.split(' ')[0].toLocaleLowerCase(locale);
      const translated = phase8Leaves(catalogs[locale]);
      expect(
        Object.keys(source).filter(
          (key) =>
            /\btimeline\b/i.test(source[key]) &&
            !translated[key].toLocaleLowerCase(locale).includes(head),
        ),
      ).toEqual([]);
    },
  );

  test.each(
    locales.variants.flatMap((l) => [0, 1, 2, 46].map((n) => [l, n] as const)),
  )(
    '%s renders every Phase 8 message at %i without errors',
    (locale, count) => {
      const errors: unknown[] = [];
      const t = translator(locale, errors);
      for (const [key, message] of Object.entries(source)) {
        const rendered = t.rich(
          key as Parameters<typeof t.rich>[0],
          sampleValues(message, count) as Parameters<typeof t.rich>[1],
        );
        expect(rendered, `${locale}:${key}`).toBeTruthy();
      }
      expect(errors).toEqual([]);
    },
  );

  test.each([
    ['en', 1, '1 event'],
    ['en', 46, '46 events'],
    ['de', 1, '1 Ereignis'],
    ['de', 46, '46 Ereignisse'],
    ['sw', 1, 'Tukio 1'],
    ['sw', 2, 'Matukio 2'],
    ['ja', 0, '0件のイベント'],
    ['vi', 46, '46 sự kiện'],
    ['zh', 1, '1 个事件'],
  ] as const)(
    '%s counts timeline events at %i as "%s"',
    (locale, count, text) => {
      expect(translator(locale)('timeline.eventCount', { count })).toBe(text);
    },
  );

  test.each([
    ['de', '1.234 Stimmen zu 46 abgeschlossenen Governance-Aktionen'],
    ['ja', '1,234'],
  ] as const)(
    '%s formats the votes sentence numbers for its locale',
    (locale, text) => {
      expect(
        translator(locale)('votesTab.sentence', { votes: 1234, actions: 46 }),
      ).toContain(text);
    },
  );
});
