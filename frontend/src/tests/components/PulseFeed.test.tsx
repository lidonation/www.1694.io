import { renderToString } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PulseFeed } from '@/components/pulse/PulseFeed';
import type { ActivityItem, ActivityPage } from '../../../types/activity';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
const s = vi.hoisted(() => ({
  get: vi.fn(),
  figures: vi.fn(),
  params: new URLSearchParams(),
}));
vi.mock('@/services/requests/getPulseFigures', async (original) => ({
  ...(await original<typeof import('@/services/requests/getPulseFigures')>()),
  getPulseFigures: s.figures,
}));
const epochFigures = {
  epoch: 594,
  sourceUpdatedAt: '2026-12-01T10:00:00Z',
  votes: { total: 12, yes: 8, no: 2, abstain: 2 },
  delegations: { count: 20, dreps: 7, lovelace: '4000003047640000' },
  notes: { count: 4, dreps: 4 },
};
vi.mock('@/services/requests/getPulse', () => ({ getPulse: s.get }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => s.params,
  usePathname: () => '/en/cardano-governance-pulse',
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
const row = (
  id: string,
  epoch: number | null = 594,
  extra = {},
): ActivityItem => ({
  id,
  time: String(1000 + Number(id.replace(/\D/g, '') || 0)),
  kind: 'note',
  cursor: `cursor-${id}`,
  timestamp: '2026-12-01T10:00:00Z',
  epoch,
  drep: { id: 'drep1alice', name: 'Ada Lovelace' },
  title: `Note ${id}`,
  preview: 'A governance note.',
  ...extra,
});
const page = (items: ActivityItem[], extra = {}): ActivityPage => ({
  items,
  nextCursor: null,
  prevCursor: null,
  headCursor: 'head',
  relocated: false,
  count: items.length,
  updatedGroups: [],
  chainEpoch: 594,
  epochs: [
    {
      epoch: 594,
      start: '2026-11-30T00:00:00Z',
      end: '2026-12-05T00:00:00Z',
      count: 123,
    },
  ],
  ...extra,
});
const show = (p: ActivityPage, at?: string) =>
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <main>
        <PulseFeed opening={{ page: p, at, updatedAt: Date.now() }} />
      </main>
      <footer>Footer</footer>
    </QueryClientProvider>,
  );
beforeEach(() => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) =>
    window.setTimeout(() => callback(performance.now()), 0),
  );
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) =>
    window.clearTimeout(id),
  );
  vi.clearAllMocks();
  s.get.mockReset();
  s.figures.mockReset().mockResolvedValue(epochFigures);
  s.params = new URLSearchParams();
  history.replaceState(null, '', '/en/cardano-governance-pulse');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
