import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { catalogLeaves, englishCopies, parseGlossary } from './catalogGuards';
import { adaValue, longDateValue } from '@/lib/valueFormatters';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';

// The MBOs & Groups page namespaces, plus the shared group explanations and
// cycle figures that the group page renders (#536).
const namespaces = [
  'mboRoutes',
  'mboDirectory',
  'mboDetail',
  'mboProcess',
  'proposalGroups',
  'cycleFigures',
] as const;
const catalogs = { de, ja, sw, vi, zh };
type Translated = keyof typeof catalogs;
const scoped = (catalog: object) =>
  Object.fromEntries(
    Object.entries(catalogLeaves(catalog)).filter(([key]) =>
      namespaces.some((namespace) => key.startsWith(`${namespace}.`)),
    ),
  );
const source = scoped(en);
const messages = Object.fromEntries(
  Object.entries(catalogs).map(([locale, catalog]) => [
    locale,
    scoped(catalog),
  ]),
) as Record<Translated, Record<string, string>>;
const catalogDirectory = resolve(__dirname, '../../../messages');

// Spec 15 §6: "group", "project", "programme" and "administrator" are four
// different words in every language. Patterns match inflected forms.
const terms = {
  group: {
    english: /\bgroups?\b/i,
    de: [/grupp/i, 'Gruppe'],
    ja: [/グループ/, 'グループ'],
    sw: [/kundi/i, 'Kikundi'],
    vi: [/nhóm/i, 'Nhóm'],
    zh: [/团体/, '团体'],
  },
  project: {
    english: /\bprojects?\b/i,
    de: [/projekt/i, 'Projekt'],
    ja: [/プロジェクト/, 'プロジェクト'],
    sw: [/mi?radi/i, 'Mradi'],
    vi: [/dự án/i, 'Dự án'],
    zh: [/项目/, '项目'],
  },
  programme: {
    english: /\bprogrammes?\b/i,
    de: [/programm/i, 'Programm'],
    ja: [/プログラム/, 'プログラム'],
    sw: [/programu/i, 'Programu'],
    vi: [/chương trình/i, 'Chương trình'],
    zh: [/计划/, '计划'],
  },
  administrator: {
    english: /\badminist/i,
    de: [/verwalt/i, 'Verwalter'],
    ja: [/管理/, '管理者'],
    sw: [/simami/i, 'Msimamizi'],
    vi: [/quản lý/i, 'Bên quản lý'],
    zh: [/管理/, '管理方'],
  },
} satisfies Record<
  string,
  { english: RegExp } & Record<Translated, [RegExp, string]>
>;
const glossarySources = {
  group: 'Group',
  project: 'Project',
  programme: 'Programme',
  administrator: 'Administrator',
} as const;
// AlphaGrowth's "Operating Group" is a named body, not the directory's group.
const withoutNamedBodies = (message: string) =>
  message.replaceAll('Operating Group', '');

// Proper names and step names stay as published (ticket #536, spec 15 §6).
const untranslated = [
  'Intersect',
  'Amaru',
  'PRAGMA',
  'Cardano PRIME',
  'Clarity',
  'Rust',
  'Blink Labs',
  'Cardano Foundation',
  'dcSpark',
  'Sundae Labs',
  'TxPipe',
  'Phase 3',
  'DRep',
  'DAO',
  'MBO',
  '1694.io',
];
const stepNames = {
  'cycleFigures.round1': 'Round 1',
  'cycleFigures.round2': 'Round 2',
};

