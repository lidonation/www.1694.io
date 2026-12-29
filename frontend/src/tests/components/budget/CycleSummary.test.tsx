import { render, screen, within, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, test, expect, vi } from 'vitest';
import {
  CycleSummaryCards,
  CycleSummaryRegion,
} from '@/components/budget/CycleSummary';
import axiosInstance from '@/services/axiosInstance';
import messages from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';

vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
vi.mock('@/hooks/usePreferences', () => ({
  usePreferences: () => ({
    preferences: { adaAmounts: 'short', dates: 'date' },
  }),
}));
import {
  closed,
  lump,
  open,
  returns,
  source,
  unpublished,
} from '@/tests/fixtures/cycleSummary';
import { wholeText } from '@/tests/utils/wholeText';
function wrap(
  ui: React.ReactNode,
  theme = 'light',
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return (
    <NextIntlClientProvider
      locale="en"
      messages={messages}
      now={new Date('2026-12-02T00:00:00Z')}
      timeZone="UTC"
    >
      <QueryClientProvider client={client}>
        <div data-theme={theme}>{ui}</div>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}
const context = {
  groupName: 'Cardano Builder DAO',
  cycleLabel: 'Round 1',
  steps: [{ key: 'community-poll', label: 'Community decision' }],
};
describe('cycle summary #379', () => {
  test.each([
    [closed, 'Reached the chain', 'Lump sum received'],
    [lump, 'Lump sum received', 'Reached the chain'],
    [open, 'Proposals submitted', 'Lump sum received'],
  ] as const)('renders only the API set $1', (data, present, absent) => {
    const { container } = render(
      wrap(<CycleSummaryCards data={data} {...context} />),
    );
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(4);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Cycle summary' }),
    ).toHaveClass('sr-only');
    expect(screen.getByRole('heading', { name: present })).toBeVisible();
    expect(screen.queryByRole('heading', { name: absent })).toBeNull();
    expect(container.textContent).not.toContain('—');
  });
  test('retains measured zero and scan scope, uses shared source difference and round labels', () => {
    render(wrap(<CycleSummaryCards data={lump} {...context} />));
    expect(
      screen.getByRole('heading', { name: 'Distributed in Round 1' }),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Awards made in Round 1' }),
    ).toBeVisible();
    expect(
      screen.getByText(wholeText('The two differ by ₳ 1.00.')),
    ).toBeVisible();
    const distributed = screen
      .getByRole('heading', { name: 'Distributed in Round 1' })
      .closest('article')!;
    const figures = within(distributed).getAllByRole('figure');
    expect(figures[0]).toHaveAccessibleName(/On chain/);
    expect(figures[0].querySelector('.type-title-lg')).not.toBeNull();
    expect(figures[1].querySelector('.type-title-md')).not.toBeNull();
    expect(
      within(
        screen
          .getByRole('heading', { name: 'Lump sum received' })
          .closest('article')!,
      ).getByText('No figure from the group'),
    ).toBeVisible();
    const returned = screen
      .getByRole('heading', { name: 'Returned to treasury' })
      .closest('article')!;
    expect(returned).toHaveTextContent('₳ 0.00');
    expect(returned).toHaveTextContent(returns.value.scanned);
    expect(screen.getByText(/DReps.*80/)).toBeVisible();
    expect(screen.queryByText(/SPOs/)).toBeNull();
  });
  test('never invents a number for unpublished and unimported figures', () => {
    const data = structuredClone(lump);
    data.cards.distribution.distributed = unpublished;
    data.bySource = [];
    render(wrap(<CycleSummaryCards data={data} {...context} />));
    const card = screen
      .getByRole('heading', { name: 'Distributed in Round 1' })
      .closest('article')!;
    expect(within(card).getByText('Not published')).toBeVisible();
    expect(card.textContent).not.toContain('₳ 0');
    expect(card.textContent).not.toContain('—');
  });
  test('has four skeletons, then four explicit failures without stale values', () => {
    const { container, rerender } = render(
      wrap(<CycleSummaryCards loading {...context} />),
    );
    expect(container.querySelectorAll('[data-skeleton]')).toHaveLength(4);
    rerender(wrap(<CycleSummaryCards data={closed} error {...context} />));
    expect(screen.getAllByText('—')).toHaveLength(4);
    expect(screen.getAllByText('The figure could not be loaded.')).toHaveLength(
      4,
    );
    expect(container.textContent).not.toContain('270,530');
  });
  test('uses the group step label and ordered textual bar legends', () => {
    render(wrap(<CycleSummaryCards data={open} {...context} />));
    expect(screen.getByText('Community decision')).toBeVisible();
    expect(screen.queryByText('community-poll')).toBeNull();
    expect(screen.getByText(/Time left/)).toBeVisible();
  });
  test('request key and transport ignore all list filters, refetch only on cycle changes', async () => {
    const get = vi.mocked(axiosInstance.get);
    get.mockReset();
    const next = structuredClone(closed);
    next.cycle = '2026';
    next.cards.reachedChain.linked = {
      state: 'measured',
      source,
      value: 40,
    };
    get.mockImplementation(async (url) => {
      if (String(url).includes('cardano-builder-dao')) return { data: lump };
      if (String(url).includes('/2026/')) return { data: next };
      return { data: closed };
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const view = (search: string, cycle = '2025') =>
      wrap(
        <>
          <span>{search}</span>
          <CycleSummaryRegion group="intersect" cycle={cycle} {...context} />
        </>,
        'light',
        client,
      );
    const { rerender } = render(view(''));
    await screen.findByRole('heading', { name: 'Reached the chain' });
    rerender(view('search=hello&onchain=linked&categories=core&page=2'));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    expect(get.mock.calls[0][0]).toBe(
      '/funding-groups/intersect/cycles/2025/summary',
    );
    expect(get.mock.calls[0][1]).not.toHaveProperty('params');
    rerender(view('search=other', '2026'));
    await screen.findByText('40');
    expect(screen.queryByText('39')).toBeNull();
    expect(get).toHaveBeenCalledTimes(2);
    rerender(
      wrap(
        <CycleSummaryRegion
          group="cardano-builder-dao"
          cycle="round-1"
          {...context}
        />,
        'light',
        client,
      ),
    );
    await screen.findByRole('heading', { name: 'Lump sum received' });
    expect(
      screen.queryByRole('heading', { name: 'Reached the chain' }),
    ).toBeNull();
    expect(get).toHaveBeenCalledTimes(3);
  });
  test.each(['light', 'dark'])(
    'has no axe violations in %s for every set',
    async (theme) => {
      for (const data of [closed, lump, open]) {
        const { container, unmount } = render(
          wrap(<CycleSummaryCards data={data} {...context} />, theme),
        );
        await expectNoAxeViolations(container);
        unmount();
      }
    },
  );
});

test('partial source failure removes the affected card figure and bar, not other cards', () => {
  const data = structuredClone(closed);
  data.cards.awardedAndDistributed.distribution = {
    state: 'failed',
    source: null,
    reason: 'Source unavailable',
  };
  render(wrap(<CycleSummaryCards data={data} {...context} />));
  const card = screen
    .getByRole('heading', { name: 'Awarded and distributed' })
    .closest('article')!;
  expect(card).toHaveTextContent('The figure could not be loaded.');
  expect(card.textContent).not.toContain('215,560');
  expect(card.querySelector('[data-bar-part]')).toBeNull();
  expect(screen.getByText('39')).toBeVisible();
});
test('closed distribution bar and its legend have the same order, including zero parts', () => {
  const { container } = render(
    wrap(<CycleSummaryCards data={closed} {...context} />),
  );
  const card = screen
    .getByRole('heading', { name: 'Awarded and distributed' })
    .closest('article')!;
  expect(
    [...card.querySelectorAll('[data-bar-part]')].map((e) =>
      e.getAttribute('data-bar-part'),
    ),
  ).toEqual(['paid', 'scheduled', 'paused', 'cancelled', 'unmatched']);
  const labels = within(card)
    .getAllByRole('listitem')
    .map((e) => e.textContent?.split(':')[0]);
  expect(labels).toEqual([
    'Paid',
    'Scheduled',
    'Paused',
    'Cancelled',
    'In no matched contract',
  ]);
  expect(container.textContent?.replace(/\s/g, ' ')).toContain(
    '₳ 270,530,000.00',
  );
  expect(container.textContent).not.toMatch(/[0-9]M/);
});
test('a failed refresh hides cached data rather than rendering stale figures', async () => {
  const get = vi.mocked(axiosInstance.get);
  get.mockReset();
  get
    .mockResolvedValueOnce({ data: closed })
    .mockRejectedValue(new Error('offline'));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: 3 } },
  });
  render(
    wrap(
      <CycleSummaryRegion group="intersect" cycle="2025" {...context} />,
      'light',
      client,
    ),
  );
  await screen.findByText('39');
  await client.invalidateQueries({ queryKey: ['cycle-summary-cards'] });
  await waitFor(() =>
    expect(screen.getAllByText('The figure could not be loaded.')).toHaveLength(
      4,
    ),
  );
  expect(screen.queryByText('39')).toBeNull();
});

