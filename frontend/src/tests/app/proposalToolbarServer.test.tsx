import proposalToolbar from '../../../messages/proposal-toolbar.en.json';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';
import Page from '@/app/[locale]/cardano-governance-proposals/content';
import fixture from '../../../cypress/fixtures/cycle-proposal-list.json';
import baseMessages from '../../../messages/en.json';
const messages = { ...baseMessages, proposalToolbar };
import type { CycleProposalList } from '@/services/requests/getActionsProposals';
const nav = vi.hoisted(() => ({ address: '' }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(nav.address),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));

test.each([1, 2, 3])(
  'raw server HTML carries cards and preserved-query page anchors on page %s',
  (page) => {
    nav.address = `group=intersect&cycle=2025-cardano-budget&search=Core&onchain=linked&sort=budget&order=asc&page=${page}`;
    const result = {
      ...fixture,
      current_page: page,
      last_page: 3,
      total: 30,
    } as CycleProposalList;
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryClientProvider client={new QueryClient()}>
          <Page seed={{ query: nav.address, result }} />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(
      doc.querySelectorAll('[data-slot=proposal-cards] article'),
    ).toHaveLength(fixture.data.length);
    expect(
      doc.querySelectorAll('[data-cycle-summary-grid] article'),
    ).toHaveLength(4);
    expect(
      doc.querySelector('[data-slot=proposal-toolbar] ~ h2.sr-only')
        ?.textContent,
    ).toBe('Proposals');
    const anchors = [
      ...doc.querySelectorAll('nav[aria-label="Proposal pages"] a[href]'),
    ];
    expect(anchors.length).toBeGreaterThan(0);
    for (const a of anchors) {
      const query = new URL(a.getAttribute('href')!, 'https://www.1694.io')
        .searchParams;
      expect(query.get('search')).toBe('Core');
      expect(query.get('onchain')).toBe('linked');
      expect(query.get('group')).toBe('intersect');
      expect(query.get('sort')).toBe('budget');
      expect(Number(query.get('page'))).toBeGreaterThan(0);
      expect(Number(query.get('page'))).toBeLessThanOrEqual(3);
    }
    expect(
      doc.querySelectorAll('[data-slot=proposal-cards] article a[href]').length,
    ).toBeGreaterThan(0);
  },
);
test('an empty server list has readable content and no phantom next page', () => {
  nav.address = 'search=unmatched';
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <Page
          seed={{
            query: nav.address,
            result: {
              ...fixture,
              data: [],
              total: 0,
              last_page: 1,
              current_page: 1,
            } as CycleProposalList,
          }}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  expect(html).toContain(proposalToolbar.noMatches);
  expect(html).toContain(proposalToolbar.clearFilters);
  expect(html).not.toContain('aria-label="Proposal pages"');
});

test('a failed server source renders an honest error before JavaScript, with no fabricated cards', () => {
  nav.address = '';
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <Page seed={{ query: nav.address }} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  expect(html).toContain(proposalToolbar.listUnavailable);
  expect(html).toContain(proposalToolbar.tryAgain);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  expect(
    doc.querySelectorAll('[data-slot=proposal-cards] article'),
  ).toHaveLength(0);
  expect(
    doc.querySelectorAll('[data-cycle-summary-grid] [data-skeleton]'),
  ).toHaveLength(4);
});
