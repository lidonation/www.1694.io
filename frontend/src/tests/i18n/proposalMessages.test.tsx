import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createTranslator } from 'next-intl';
import { expect, test } from 'vitest';
import { catalogLeaves, icuArguments } from './catalogGuards';
import { proposalNamespaces } from '../../../scripts/weblate/manifest.mjs';
// budgetFigures and cycleSummary were already shared before #389.
const namespaces = proposalNamespaces.filter(
  (namespace) => !['budgetFigures', 'cycleSummary'].includes(namespace),
);
const catalog = (locale: string) =>
  JSON.parse(readFileSync(resolve('messages', `${locale}.json`), 'utf8'));
test.each(['en', 'de', 'ja', 'sw', 'zh', 'vi'])(
  '%s has every proposal message and preserves ICU contracts',
  (locale) => {
    const source = catalog('en');
    const messages = catalog(locale);
    for (const namespace of namespaces) {
      expect(source[namespace], namespace).toBeDefined();
      expect(messages[namespace], `${locale}:${namespace}`).toBeDefined();
      const english = catalogLeaves(source[namespace]);
      const translated = catalogLeaves(messages[namespace]);
      expect(Object.keys(translated).sort()).toEqual(
        Object.keys(english).sort(),
      );
      for (const [key, value] of Object.entries(english)) {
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
    const t = createTranslator({ locale, messages });
    expect(t('proposalToolbar.notImported', { count: 2 })).not.toContain(
      '{count}',
    );
    expect(
      t('proposalComments.replyTo', { username: 'Maoni_日本語' }),
    ).toContain('Maoni_日本語');
    expect(t('proposalFrame.readAt', { date: '2026-12-04' })).toContain(
      '2026-12-04',
    );
  },
);
test('production proposal sources do not bypass the selected catalog with feature-only English', () => {
  const root = resolve('src');
  const offenders = readdirSync(root, { recursive: true })
    .filter(
      (file) =>
        typeof file === 'string' &&
        /\.[jt]sx?$/.test(file) &&
        !file.startsWith('tests/') &&
        !file.includes('/dev/'),
    )
    .filter((file) =>
      /messages\/(?:proposal-(?:frame|toolbar|cards|detail|onchain|decision|comments)|cycle-figures|mandate-action|poll-response)\.en\.json/.test(
        readFileSync(resolve(root, file.toString()), 'utf8'),
      ),
    );
  expect(offenders).toEqual([]);
});
test('proposal comments share the reviewed note editor messages', () => {
  const source = readFileSync(
    resolve('src/components/proposals/ProposalCommentComposer.tsx'),
    'utf8',
  );
  expect(source).toContain("useTranslations('noteResponses')");
  expect(source).toContain("shared('hint', { addImage: shared('addImage') })");
  expect(source).not.toContain('Markdown works here:');
});

test('canonical Cardano network names are intentional invariant values, not untranslated UI actions', async () => {
  const { invariantMessage } = await import('./catalogGuards');
  for (const network of ['Mainnet', 'Preview', 'Preprod'])
    expect(invariantMessage(network)).toBe(true);
  expect(invariantMessage('Budget proposals')).toBe(false);
  for (const locale of ['de', 'sw', 'ja', 'vi', 'zh'])
    expect(catalog(locale).proposalComments.preview).not.toBe('Preview');
});

test.each(['en', 'de', 'ja', 'sw', 'zh', 'vi'])(
  '%s renders translated detail labels and keeps source titles unchanged',
  async (locale) => {
    const { render, screen, cleanup } = await import('@testing-library/react');
    const { NextIntlClientProvider } = await import('next-intl');
    const { ProposalPage } =
      await import('@/components/proposals/ProposalPage');
    const { detailFromEnvelope } = await import('@/lib/proposalDetail');
    const { envelope } = await import('@/dev/fixtures/proposalDetail');
    const errors: unknown[] = [];
    const messages = catalog(locale);
    const view = render(
      <NextIntlClientProvider
        locale={locale}
        messages={messages}
        timeZone="UTC"
        onError={(error) => errors.push(error)}
      >
        <ProposalPage
          id="20"
          result={{ status: 'found', value: detailFromEnvelope(envelope)! }}
          onRetry={() => {}}
          pollState="none"
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Libraries for all',
    );
    expect(view.container.textContent).toContain('Our group');
    expect(view.container.textContent).toContain('Round two');
    expect(view.container.textContent).toContain(
      messages.proposalDetail.problem,
    );
    expect(errors).toEqual([]);
    cleanup();
  },
);

test.each(['en', 'de', 'ja', 'sw', 'zh', 'vi'])(
  '%s list frame preserves group/cycle names and keeps the read date together',
  async (locale) => {
    const { render, screen, cleanup } = await import('@testing-library/react');
    const { NextIntlClientProvider } = await import('next-intl');
    const { ProposalGroupCard } =
      await import('@/components/proposals/ProposalGroupCard');
    const { unbrokenLongDate } = await import('@/lib/valueFormatters');
    const data = JSON.parse(
      readFileSync(
        resolve('../backend/src/funding-groups/data/catalogue.json'),
        'utf8',
      ),
    );
    const groups = data.groups.map((group: { slug: string }) => ({
      ...group,
      cycles: data.cycles.filter(
        (cycle: { groupSlug: string }) => cycle.groupSlug === group.slug,
      ),
    }));
    const group = groups[0];
    const cycle = data.cycles.find(
      (item: { groupSlug: string }) => item.groupSlug === group.slug,
    );
    const view = render(
      <NextIntlClientProvider
        locale={locale}
        messages={catalog(locale)}
        timeZone="UTC"
      >
        <ProposalGroupCard
          group={group}
          groups={groups}
          cycles={[cycle]}
          selected={[cycle.slug]}
          onChange={() => {}}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('heading', { name: group.name })).toBeVisible();
    expect(view.container.textContent).toContain(cycle.label);
    const source = [...group.sources, ...(cycle.sources ?? [])]
      .sort((a, b) => a.readAt.localeCompare(b.readAt))
      .at(-1);
    expect(view.container.textContent).toContain(
      unbrokenLongDate(source.readAt, locale),
    );
    cleanup();
  },
);

test('canonical group copy translates only matching source text, never an edited or unknown group record', async () => {
  const { renderHook } = await import('@testing-library/react');
  const { NextIntlClientProvider } = await import('next-intl');
  const { useFundingGroupCopy } = await import('@/hooks/useFundingGroupCopy');
  const source = catalog('en').proposalGroups.intersect.description;
  const messages = catalog('de');
  const { result } = renderHook(() => useFundingGroupCopy(), {
    wrapper: ({ children }) => (
      <NextIntlClientProvider locale="de" messages={messages}>
        {children}
      </NextIntlClientProvider>
    ),
  });
  expect(result.current('intersect', 'description', source)).toBe(
    messages.proposalGroups.intersect.description,
  );
  expect(
    result.current('intersect', 'description', 'Updated source words'),
  ).toBe('Updated source words');
  expect(result.current('unknown-group', 'description', source)).toBe(source);
  expect(result.current(undefined, 'description', source)).toBe(source);
});

test('proposal group copy and the capture fixture track the canonical backend catalogue', () => {
  type Group = {
    slug: string;
    kindLabel?: string;
    description?: string;
    participation?: { label?: string };
    relatedOrganisation?: { relation?: string };
    mechanism?: { title?: string; how?: string; passed?: string };
    filters?: {
      key: string;
      label: string;
      values: { value: string; label: string }[];
    }[];
  };
  const canonical = JSON.parse(
    readFileSync(
      resolve('../backend/src/funding-groups/data/catalogue.json'),
      'utf8',
    ),
  ) as { groups: Group[] };
  expect(
    JSON.parse(
      readFileSync(resolve('cypress/fixtures/funding-groups.json'), 'utf8'),
    ),
  ).toEqual(canonical);
  const copy = catalog('en').proposalGroups as Record<
    string,
    Record<string, string>
  >;
  // The seed script imports v3, so v3 holds the copy the database serves.
  const current = JSON.parse(
    readFileSync(
      resolve('../backend/src/funding-groups/data/catalogue-v3.json'),
      'utf8',
    ),
  ) as { groups: Group[] };
  // Its own migration stores this group.
  const { group: withdrawals } = JSON.parse(
    readFileSync(
      resolve(
        '../backend/src/funding-groups/data/mir-withdrawals-group-2026-12-31.json',
      ),
      'utf8',
    ),
  ) as { group: Group };
  current.groups.push(withdrawals);
  for (const [slug, fields] of Object.entries(copy)) {
    const group = current.groups.find((item) => item.slug === slug);
    expect(group, slug).toBeDefined();
    const source: Record<string, string | undefined> = {
      kindLabel: group?.kindLabel,
      description: group?.description,
      participation: group?.participation?.label,
      relatedOrganisation: group?.relatedOrganisation?.relation,
      decisionTitle: group?.mechanism?.title,
      decisionHow: group?.mechanism?.how,
      decisionPassed: group?.mechanism?.passed,
      ...Object.fromEntries(
        (group?.filters ?? []).flatMap(({ key, label, values }) => [
          [`filter-${key}`, label],
          ...values.map((one) => [`filter-${key}-${one.value}`, one.label]),
        ]),
      ),
    };
    // A stale copy would silently fall back to English for that field.
    for (const [field, text] of Object.entries(fields))
      expect(text, `${slug}.${field}`).toBe(source[field]);
  }
});
