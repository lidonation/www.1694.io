import { analyticsIntentionalEnglish } from './analyticsIntentionalEnglish';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  baselineChanges,
  catalogLeaves,
  catalogMergeBase,
  englishCopies,
  glossaryDrift,
  icuArguments,
  parseGlossary,
} from './catalogGuards';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useTranslations } from 'next-intl';
import { locales } from '@/constants/locales';
import english from '../../../messages/en.json';
import { getLocaleMessages, mergeMessages } from '@/i18n/messages';
import { IntlProvider } from '@/components/providers/IntlProvider';

const keys = (value: object) => Object.keys(catalogLeaves(value)).sort();
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('message catalogs', () => {
  test.each(locales.variants)(
    '%s has the English key set with nonempty translations',
    async (locale) => {
      const catalog = (await import(`../../../messages/${locale}.json`))
        .default;
      const sourceKeys = keys(english);
      const catalogKeys = keys(catalog);
      expect({
        missing: sourceKeys.filter((key) => !catalogKeys.includes(key)),
        extra: catalogKeys.filter((key) => !sourceKeys.includes(key)),
      }).toEqual({ missing: [], extra: [] });
      for (const namespace of ['shell', 'home', 'learn', 'system', 'common']) {
        expect(catalog[namespace]).toBeDefined();
      }
      const messages = await getLocaleMessages(locale);
      expect(keys(messages)).toEqual(sourceKeys);
      expect(JSON.stringify(catalog)).not.toMatch(/:\s*"\s*"/);
    },
  );
  test.each(locales.variants.filter((locale) => locale !== 'en'))(
    '%s keeps a draft translation of the shared preference save warning',
    async (locale) => {
      const catalog = (await import(`../../../messages/${locale}.json`))
        .default;
      expect(catalog.shell.preferencesNotSaved).not.toBe(
        english.shell.preferencesNotSaved,
      );
    },
  );
  test('deep missing and empty keys fall back to English, retain translations and warn once in development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const source = {
      common: {
        example: 'Hello, {name}',
        nested: { loading: 'Loading' },
        close: 'Close',
      },
    };
    const translated = {
      common: { nested: { loading: '' }, close: 'Schließen' },
    };
    const result = mergeMessages(source, translated, 'de');
    expect(result).toEqual({
      common: {
        example: 'Hello, {name}',
        nested: { loading: 'Loading' },
        close: 'Schließen',
      },
    });
    mergeMessages(source, translated, 'de');
    expect(warn).toHaveBeenCalledTimes(2);
    expect(source.common.nested.loading).toBe('Loading');
    expect(translated.common.nested.loading).toBe('');
  });
  test('production fallback is silent', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(
      mergeMessages({ common: { production: 'English fallback' } }, {}, 'vi'),
    ).toEqual({ common: { production: 'English fallback' } });
    expect(warn).not.toHaveBeenCalled();
  });
});

function Probe() {
  const t = useTranslations('common');
  return (
    <>
      <p>{t('greeting', { name: 'Amina' })}</p>
      <p>{t('notInEnglishEither')}</p>
    </>
  );
}

test('client interpolation works after English fallback, and unknown keys never leak to visitors', () => {
  vi.stubEnv('NODE_ENV', 'production');
  const messages = mergeMessages(
    { common: { greeting: 'Hello, {name}' } },
    {},
    'sw',
  );
  render(
    <IntlProvider locale="sw" messages={messages}>
      <Probe />
    </IntlProvider>,
  );
  expect(screen.getByText('Hello, Amina')).toBeInTheDocument();
  expect(
    screen.getByText(english.common.messageUnavailable),
  ).toBeInTheDocument();
  expect(
    screen.queryByText('common.notInEnglishEither'),
  ).not.toBeInTheDocument();
});

const catalogDirectory = resolve(__dirname, '../../../messages');
const readJson = (name: string) =>
  JSON.parse(readFileSync(resolve(catalogDirectory, name), 'utf8'));
