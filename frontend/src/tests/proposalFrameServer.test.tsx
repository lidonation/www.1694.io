/** @vitest-environment node */
import { afterEach, expect, test, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import Page from '@/app/[locale]/cardano-governance-proposals/page';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import catalogue from '../../../backend/src/funding-groups/data/catalogue.json';
import fixture from '../../cypress/fixtures/cycle-proposal-list.json';
import messages from '../../messages/en.json';
import { getProposalFrame } from '@/services/requests/getProposalFrame';
import { proposalQuery } from '@/lib/proposalScope';
import type { CycleProposalList } from '@/services/requests/getActionsProposals';
import { proposalListMetadata } from '@/lib/proposalMetadata';
vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://api.example/base' },
  CONFIGURED_NETWORK: 'preview',
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    createTranslator({ locale: 'en', messages, namespace: 'proposalFrame' }),
}));
const navigation = vi.hoisted(() => ({
  address: 'group=intersect&cycle=2025-cardano-budget',
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useSearchParams: () => new URLSearchParams(navigation.address),
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => '/en/cardano-governance-proposals',
}));
afterEach(() => vi.unstubAllGlobals());
const groups = catalogue.groups.map((g) => ({
  ...g,
  cycles: catalogue.cycles
    .filter((c) => c.groupSlug === g.slug)
    .map((c) => ({ ...c, hasRecords: true })),
  defaultCycle:
    catalogue.cycles.filter((c) => c.groupSlug === g.slug).at(-1)?.slug ?? null,
}));
function setup() {
  const fetcher = vi.fn(async (url: URL) => ({
    ok: true,
    json: async () =>
      url.pathname.endsWith('/funding-groups')
        ? groups
        : url.pathname.includes('/cycles/')
          ? { group: catalogue.groups[0], cycle: catalogue.cycles[0] }
          : fixture,
  }));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
test.each([
  'group=intersect&cycle=2025-cardano-budget',
  'group=old&group=intersect&cycle=2025-cardano-budget',
])(
  'anonymous bounded seed yields useful raw HTML before JavaScript for %s',
  async (address) => {
    navigation.address = address;
    const fetcher = setup();
    const query = 'group=intersect&cycle=2025-cardano-budget';
    const seed = await getProposalFrame(query);
    expect(seed.result?.data.length).toBeGreaterThan(0);
    expect(seed.groups?.length).toBe(4);
    const html = renderToString(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          {await Page({
            params: Promise.resolve({ locale: 'en' }),
            searchParams: Promise.resolve(
              Object.fromEntries(new URLSearchParams(query)),
            ),
          })}
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(html).toContain('Budget proposals');
    expect(html).toContain('Intersect');
    expect(html).toContain('2025 Cardano Budget');
    expect(html).toContain('2025-04-01');
    expect(html).toContain(fixture.data[0].title);
    expect((html.match(/<h1\b/g) ?? []).length).toBe(1);
    expect(html).not.toContain('Loading proposals…');
    for (const [, options] of fetcher.mock.calls as unknown as [
      URL,
      RequestInit,
    ][]) {
      expect(options).toMatchObject({
        cache: 'no-store',
        redirect: 'error',
        headers: { Accept: 'application/json' },
      });
      expect(options.headers).not.toHaveProperty('Authorization');
    }
  },
);
test('distinct archives are self-canonical, corrections converge and filters stay noindex', () => {
  const a = proposalListMetadata(
    'en',
    { group: 'nope', cycle: 'nope', categories: 'x', utm_source: 'mail' },
    {
      ...fixture,
      data: [],
      droppedFilters: ['categories'],
    } as CycleProposalList,
  );
  expect(a.alternates?.canonical).toBe(
    'https://www.1694.io/en/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget',
  );
  expect(a.robots).toEqual({ index: true, follow: true });
  const b = proposalListMetadata('en', {}, {
    ...fixture,
    data: [],
    cycle: 'round-2',
    cycleLabel: 'Round 2',
  } as CycleProposalList);
  expect(b.alternates?.canonical).not.toBe(a.alternates?.canonical);
  expect(
    proposalListMetadata('en', { search: 'x' }, fixture as CycleProposalList)
      .robots,
  ).toEqual({ index: false, follow: true });
  expect(
    proposalListMetadata('en', {}, {
      ...fixture,
      cycle: null,
    } as CycleProposalList).robots,
  ).toEqual({ index: false, follow: true });
});
test('failed seed is unavailable, not fabricated empty data; repeated values follow list reader', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false })),
  );
  expect((await getProposalFrame('group=not-found')).result).toBeUndefined();
  expect(proposalQuery({ group: ['old', 'new'], cycle: undefined })).toBe(
    'group=new',
  );
});

test('SSR retains cycle mandate through the validated seed; absence leaves no card or slot', async () => {
  const { mandate } = await import('./fixtures/mandate');
  const { default: Content } =
    await import('@/app/[locale]/cardano-governance-proposals/content');
  setup();
  for (const value of [mandate, null]) {
    navigation.address = 'group=intersect&cycle=2025-cardano-budget';
    const seed = await getProposalFrame(navigation.address);
    seed.detail = { ...seed.detail!, mandateAction: value };
    const html = renderToString(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <Content seed={seed} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    if (value) {
      expect(html).toContain('The on-chain mandate title');
      expect(html).toMatch(/<h2[^>]*>Mandate action<\/h2>/);
      expect(html).not.toContain('data-tally-bar');
    } else {
      expect(html).not.toContain('Mandate action');
      expect(html).not.toContain('data-slot="mandate-action"');
    }
  }
});