test('builds labelled per-epoch feeds and articles with whole counts, DRep identity, time, groups and gaps', async () => {
  const { container } = show(
    page([
      row('1'),
      row('2'),
      row('3', 591),
      row('4', 591, {
        kind: 'delegation_group',
        count: 14,
        day: '2026-12-01',
        amountAda: '2800.125',
      }),
    ]),
  );
  expect(
    screen.getByRole('heading', { level: 1, name: 'Governance Pulse' }),
  ).toBeVisible();
  expect(screen.getAllByRole('feed')).toHaveLength(2);
  expect(screen.getByText('123 events')).toBeVisible();
  expect(screen.getAllByText('Current epoch')).toHaveLength(1);
  expect(
    within(screen.getByRole('feed', { name: 'Epoch 594' })).getAllByRole(
      'article',
    ),
  ).toHaveLength(2);
  expect(container.querySelector('[data-entry-id="note:1"]')).toHaveAttribute(
    'aria-setsize',
    '123',
  );
  expect(screen.getByText('14 small delegations')).toBeVisible();
  expect(screen.getByText('No activity in epochs 592 to 593.')).toBeVisible();
  expect(screen.getAllByText('Ada Lovelace')).toHaveLength(3);
  expect(screen.getByRole('link', { name: 'Epoch 594' })).toHaveAttribute(
    'href',
    expect.stringContaining('at=cursor-1'),
  );
  await expectNoAxeViolations(container);
});
test('opening at a position focuses that article, preserves Back history and exposes back to latest', () => {
  show(page([row('2')], { prevCursor: 'up' }), 'cursor-2');
  expect(document.activeElement).toHaveAttribute('data-entry-id', 'note:2');
  expect(document.activeElement).not.toHaveAttribute('aria-posinset');
  expect(
    screen.getAllByRole('button', { name: 'Back to latest ↑' }),
  ).toHaveLength(2);
});
test('live bar keeps Pause before the link-styled Skip control', () => {
  const { container } = show(page([row('1')]));
  const bar = container.querySelector('.pulse-bar')!;
  const buttons = within(bar as HTMLElement).getAllByRole('button');
  expect(buttons.map((button) => button.textContent)).toEqual([
    'Pause updates',
    'Skip the feed',
  ]);
  expect(buttons[1]).toHaveClass('pulse-skip');
});
test('Pause precedes the feed, Skip pauses and focuses the reachable footer', () => {
  const { container } = show(page([row('1')], { nextCursor: 'down' }));
  expect(screen.getByText('Live').closest('[data-live="true"]')).toBeVisible();
  expect(container.querySelector('.home-live-dot')).toHaveAttribute(
    'aria-hidden',
    'true',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Pause updates' }));
  expect(screen.getByText('Paused')).toBeVisible();
  expect(container.querySelector('[data-live="true"]')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Skip the feed' }));
  expect(document.activeElement?.tagName).toBe('FOOTER');
  expect(screen.getByRole('button', { name: 'Resume updates' })).toBeVisible();
});
test('failed older load keeps the feed and Try again recovers', async () => {
  s.get
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(page([row('0', 593)]));
  show(page([row('1')], { nextCursor: 'down' }));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Load older events' }));
  });
  expect(screen.getByText('Could not load older events.')).toBeVisible();
  expect(screen.getByText('Note 1')).toBeVisible();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  });
  expect(screen.getByText('Note 0')).toBeVisible();
});

test('agent can pause updates through the canonical named UI SDK control', async () => {
  show(page([row('1')]));
  const agent = createAgent();
  const result = await agent.act({
    steps: [{ ref: 'Pause updates', action: 'press' }],
  });
  expect(result.ok).toBe(true);
  expect(screen.getByText('Paused')).toBeVisible();
});

test('first new-epoch arrival moves Current epoch and announces it once without moving focus', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  s.get.mockResolvedValue(
    page([row('2', 595)], {
      chainEpoch: 595,
      epochs: [
        {
          epoch: 595,
          start: '2026-12-05T00:00:00Z',
          end: '2026-12-10T00:00:00Z',
          count: 1,
        },
      ],
    }),
  );
  const { container } = show(page([row('1')]));
  const original = container.querySelector<HTMLElement>(
    '[data-entry-id="note:1"]',
  )!;
  original.focus();
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000);
  });
  expect(document.activeElement).toBe(original);
  expect(scroll).toHaveBeenCalledExactlyOnceWith({
    block: 'start',
    behavior: 'smooth',
  });
  const newest = container.querySelector('[data-pulse-cursor="cursor-2"]');
  expect(scroll.mock.instances[0]).toBe(newest);
  expect(newest).toHaveAttribute('data-fresh');
  expect(original.closest('[data-pulse-cursor]')).not.toHaveAttribute(
    'data-fresh',
  );
  expect(
    within(screen.getByText('Current epoch').closest('section')!).getByRole(
      'heading',
      { name: 'Epoch 595' },
    ),
  ).toBeVisible();
  expect(screen.getAllByRole('status')[0]).toHaveTextContent(
    'Epoch 595 has begun.',
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000);
  });
  expect(screen.getAllByRole('heading', { name: 'Epoch 595' })).toHaveLength(1);
  expect(scroll).toHaveBeenCalledTimes(1);
});
test('held events do not scroll; showing them targets the newest event and respects reduced motion', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const media = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...media(query),
    matches: query === '(prefers-reduced-motion: reduce)',
  }));
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
  s.get.mockResolvedValue(page([row('2')]));
  const { container } = show(page([row('1')]));
  fireEvent.click(screen.getByRole('button', { name: 'Pause updates' }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000);
  });
  expect(scroll).not.toHaveBeenCalled();
  expect(screen.queryByText('Note 2')).not.toBeInTheDocument();
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name: /1 new event/i })[0]);
  });
  expect(scroll).toHaveBeenCalledExactlyOnceWith({
    block: 'start',
    behavior: 'instant',
  });
  expect(scroll.mock.instances[0]).toBe(
    container.querySelector('[data-pulse-cursor="cursor-2"]'),
  );
});
test('repeated head failure retains the list, marks stale, suppresses Current epoch and Refresh recovers', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  s.get.mockRejectedValue(new Error('offline'));
  show(page([row('1')]));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(45000);
  });
  expect(screen.getByText('Note 1')).toBeVisible();
  expect(screen.queryByText('Current epoch')).toBeNull();
  expect(screen.getByText('Live updates unavailable')).toBeVisible();
  s.get.mockResolvedValue(page([]));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  });
  expect(screen.getByText('Current epoch')).toBeVisible();
  expect(screen.getByText('Live')).toBeVisible();
});
test('unknown epoch links never claim epoch zero', () => {
  show(page([row('1', null)]));
  expect(screen.getByRole('link', { name: 'Epoch unavailable' })).toBeVisible();
  expect(screen.queryByText('Epoch 0')).toBeNull();
});