const source = catalogLeaves(english);
const translatedLocales = locales.variants.filter((locale) => locale !== 'en');
// Stale keys are diagnostics: Weblate can correct catalogs, not baseline files.
const emptyChanges = { untracked: [], added: [] };
// A stale key still exempts that message, so a later revert to English or
// glossary drift would pass unnoticed. Surface it until a developer prunes it.
function warnStale(file: string, locale: string, stale: string[]) {
  if (stale.length)
    console.warn(
      `${file} ${locale}: ${stale.length} stale key(s) still exempt (${stale.join(', ')}). Run pnpm i18n:prune-baselines.`,
    );
}
const readGlossary = (locale: string) =>
  parseGlossary(
    readFileSync(resolve(catalogDirectory, `glossary/${locale}.csv`), 'utf8'),
  );
// Resolved before the guard tests run, so missing history fails only those tests.
let baseSha: string;
let previousSource: Record<string, string>;
let previousEnglishFile: string | null;
let previousDriftFile: string | null;
function baseFile(name: string): string | null {
  const path = `frontend/messages/${name}`;
  // Distinguish a new baseline from missing history (catalogMergeBase must succeed first).
  const paths = execFileSync(
    'git',
    ['ls-tree', '--full-tree', '--name-only', baseSha, '--', `:(top)${path}`],
    { cwd: catalogDirectory, encoding: 'utf8' },
  ).trim();
  return paths
    ? execFileSync('git', ['show', `${baseSha}:${path}`], {
        cwd: catalogDirectory,
        encoding: 'utf8',
      })
    : null;
}

// Namespace creation never creates a new debt exemption.
const legacyNamespaces = new Set([
  'Index',
  'shell',
  'home',
  'learn',
  'system',
  'common',
  'ui',
  'feedback',
  'walletMenu',
  'notificationMenu',
  'footer',
  'comingLater',
  'cipReader',
  'homeOpening',
  'cipHistory',
  'homePanels',
  'walletSignIn',
  'cardanoSigner',
  'govToolSteps',
  'walletSession',
  'ownership',
  'delegationReview',
  'transactionResult',
  'delegationResult',
  'unsavedChanges',
  'sessionEnded',
  'directory',
  'voter',
  'profileStates',
  'profileFrame',
  'profileEdit',
  'profilePublic',
  'delegators',
  'claimEntry',
  'profileOwner',
  'profileMetadata',
  'profileReview',
  'profileHosting',
  'valueFormatting',
  'profileSubmission',
  'timeline',
]);