test('loads the open cycle own step list without search or filters', async () => {
  const get = vi.mocked(axiosInstance.get);
  get.mockReset();
  get.mockImplementation(async (url) => ({
    data: String(url).endsWith('/summary')
      ? open
      : {
          cycle: {
            steps: [
              {
                key: 'community-poll',
                label: 'The group’s published poll step',
              },
            ],
          },
        },
  }));
  render(
    wrap(
      <CycleSummaryRegion
        group="intersect"
        cycle="open"
        groupName="Intersect"
      />,
    ),
  );
  expect(
    await screen.findByText('The group’s published poll step'),
  ).toBeVisible();
  expect(get.mock.calls.map(([url]) => url)).toEqual([
    '/funding-groups/intersect/cycles/open/summary',
    '/funding-groups/intersect/cycles/open',
  ]);
  expect(screen.queryByText('community-poll')).toBeNull();
});
test('retains the group report even when the chain figure is not imported', () => {
  const data = structuredClone(lump);
  data.cards.distribution.distributed = {
    state: 'not imported',
    source: null,
    reason: 'Chain scan pending',
  };
  render(wrap(<CycleSummaryCards data={data} {...context} />));
  const card = screen
    .getByRole('heading', { name: 'Distributed in Round 1' })
    .closest('article')!;
  expect(card).toHaveTextContent('Not imported');
  expect(card).toHaveTextContent("DAO's own report");
  expect(card.textContent?.replace(/\s/g, ' ')).toContain('₳ 5,541,337.00');
  expect(card.textContent).not.toContain('₳ 0');
});