test('an epoch link restores its loaded entry in place, rather than reusing a stale same-route server seed', () => {
  const { container } = show(page([row('1'), row('2', 593)]));
  const length = history.length;
  fireEvent.click(screen.getByRole('link', { name: 'Epoch 593' }));
  expect(document.activeElement).toBe(
    container.querySelector('[data-entry-id="note:2"]'),
  );
  expect(location.search).toContain('at=cursor-2');
  expect(history.length).toBe(length);
});

test('an unavailable first read keeps a retryable failure and recovers to the honest empty state', async () => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) =>
    window.setTimeout(() => callback(performance.now()), 0),
  );
  s.get
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(page([]));
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <main>
        <PulseFeed />
      </main>
    </QueryClientProvider>,
  );
  expect(screen.getByText('Loading activity…')).toBeInTheDocument();
  expect(
    await screen.findByRole('heading', { name: 'Could not load activity' }),
  ).toBeVisible();
  expect(screen.getByText('Live updates unavailable')).toBeVisible();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  });
  expect(
    screen.getByRole('heading', { name: 'No activity yet' }),
  ).toBeVisible();
  expect(screen.queryByText('Could not load activity')).toBeNull();
});

test('an unseeded first read is not announced or highlighted as new arrivals', async () => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) =>
    window.setTimeout(() => callback(performance.now()), 0),
  );
  s.get.mockResolvedValueOnce(page([row('2'), row('1')]));
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <main>
        <PulseFeed />
      </main>
    </QueryClientProvider>,
  );
  expect(
    await screen.findByRole('heading', { name: 'Note 2' }),
  ).toBeInTheDocument();
  await act(async () => {});
  expect(screen.getAllByRole('status')[0]).toHaveTextContent('');
  expect(document.querySelector('[data-fresh]')).toBeNull();
});