describe('catalog-wide translation guards', () => {
  beforeAll(() => {
    baseSha = catalogMergeBase();
    previousSource = catalogLeaves(JSON.parse(baseFile('en.json')!));
    previousEnglishFile = baseFile('known-english.json');
    previousDriftFile = baseFile('known-glossary-drift.json');
  });
  test('a Weblate catalog-only correction may leave stale English and glossary entries', () => {
    const source = { 'shell.pulse': 'Pulse', 'shell.votes': 'Votes' };
    const translated = { 'shell.pulse': 'msisimko', 'shell.votes': 'Kura' };
    const glossary = [
      { source: 'Votes', target: 'Kura', explanation: 'Votes cast.' },
    ];
    const englishBaseline = ['shell.pulse'];
    const glossaryBaseline = ['shell.votes'];
    expect(
      baselineChanges(
        englishCopies(source, translated),
        englishBaseline,
        englishBaseline,
      ),
    ).toMatchObject(emptyChanges);
    expect(
      baselineChanges(
        glossaryDrift(source, translated, glossary),
        glossaryBaseline,
        glossaryBaseline,
      ),
    ).toMatchObject(emptyChanges);
  });

  test.each([
    {
      actual: englishCopies({ 'new.title': 'New' }, { 'new.title': 'New' }),
      baseline: [],
      expected: { untracked: ['new.title'], added: [] },
    },
    {
      actual: glossaryDrift({ 'new.vote': 'Votes' }, { 'new.vote': 'Wrong' }, [
        { source: 'Votes', target: 'Kura', explanation: 'Votes cast.' },
      ]),
      baseline: [],
      expected: { untracked: ['new.vote'], added: [] },
    },
    {
      actual: [],
      baseline: ['translated'],
      expected: { untracked: [], added: ['translated'] },
    },
  ])(
    'new debt and added baseline keys remain failures: %j',
    ({ actual, baseline, expected }) => {
      expect(baselineChanges(actual, baseline, [])).toMatchObject(expected);
    },
  );

  test('glossaries have the same unique sources, explanations and nonempty targets in all six languages', () => {
    const englishGlossary = readGlossary('en');
    const sources = englishGlossary.map((entry) => entry.source).sort();
    expect(sources).toEqual([
      'Abstained',
      'Administrator',
      'Always abstain',
      'Always no confidence',
      'Cardano Entities',
      'Committee member',
      'Committee update',
      'Constitutional Committee',
      'Counted as Abstain',
      'DReps',
      'Delegators',
      'Did not vote',
      'Dropped',
      'Enacted',
      'Expired',
      'Final tally',
      'Group',
      'Hard fork',
      'Impact',
      'Info action',
      'Keyholder',
      'New constitution',
      'No confidence',
      'Not voted yet',
      'Note',
      'Notes',
      'Parameter change',
      'Programme',
      'Project',
      'Ratified',
      'Rationale',
      'Sealed',
      'Stake pool operator',
      'Stake pools',
      'Stakeholder',
      'Status unknown',
      'Survey',
      'Tally so far',
      'Timeline',
      'Treasury withdrawal',
      'Voted No',
      'Voted Yes',
      'Votes',
      'Voting open',
      'abstain',
      'provisional',
      'respondent',
      'threshold',
    ]);
    for (const locale of locales.variants) {
      const glossary = readGlossary(locale);
      expect(glossary.map((entry) => entry.source).sort(), locale).toEqual(
        sources,
      );
      expect(
        glossary.map((entry) => entry.explanation),
        locale,
      ).toEqual(englishGlossary.map((entry) => entry.explanation));
      if (locale === 'en')
        expect(glossary.every((entry) => entry.source === entry.target)).toBe(
          true,
        );
    }
  });
  test.each(locales.variants)(
    '%s preserves all ICU argument and tag identities',
    async (locale) => {
      const translated = catalogLeaves(await getLocaleMessages(locale));
      for (const [key, message] of Object.entries(source)) {
        expect(icuArguments(translated[key]), `${locale}:${key}`).toEqual(
          icuArguments(message),
        );
      }
    },
  );
  test('both baselines have exactly the five translated locale sets', () => {
    for (const name of ['known-english.json', 'known-glossary-drift.json']) {
      const baseline = readJson(name);
      expect(Object.keys(baseline).sort()).toEqual(
        [...translatedLocales].sort(),
      );
      for (const entries of Object.values(baseline) as string[][])
        expect(entries).toEqual([...new Set(entries)].sort());
    }
  });
  test.each(translatedLocales)(
    '%s has only tracked English debt and the baseline only shrinks',
    (locale) => {
      const translated = catalogLeaves(readJson(`${locale}.json`));
      const previous = previousEnglishFile
        ? JSON.parse(previousEnglishFile)[locale]
        : englishCopies(
            previousSource,
            catalogLeaves(JSON.parse(baseFile(`${locale}.json`)!)),
          );
      const changes = baselineChanges(
        englishCopies(source, translated),
        readJson('known-english.json')[locale],
        // #483's frozen inventory is the only allowed baseline growth.
        [
          ...previous,
          ...Object.entries(analyticsIntentionalEnglish[locale])
            .filter(
              ([key, value]) =>
                source[key] === value && translated[key] === value,
            )
            .map(([key]) => key),
        ],
      );
      expect(changes).toMatchObject(emptyChanges);
      warnStale('known-english.json', locale, changes.stale);
    },
  );
  test.each(translatedLocales)(
    '%s uses glossary targets with only shrinking legacy exceptions',
    (locale) => {
      const translated = catalogLeaves(readJson(`${locale}.json`));
      const glossary = readGlossary(locale);
      const drift = glossaryDrift(source, translated, glossary);
      const baseline: string[] = readJson('known-glossary-drift.json')[locale];
      const previous = previousDriftFile
        ? JSON.parse(previousDriftFile)[locale]
        : glossaryDrift(
            previousSource,
            catalogLeaves(JSON.parse(baseFile(`${locale}.json`)!)),
            glossary,
          );
      const changes = baselineChanges(drift, baseline, previous);
      expect(changes).toMatchObject(emptyChanges);
      warnStale('known-glossary-drift.json', locale, changes.stale);
      expect(
        baseline.filter((key) => !legacyNamespaces.has(key.split('.')[0])),
      ).toEqual([]);
    },
  );
});

