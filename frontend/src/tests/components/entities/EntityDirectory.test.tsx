import { expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../../messages/en.json';
import { headerDestinations } from '@/components/layout/header.types';
import { EntityDirectory } from '@/components/entities/EntityDirectory';
import type { EntitiesPage } from '@/lib/entitiesResponse';
import { expectNoAxeViolations } from '../ui/helpers';

const row = {
  slug: 'sample-entity',
  name: 'Sample entity',
  kind: 'company',
  status: 'unclaimed',
  logoAllowed: false,
  logo: null,
  governanceActionsCount: 2,
  offChainProposalsCount: 3,
  awarded: { kind: 'not published' },
} as const;
const response = (count = 512): EntitiesPage => ({
  data: Array.from({ length: Math.min(count, 24) }, (_, i) => ({
    ...row,
    slug: `sample-${i}`,
    name: `Sample ${i}`,
  })),
  totalEntities: 512,
  totalItems: count,
  currentPage: 1,
  itemsPerPage: 24,
  totalPages: Math.ceil(count / 24),
  readAt: '2026-12-02T00:00:00Z',
  updatedAt: '2026-12-02T00:00:00Z',
  epoch: null,
  chainEpoch: 500,
  stale: false,
});
const change = vi.fn();
function view(props = {}) {
  return (
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <EntityDirectory
        state={{ q: '', page: 1 }}
        data={response()}
        loading={false}
        failed={false}
        onChange={change}
        retry={vi.fn()}
        {...props}
      />
    </NextIntlClientProvider>
  );
}

test('default has one heading, announced count, 24 linked cards and pagination, without the provenance or disclaimer lines', async () => {
  const { container } = render(view());
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Cardano Entities',
  );
  expect(
    screen.getByRole('status', { name: 'Entity results' }),
  ).toHaveTextContent('512 entities');
  expect(
    screen.queryByText(/Built from the public record/),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText(/Being listed is not an endorsement/),
  ).not.toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: /View profile of/ })).toHaveLength(
    24,
  );
  expect(screen.getByRole('navigation', { name: 'Pagination' })).toBeVisible();
  expect(container.querySelector('label:not(.sr-only)')).toHaveTextContent(
    'Search by name',
  );
  await expectNoAxeViolations(container);
});
test('five entities have no pagination', () => {
  render(view({ data: { ...response(5), totalEntities: 5 } }));
  expect(
    screen.queryByRole('navigation', { name: 'Pagination' }),
  ).not.toBeInTheDocument();
  expect(screen.getAllByRole('article')).toHaveLength(5);
});
test('loading keeps controls with shaped placeholders and no old cards', () => {
  const { container } = render(view({ loading: true }));
  expect(screen.getByText('Loading entities…')).toBeVisible();
  expect(
    screen.getByRole('searchbox', { name: 'Search by name' }),
  ).toBeVisible();
  expect(container.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(
    24,
  );
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
});
test('failure hides controls and retry acts', () => {
  const retry = vi.fn();
  render(view({ data: undefined, failed: true, retry }));
  expect(screen.getByRole('alert')).toHaveTextContent(
    'We could not load the entities',
  );
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
});
test('stale data keeps cards and names the last read', () => {
  render(view({ data: { ...response(), stale: true } }));
  expect(screen.getByText('This list may be out of date')).toBeVisible();
  expect(screen.getByText(/December 2, 2026/)).toBeVisible();
  expect(screen.getAllByRole('article')).toHaveLength(24);
});
test('empty catalogue links to governance actions', () => {
  render(view({ data: { ...response(0), totalEntities: 0 } }));
  expect(
    screen.getByRole('heading', { name: 'No entities yet' }),
  ).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Browse governance actions' }),
  ).toHaveAttribute('href', `/en${headerDestinations.onChain}`);
});
test('nothing matches quotes the query and clearing resets search and both filters', () => {
  render(
    view({
      state: { q: 'Kijani', kind: 'company', profile: 'claimed', page: 1 },
      data: response(0),
    }),
  );
  expect(
    screen.getByRole('status', { name: 'Entity results' }),
  ).toHaveTextContent('0 of 512 entities');
  expect(screen.getByText(/“Kijani”/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(change).toHaveBeenLastCalledWith({
    q: '',
    kind: undefined,
    profile: undefined,
    page: 1,
  });
});
test('Reset filters explicitly clears a non-default sort', () => {
  render(view({ state: { q: '', sort: 'name', page: 2 } }));
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(change.mock.lastCall?.[0]).toHaveProperty('sort', undefined);
});
test('filtered count and Reset filters are exposed', () => {
  render(
    view({
      state: { q: '', kind: 'company', profile: 'claimed', page: 1 },
      data: response(3),
    }),
  );
  expect(
    screen.getByRole('status', { name: 'Entity results' }),
  ).toHaveTextContent('3 of 512 entities');
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(change).toHaveBeenLastCalledWith({
    q: '',
    kind: undefined,
    profile: undefined,
    page: 1,
  });
});

test('a search with spaces stays editable while the canonical address trims only its edges', async () => {
  const { rerender } = render(view());
  const search = screen.getByRole('searchbox', { name: 'Search by name' });
  fireEvent.input(search, { target: { value: 'Sample ' } });
  rerender(view({ state: { q: 'Sample', page: 1 } }));
  expect(search).toHaveValue('Sample ');
  fireEvent.input(search, { target: { value: 'Sample entity' } });
  expect(change).toHaveBeenLastCalledWith({ q: 'Sample entity' });
});

test('an agent can find the named discovery controls and change the name search', async () => {
  const { createAgent } = await import('@ui-sdk/react/agent');
  const { act } = await import('@testing-library/react');
  render(view());
  const agent = createAgent();
  const snapshot = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const label of [
    'Search by name',
    'Entity kind',
    'Profile status',
    'Sort entities',
  ])
    expect(snapshot.map((entry) => entry.label)).toContain(label);
  await act(async () => {
    const result = await agent.act({
      steps: [{ ref: 'Search by name', action: 'setValue', args: ['Ada'] }],
    });
    expect(result.ok, result.error?.message).toBe(true);
  });
  expect(change).toHaveBeenLastCalledWith({ q: 'Ada' });
});

test('a card shows what USDM agreements paid only without an ada amount, in the order of the API', () => {
  const paidInUsdm = {
    kind: 'amount',
    currency: 'USDM',
    amount: '400000',
    source: { kind: 'reported', reports: [], readAt: '2026-12-28' },
  } as const;
  const awarded = {
    kind: 'amount',
    amount: '5000000',
    source: { kind: 'on chain', readAt: '2026-12-01' },
  } as const;
  render(
    view({
      data: {
        ...response(5),
        data: [
          { ...row, slug: 'both', name: 'Both', awarded, paidInUsdm },
          { ...row, slug: 'usdm', name: 'Only USDM', paidInUsdm },
          { ...row, slug: 'none', name: 'Neither' },
          {
            ...row,
            slug: 'dropped',
            name: 'Request dropped',
            awarded: { ...awarded, kind: 'zero', amount: '0' },
            paidInUsdm,
          },
          {
            ...row,
            slug: 'shared',
            name: 'Shared award',
            awarded: {
              kind: 'not attributable',
              reason: 'shared-between-entities',
            },
            paidInUsdm,
          },
        ],
      },
    }),
  );
  const cards = screen.getAllByRole('article');
  expect(cards.map((card) => card.getAttribute('aria-labelledby'))).toEqual(
    ['Both', 'Only USDM', 'Neither', 'Request dropped', 'Shared award'].map(
      (name) => screen.getByRole('heading', { name }).id,
    ),
  );
  const [both, usdm, neither, dropped, shared] = cards;
  expect(both).toHaveTextContent(/Awarded₳/);
  expect(both).not.toHaveTextContent('USDM');
  for (const card of [usdm, dropped, shared]) {
    expect(card).toHaveTextContent('Paid in USDM400,000 USDM');
    expect(card).not.toHaveTextContent(/Awarded|₳/);
  }
  expect(neither).toHaveTextContent('Not published');
});

test('a card shows what every program awarded, one line per currency, and names what is left out', async () => {
  const { container } = render(
    view({
      data: {
        ...response(2),
        data: [
          {
            ...row,
            slug: 'all',
            name: 'All programs',
            awardedTotals: {
              totals: [
                { ticker: 'ADA', amount: '1500.5' },
                { ticker: 'USD', amount: '184000' },
                { ticker: 'USDM', amount: '791390.75' },
              ],
              missing: ['catalyst'],
            },
          },
          {
            ...row,
            slug: 'nothing',
            name: 'No award',
            awardedTotals: { totals: [], missing: ['unpublished'] },
          },
        ],
      },
    }),
  );
  const [all, nothing] = screen.getAllByRole('article');
  const lines = [...all.querySelectorAll('[data-awarded-totals] li')].map(
    (line) => line.textContent,
  );
  expect(lines[0]).toMatch(/^₳/);
  expect(lines.slice(1)).toEqual(['$184,000', '791,390.75\u00a0USDM']);
  expect(all).toHaveTextContent(
    'Project Catalyst amounts are not included right now.',
  );
  expect(nothing).toHaveTextContent('Not published');
  expect(nothing).toHaveTextContent('Some awards have no published amount.');
  await expectNoAxeViolations(container);
});