describe.each(Object.keys(catalogs) as Translated[])(
  '%s MBOs & Groups',
  (locale) => {
    const translated = messages[locale];

    test('every key is a real draft translation with no English debt', () => {
      expect(Object.keys(translated).sort()).toEqual(
        Object.keys(source).sort(),
      );
      expect(englishCopies(source, translated)).toEqual([]);
      const baseline: string[] = JSON.parse(
        readFileSync(resolve(catalogDirectory, 'known-english.json'), 'utf8'),
      )[locale];
      expect(
        baseline.filter((key) =>
          namespaces.some((namespace) => key.startsWith(`${namespace}.`)),
        ),
      ).toEqual([]);
    });

    test('group, project, programme and administrator keep four distinct words', () => {
      const words = Object.values(terms).map((term) => term[locale][1]);
      expect(new Set(words).size).toBe(4);
      const glossary = parseGlossary(
        readFileSync(
          resolve(catalogDirectory, `glossary/${locale}.csv`),
          'utf8',
        ),
      );
      const misses: string[] = [];
      for (const [name, term] of Object.entries(terms)) {
        expect(
          glossary.find(
            (entry) =>
              entry.source ===
              glossarySources[name as keyof typeof glossarySources],
          )?.target,
          `${locale} glossary ${name}`,
        ).toBe(term[locale][1]);
        for (const [key, message] of Object.entries(source))
          if (
            term.english.test(withoutNamedBodies(message)) &&
            !term[locale][0].test(translated[key])
          )
            misses.push(`${name} ${key}: ${translated[key]}`);
      }
      expect(misses).toEqual([]);
    });

    test('names and step names stay untranslated', () => {
      const changed: string[] = [];
      for (const [key, message] of Object.entries(source))
        for (const name of untranslated)
          if (message.includes(name) && !translated[key].includes(name))
            changed.push(`${key}: ${name}`);
      expect(changed).toEqual([]);
      for (const [key, name] of Object.entries(stepNames))
        expect(translated[key], key).toBe(name);
      const onchain = catalogs[locale].proposalOnchain;
      expect([onchain.round1, onchain.round2]).toEqual(['Round 1', 'Round 2']);
    });

    test('the same role, option and summary words repeat exactly', () => {
      const t = catalogs[locale];
      expect(t.mboDirectory.noFilters).toBe(
        `${t.mboRoutes.allKinds} · ${t.mboRoutes.allRoles}`,
      );
      for (const role of ['recipient', 'administrator'] as const) {
        expect(t.mboDirectory[role]).toBe(t.mboRoutes.roles[role]);
        expect(t.mboDetail.dimensions[role]).toBe(t.mboRoutes.roles[role]);
      }
      expect(t.mboDirectory.administrator).toBe(terms.administrator[locale][1]);
      expect(t.mboDirectory.notApplicable).toBe(t.mboDetail.notApplicable);
      expect(t.mboDirectory.fundingRole).toContain(t.mboRoutes.role);
    });
  },
);

test('German MBOs & Groups copy addresses readers formally throughout', () => {
  const informal =
    /\b(du|dich|dir|dein\w*)\b|(^|[.!?]\s+)(Entdecke|Öffne|Wähle|Prüfe|Versuche|Lade|Setze|Suche)\s/;
  expect(
    Object.entries(messages.de)
      .filter(([, message]) => informal.test(message))
      .map(([key]) => key),
  ).toEqual([]);
});

// The distinct ada amounts in the design's 74 German and Vietnamese numeric
// checks (spec 15 evidence, numeric-localization.json) keep their values.
const designAmounts = [
  '240000',
  '960000',
  '990000',
  '1500000',
  '11660000',
  '118800000',
  '12000000',
  '120000000',
  '14300000',
  '100000',
  '200000',
  '215560000',
  '23063600',
  '270530000',
  '28020000',
  '40000',
  '500000',
  '5541335',
  '5541336',
  '5682679',
  '579478',
  '60000',
  '775985',
  '920400',
];
describe.each([
  ['de', '.', ','],
  ['vi', '.', ','],
])('%s amounts and dates follow the locale', (locale, group, decimal) => {
  test.each(designAmounts)('₳ %s keeps its value', (amount) => {
    const exact = adaValue(amount, locale, 'full', 'signing');
    expect(exact.startsWith('₳\u00a0')).toBe(true);
    const digits = exact.slice(2);
    expect(digits.endsWith(`${decimal}00`), exact).toBe(true);
    expect(
      Number(digits.replaceAll(group, '').replace(decimal, '.')),
      exact,
    ).toBe(Number(amount));
    expect(adaValue(amount, locale, 'full', 'signing')).not.toBe(
      adaValue(amount, 'en', 'full', 'signing'),
    );
  });
  test('headline amounts use the locale decimal mark', () => {
    expect(adaValue('1500000', locale, 'short', 'headline')).toContain(
      `1${decimal}5`,
    );
  });
  test('dates use the locale calendar words', () => {
    expect(longDateValue('2026-11-19', locale)).toBe(
      new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date('2026-11-19T00:00:00Z')),
    );
    expect(longDateValue('2026-11-19', locale)).not.toBe(
      longDateValue('2026-11-19', 'en'),
    );
  });
});
