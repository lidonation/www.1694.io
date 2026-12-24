import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { VoteBadge } from '@/components/governance/VoteBadge';
import { locales } from '@/constants/locales';
import { catalogLeaves, icuArguments } from './catalogGuards';
import english from '../../../messages/en.json';

const namespaces = [
  'governanceActionRoutes',
  'governanceActionList',
  'governanceActionVoters',
  'governanceActionDetail',
  'governanceActionCards',
  'governanceActionStates',
  'governanceActionVotes',
  'budgetFigures',
  'cycleSummary',
];
const catalog = (locale: string) =>
  JSON.parse(readFileSync(resolve('messages', `${locale}.json`), 'utf8'));

test.each(locales.variants)(
  '%s has every governance surface key without feature fallback',
  (locale) => {
    const messages = catalog(locale);
    for (const namespace of namespaces) {
      expect(messages[namespace], `${locale}:${namespace}`).toBeDefined();
      const source = catalogLeaves(catalog('en')[namespace]);
      const translated = catalogLeaves(messages[namespace]);
      expect(Object.keys(translated).sort()).toEqual(
        Object.keys(source).sort(),
      );
      for (const [key, value] of Object.entries(source)) {
        expect(
          translated[key].trim(),
          `${locale}:${namespace}.${key}`,
        ).not.toBe('');
        expect(
          icuArguments(translated[key]),
          `${locale}:${namespace}.${key}`,
        ).toEqual(icuArguments(value));
      }
    }
    expect(messages.governanceActionVoters.vote).toBeUndefined();
  },
);

test.each(locales.variants)(
  '%s vote badges reuse settled vote choices and distinguish missing from abstention',
  (locale) => {
    const messages = catalog(locale);
    for (const vote of ['yes', 'no', 'abstain', null] as const) {
      render(
        <NextIntlClientProvider
          locale={locale}
          messages={messages}
          timeZone="UTC"
        >
          <VoteBadge vote={vote} />
        </NextIntlClientProvider>,
      );
      expect(
        screen.getByText(
          vote === null
            ? messages.governanceReference.vote.notVoted
            : messages.votesTab[vote],
        ),
      ).toBeInTheDocument();
      cleanup();
    }
    expect(messages.governanceReference.vote.notVoted).not.toBe(
      messages.votesTab.abstain,
    );
  },
);

test('seven type names and status badges stay on the reference-card keys', () => {
  const files = {
    'OnChainActionList.tsx': 'status.votingOpen',
    // The shared helper picks the status key.
    'GovernanceActionDetail.tsx': 'reference(referenceStatusLabel(',
  };
  for (const [file, statusLabel] of Object.entries(files)) {
    const source = readFileSync(
      resolve('src/components/governance', file),
      'utf8',
    );
    expect(source).toContain("useTranslations('governanceReference')");
    expect(source).toContain('type.');
    expect(source).toContain(statusLabel);
    expect(source).not.toContain("('inVoting')");
  }
  expect(
    Object.keys(english.governanceReference.type).filter(
      (k) => k !== 'unknown',
    ),
  ).toHaveLength(7);
});