test('Amaru keeps the known awarded amount while paid out is not published', () => {
  const data = structuredClone(closed);
  data.cards.awardedAndDistributed.paid = unpublished;
  data.cards.awardedAndDistributed.distribution = unpublished;
  render(wrap(<CycleSummaryCards data={data} {...context} />));
  const card = screen
    .getByRole('heading', { name: 'Awarded and distributed' })
    .closest('article')!;
  expect(card.textContent?.replace(/\s/g, ' ')).toContain(
    '₳ 270,530,000.00 awarded.',
  );
  expect(within(card).getByText('Not published')).toBeVisible();
  expect(card.textContent).not.toContain('215,560');
});

test('request-limit legend names amounts, and an over-limit request does not draw a false remainder', () => {
  const { rerender } = render(
    wrap(<CycleSummaryCards data={open} {...context} />),
  );
  let card = screen
    .getByRole('heading', { name: 'Requested against the limit in force' })
    .closest('article')!;
  expect(within(card).getAllByRole('listitem')[0]).toHaveTextContent(
    'Ada requested:',
  );
  const over = structuredClone(open);
  if ('value' in over.cards.requestLimit.limit)
    over.cards.requestLimit.limit.value = '1000000';
  rerender(wrap(<CycleSummaryCards data={over} {...context} />));
  card = screen
    .getByRole('heading', { name: 'Requested against the limit in force' })
    .closest('article')!;
  expect(card).toHaveTextContent(
    'Requested amount exceeds the limit in force.',
  );
  expect(card.querySelector('[data-bar-part]')).toBeNull();
});
test('a failed step-label read fails only the step card, not the three valid figures', async () => {
  const get = vi.mocked(axiosInstance.get);
  get.mockReset();
  get.mockImplementation(async (url) => {
    if (String(url).endsWith('/summary')) return { data: open };
    throw new Error('offline');
  });
  render(
    wrap(
      <CycleSummaryRegion
        group="intersect"
        cycle="open"
        groupName="Intersect"
      />,
    ),
  );
  await waitFor(() =>
    expect(screen.getAllByText('The figure could not be loaded.')).toHaveLength(
      1,
    ),
  );
  const step = screen
    .getByRole('heading', { name: 'Step now' })
    .closest('article')!;
  expect(step).toHaveTextContent('The figure could not be loaded.');
  const submissions = screen
    .getByRole('heading', { name: 'Proposals submitted' })
    .closest('article')!;
  expect(submissions).toHaveTextContent('25');
});

test('a singular summary metric opens its entity profile without attributing another metric', () => {
  const data = structuredClone(lump);
  data.cards.distribution.distributed = unpublished;
  data.cards.returnedToTreasury = unpublished;
  data.bySource = [];
  render(
    wrap(
      <CycleSummaryCards
        data={data}
        {...context}
        figureEntities={{
          distributed_ada: {
            slug: 'kijani-labs',
            name: 'Kijani Labs',
            status: 'unclaimed',
          },
        }}
      />,
    ),
  );
  const card = screen
    .getByRole('heading', { name: 'Distributed in Round 1' })
    .closest('article')!;
  // Another round spends the same lump sum, so one round cannot show what is left.
  expect(within(card).queryByText(/^Remaining/)).toBeNull();
  expect(
    within(card).getByRole('link', { name: 'View profile of Kijani Labs' }),
  ).toHaveAttribute('href', '/en/cardano-treasury-funded-entities/kijani-labs');
  const other = screen
    .getByRole('heading', { name: 'Returned to treasury' })
    .closest('article')!;
  expect(
    within(other).queryByRole('link', { name: 'View profile of Kijani Labs' }),
  ).toBeNull();
  expect(
    within(other).getByRole('link', { name: "Link the organisation's wallet" }),
  ).toBeVisible();
});