test.each(translatedLocales)(
  '%s reference vote words match the canonical profile',
  (locale) => {
    const catalog = readJson(`${locale}.json`);
    expect(catalog.governanceReference.vote).toMatchObject({
      yes: catalog.profilePublic.yes,
      no: catalog.profilePublic.no,
      notVoted: catalog.profilePublic.didNotVote,
    });
  },
);

test.each(translatedLocales)(
  '%s Preferences preserves protocol names and has no English-copy exceptions',
  (locale) => {
    const translated = catalogLeaves(readJson(`${locale}.json`).preferences);
    const original = catalogLeaves(english.preferences);
    expect(englishCopies(original, translated)).toEqual([]);
    expect(
      readJson('known-english.json')[locale].filter((key: string) =>
        key.startsWith('preferences.'),
      ),
    ).toEqual([]);
    for (const [key, message] of Object.entries(original))
      for (const token of ['GovTool', 'AdaStat', '1694.io', 'UTC', 'DRep'])
        if (message.includes(token))
          expect(translated[key], `${locale}:${key}`).toContain(token);
  },
);

test.each(locales.variants)(
  '%s Preferences names the header theme control and the transaction link as they appear',
  (locale) => {
    const catalog = readJson(`${locale}.json`);
    const { preferences, shell } = catalog;
    expect(preferences.theme).toBe(shell.theme);
    // Where the header word equals English, the English-copy guard keeps a distinct draft.
    for (const choice of ['system', 'light', 'dark'] as const)
      if (shell[choice] !== english.shell[choice])
        expect(preferences.choices[choice], `${locale}:${choice}`).toBe(
          shell[choice],
        );
    expect(preferences.explorerHelp).toContain(
      catalog.transactionResult.viewTransaction,
    );
  },
);

test.each(locales.variants)(
  '%s keeps the wallet challenge out of the catalogs',
  (locale) => {
    const messages = catalogLeaves(readJson(`${locale}.json`));
    // The actual payload comes from the donor-names API, not the UI translator.
    for (const [key, value] of Object.entries(messages)) {
      expect(value, key).not.toContain(
        '1694.io: control of a wallet that paid a treasury donation',
      );
    }
  },
);

// Core terms the rest of each catalog (and glossary/*.csv) already settled.
const donorTermDrift: Record<string, [RegExp, string][]> = {
  de: [],
  ja: [
    [/ログイン/, 'サインイン'],
    [/ログアウト/, 'サインアウト'],
    [/団体/, 'エンティティ'],
  ],
  sw: [
    [/\bdau\b/, 'stake'],
    [/\bEnzi\b/i, 'Epoki'],
  ],
  vi: [],
  zh: [
    [/质押池/, '权益池'],
    [/组织/, '实体'],
  ],
};
const donorNamespaces = [
  'donorLine',
  'donorNaming',
  'myDonations',
  'signedMessage',
];
test.each(translatedLocales)(
  '%s donor strings use the settled core terms',
  (locale) => {
    const translated = catalogLeaves(readJson(`${locale}.json`));
    const drift = Object.entries(translated)
      .filter(([key]) =>
        donorNamespaces.some((namespace) => key.startsWith(`${namespace}.`)),
      )
      .flatMap(([key, value]) =>
        donorTermDrift[locale]
          .filter(([term]) => term.test(value))
          .map(([term, settled]) => `${key}: ${term.source} → ${settled}`),
      );
    expect(drift).toEqual([]);
  },
);