test('Show changes replace URL state, discard the anchor, reset to latest and announce once', async () => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) =>
    window.setTimeout(() => callback(performance.now()), 0),
  );
  history.replaceState(
    { __NA: true },
    '',
    '/en/cardano-governance-pulse?at=old',
  );
  const replace = vi.spyOn(window.history, 'replaceState');
  s.get.mockResolvedValue(page([row('2')]));
  show(page([row('1')]));
  fireEvent.click(screen.getByRole('button', { name: 'Notes' }));
  expect(replace).toHaveBeenCalledWith(null, '', expect.any(URL));
  expect(new URL(location.href).searchParams.has('at')).toBe(false);
  expect(new URL(location.href).searchParams.get('category')).toBe('va,d,p,b');
  expect(screen.getAllByRole('status')[0]).toHaveTextContent(
    'Filters changed. Showing the newest matching events.',
  );
  expect(await screen.findByRole('heading', { name: 'Note 2' })).toBeVisible();
  expect(s.get).toHaveBeenCalledWith(
    expect.objectContaining({
      filters: { category: 'b,d,p,va' },
      at: undefined,
      cursor: undefined,
    }),
  );
  expect(screen.queryByRole('heading', { name: 'Note 1' })).toBeNull();
});
test('filtered empty Clear all removes every filter and anchor, focuses Votes, and never restores the old seed', async () => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) =>
    window.setTimeout(() => callback(performance.now()), 0),
  );
  s.params = new URLSearchParams('category=va');
  history.replaceState(
    null,
    '',
    '/en/cardano-governance-pulse?category=va&at=old',
  );
  s.get.mockResolvedValue(page([row('2')]));
  renderUi(
    <main>
      <PulseFeed filters={{ category: 'va' }} opening={{ page: page([]) }} />
    </main>,
  );
  expect(
    screen.getByRole('heading', { name: 'No activity matches these filters' }),
  ).toBeVisible();
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Clear all filters' }).at(-1)!,
  );
  expect(location.search).toBe('');
  expect(screen.getByRole('button', { name: 'Votes' })).toHaveFocus();
  expect(await screen.findByRole('heading', { name: 'Note 2' })).toBeVisible();
  expect(s.get).toHaveBeenCalledWith(
    expect.objectContaining({ filters: {}, at: undefined }),
  );
});

test('server HTML never claims the reader is already hydrated', () => {
  const html = renderToString(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <PulseFeed opening={{ page: page([row('1')]) }} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  expect(html).not.toContain('data-pulse-hydrated="true"');
});

test('figures update for held arrivals without moving or announcing the list, freeze while paused, and catch up on resume', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const { container } = show(page([row('1')], { prevCursor: 'up' }));
  await screen.findByRole('region', { name: 'Epoch 594 so far' });
  const original = container.querySelector('[data-entry-id="note:1"]');
  s.get.mockResolvedValue(
    page([row('2', 595)], { figures: { ...epochFigures, epoch: 595 } }),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000);
  });
  expect(
    screen.getByRole('region', { name: 'Epoch 595 so far' }),
  ).toBeVisible();
  expect(screen.queryByText('Note 2')).toBeNull();
  expect(container.querySelector('[data-entry-id="note:1"]')).toBe(original);
  expect(screen.getAllByRole('status')[0]).not.toHaveTextContent('595');
  fireEvent.click(screen.getByRole('button', { name: 'Pause updates' }));
  s.get.mockResolvedValue(
    page([], { figures: { ...epochFigures, epoch: 596 } }),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000);
  });
  expect(
    screen.getByRole('region', { name: 'Epoch 595 so far' }),
  ).toBeVisible();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Resume updates' }));
  });
  expect(
    screen.getByRole('region', { name: 'Epoch 596 so far' }),
  ).toBeVisible();
  expect(s.figures).toHaveBeenCalledTimes(1);
});
test('filter session changes preserve figures and make no extra figures request', async () => {
  show(page([row('1')]));
  await screen.findByRole('region', { name: 'Epoch 594 so far' });
  s.get.mockResolvedValue(page([]));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));
  });
  expect(
    screen.getByRole('region', { name: 'Epoch 594 so far' }),
  ).toBeVisible();
  expect(s.figures).toHaveBeenCalledTimes(1);
});

test('labels an old figures source As of even when the feed and polling are healthy', async () => {
  show(page([row('1')]));
  await screen.findByRole('region', { name: 'Epoch 594 so far' });
  expect(
    within(screen.getByRole('region', { name: 'Epoch 594 so far' })).getByText(
      'As of',
    ),
  ).toBeVisible();
  expect(screen.getByText('Live')).toBeVisible();
});
