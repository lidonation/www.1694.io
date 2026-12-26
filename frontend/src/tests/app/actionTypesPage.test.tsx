import { readFileSync } from 'node:fs';
import { render, screen, within } from '@testing-library/react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { actionTypes } from '@/lib/governanceActionParams';
import { actionTypeRules } from '@/lib/governanceActionTypes';
import type en from '../../../messages/en.json';
import Page, {
  generateMetadata,
} from '@/app/[locale]/learn/cardano-governance-action-types/page';

vi.mock('next-intl/server', () => ({
  getTranslations: async (input: { locale: Locale; namespace?: string }) =>
    createTranslator({
      ...input,
      messages: await getLocaleMessages(input.locale),
    } as Parameters<typeof createTranslator>[0]),
}));

const address =
  'https://www.1694.io/en/learn/cardano-governance-action-types' as const;
const id = 'https://www.1694.io/learn/cardano-governance-action-types';

async function show(locale: Locale) {
  const messages = (await getLocaleMessages(locale)) as typeof en;
  const page = await Page({ params: Promise.resolve({ locale }) });
  const view = render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      {page}
    </NextIntlClientProvider>,
  );
  const scripts = Array.from(
    view.container.querySelectorAll('script[type="application/ld+json"]'),
    (script) => JSON.parse(script.textContent ?? ''),
  );
  return { ...view, messages, scripts };
}

/** The words of a definition, in the order shown. */
const definition = (section: Element) =>
  Array.from(section.querySelectorAll('p, dd'), (part) =>
    part.textContent?.trim(),
  ).join(' ');

test.each(locales.variants.map((locale) => [locale]))(
  'every action type has a definition at a fixed anchor in %s, named like its badge',
  async (locale) => {
    const { container, messages } = await show(locale);
    for (const type of actionTypes) {
      const section = container.querySelector(`section#${type}`);
      expect(section, type).not.toBeNull();
      expect(
        within(section as HTMLElement).getByRole('heading', { level: 2 }),
      ).toHaveTextContent(
        messages.governanceReference.type[actionTypeKeys[type]],
      );
      expect(section?.querySelectorAll('dd')).toHaveLength(2);
    }
    expect(container.querySelectorAll('section[id]')).toHaveLength(
      actionTypes.length,
    );
  },
);

test('who votes on each type follows the CIP-1694 requirements table', () => {
  const cip = readFileSync('src/tests/fixtures/cip1694.md', 'utf8');
  const cells = (row: string) => {
    const line = cip
      .split('\n')
      .find(
        (text) =>
          text.startsWith('|') && text.includes('$') && text.includes(row),
      );
    const [committee, , pools] = line!.split('|').slice(2);
    return {
      committee: committee.includes('✓'),
      pools: !pools.includes('\\-'),
    };
  };
  const committee = { committee: true, pools: false };
  const pools = { committee: false, pools: true };
  const all = { committee: true, pools: true };
  const bodies = {
    committee,
    // Pools join only for security parameters, which the table's note adds.
    committeeAndSecurity: committee,
    pools,
    all,
  };
  for (const [type, row] of Object.entries({
    'no-confidence': '1. Motion of no-confidence   ',
    'committee-update': '_normal state_',
    'new-constitution': '3. New Constitution or Guardrails Script  ',
    'hard-fork': '4. Hard-fork initiation   ',
    'parameter-change': 'network group',
    'treasury-withdrawal': '6. Treasury withdrawal   ',
    info: '7. Info   ',
  } satisfies Record<(typeof actionTypes)[number], string>)) {
    const rule = actionTypeRules[type as keyof typeof actionTypeRules];
    expect(bodies[rule.votes], type).toEqual(cells(row));
  }
  expect(actionTypeRules['parameter-change'].votes).toBe(
    'committeeAndSecurity',
  );
});

test('only an Info action has no effect on chain', () => {
  expect(
    actionTypes.filter((type) => actionTypeRules[type].effect === 'none'),
  ).toEqual(['info']);
});

test('the English page publishes each definition as the visitor reads it', async () => {
  const { container, scripts } = await show('en');
  expect(scripts).toHaveLength(1);
  const [page, publisher, breadcrumb, set, ...others] = scripts[0]['@graph'];
  expect(others).toEqual([]);
  expect(page).toMatchObject({
    '@type': 'WebPage',
    '@id': address,
    name: screen.getByRole('heading', { level: 1 }).textContent,
    inLanguage: 'en',
    publisher: { '@id': publisher['@id'] },
    mainEntity: { '@id': set['@id'] },
  });
  expect(breadcrumb['@type']).toBe('BreadcrumbList');
  expect(set).toEqual({
    '@type': 'CategoryCodeSet',
    '@id': `${id}#types`,
    name: page.name,
    hasCategoryCode: Array.from(
      container.querySelectorAll('section[id]'),
      (section) => ({
        '@type': 'CategoryCode',
        '@id': `${id}#${section.id}`,
        name: section.querySelector('h2')?.textContent,
        description: definition(section),
        url: `${address}#${section.id}`,
      }),
    ),
  });
});

test('only English is indexed until the translations are reviewed', async () => {
  const metadata = (locale: string) =>
    generateMetadata({ params: Promise.resolve({ locale }) });
  expect((await metadata('en')).robots).toMatchObject({ index: true });
  expect(await metadata('de')).toMatchObject({
    robots: { index: false, follow: true },
    alternates: { canonical: address.replace('/en/', '/de/') },
  });
  const { scripts } = await show('de');
  expect(scripts).toEqual([]);
});

test('the page links to both sources', async () => {
  await show('en');
  expect(screen.getByRole('link', { name: 'CIP-1694' })).toHaveAttribute(
    'href',
    '/en/learn/cip-1694#governance-actions',
  );
  expect(
    screen.getByRole('link', { name: 'Cardano constitution' }),
  ).toHaveAttribute('href', '/en/learn/cardano-governance-constitution');
});
