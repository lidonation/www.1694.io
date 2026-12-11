import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderUi } from './ui/helpers';
import { TimelineFeed } from '@/components/timeline/TimelineFeed';
import { timelineFixturePage } from '../fixtures/timeline';

const state = vi.hoisted(() => ({
  result: {} as Record<string, unknown>,
  query: {} as Record<string, unknown>,
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('@/hooks/useGetDRepTimelineQuery', () => ({
  useGetDRepTimelineQuery: () => ({ ...state.result, query: state.query }),
}));
vi.mock('@/components/timeline/TimelineSideColumn', () => ({
  TimelineSideColumn: ({ visible }: { visible: boolean }) =>
    visible ? <aside>Figures</aside> : null,
}));
vi.mock('@/components/timeline/TimelineEntry', () => ({
  TimelineEntry: ({ entry }: { entry: { id: string } }) => <p>{entry.id}</p>,
}));

beforeEach(() => {
  const page = timelineFixturePage();
  state.result = { epochs: page.epochs, firstPage: page, isInitialLoad: false };
  state.query = {
    data: { pages: [page] },
    isFetching: false,
    isError: false,
    hasNextPage: true,
    hasPreviousPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn().mockResolvedValue({ isError: false }),
  };
});
test('loading reserves list-shaped placeholders without a side column', () => {
  state.result = { epochs: [], isInitialLoad: true };
  state.query.data = undefined;
  const { container } = renderUi(<TimelineFeed drepId="test" />);
  expect(container.querySelector('[data-skeleton]')).not.toBeNull();
  expect(screen.queryByRole('complementary')).toBeNull();
  expect(screen.getByRole('group', { name: 'Show' })).toBeVisible();
});
test('settled first failure replaces loading and retries in the tab', () => {
  state.result = { epochs: [], isInitialLoad: false };
  state.query.isError = true;
  state.query.data = undefined;
  const { container } = renderUi(<TimelineFeed drepId="test" />);
  expect(
    screen.getByRole('heading', { name: 'The timeline could not be loaded.' }),
  ).toBeVisible();
  expect(container.querySelector('[data-skeleton]')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(state.query.refetch).toHaveBeenCalledOnce();
  expect(screen.queryByRole('complementary')).toBeNull();
});
test.each([false, true])(
  'API counts distinguish empty epoch groups from unmatched activity (%s)',
  (hasActivity) => {
    const page = {
      ...timelineFixturePage(),
      hasActivity,
      matchingEventCount: 0,
      epochs: [{ epochNo: 594, items: [] }],
    };
    state.result = {
      epochs: page.epochs,
      firstPage: page,
      isInitialLoad: false,
    };
    state.query.data = { pages: [page] };
    renderUi(<TimelineFeed drepId="test" />);
    expect(
      screen.getByRole('heading', {
        name: hasActivity
          ? 'Nothing matches these filters.'
          : 'No activity yet.',
      }),
    ).toBeVisible();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(
      screen.queryByText('Older activity loads as you scroll.'),
    ).toBeNull();
    if (hasActivity)
      expect(
        screen.getByRole('button', { name: 'Show all activity' }),
      ).toBeVisible();
  },
);
test('older failure retains entries and retries only that direction', () => {
  state.query.isError = true;
  state.query.isFetchNextPageError = true;
  renderUi(<TimelineFeed drepId="test" />);
  expect(screen.getByText('vote-594')).toBeVisible();
  expect(screen.getByText('Older activity could not be loaded.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(state.query.fetchNextPage).toHaveBeenCalledOnce();
  expect(state.query.refetch).not.toHaveBeenCalled();
});
test('stale data keeps content and check again refetches the list', async () => {
  const page = { ...timelineFixturePage(), updatedAt: '2000-01-01T00:00:00Z' };
  state.result = { epochs: page.epochs, firstPage: page, isInitialLoad: false };
  renderUi(<TimelineFeed drepId="test" />);
  expect(
    await screen.findByText('This timeline may be out of date.'),
  ).toBeVisible();
  expect(screen.getByText('vote-594')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(state.query.refetch).toHaveBeenCalledOnce();
});
test('missing action titles produce one warning, not a completeness claim or a warning for unknown delegation targets', () => {
  const page = timelineFixturePage();
  const items = [
    { id: 'a', type: 'voting_activity' },
    { id: 'b', type: 'voting_activity' },
    { id: 'd', type: 'delegation', from: { kind: 'unknown' as const } },
  ];
  state.result = {
    epochs: [{ epochNo: 594, items }],
    firstPage: page,
    isInitialLoad: false,
  };
  renderUi(<TimelineFeed drepId="test" />);
  expect(screen.getAllByText('Details missing')).toHaveLength(1);
  expect(screen.queryByText(/events themselves are complete/i)).toBeNull();
});

test('an invalid opening cursor offers Back to latest without pretending to load that range', () => {
  state.result = { epochs: [], isInitialLoad: false };
  state.query.isError = true;
  state.query.data = undefined;
  renderUi(
    <TimelineFeed drepId="test" opening={{ requested: 'unreadable' }} />,
  );
  expect(screen.getByRole('button', { name: 'Back to latest' })).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'The timeline could not be loaded.' }),
  ).toBeVisible();
});
test('the DRep timeline loads on scroll without pause or skip-to-footer controls', () => {
  renderUi(<TimelineFeed drepId="test" />);
  expect(screen.getByText('vote-594')).toBeVisible();
  expect(screen.queryByRole('button', { name: /pause|resume/i })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Skip to footer' })).toBeNull();
});
