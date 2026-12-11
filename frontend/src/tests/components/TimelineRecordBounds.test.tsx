import { expect, test, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderUi } from './ui/helpers';
import { TimelineFeed } from '@/components/timeline/TimelineFeed';
import type { DRepTimelinePage } from '../../../types/drep-timeline';
const state = vi.hoisted(() => ({
  page: undefined as DRepTimelinePage | undefined,
  category: '',
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(state.category),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('@/components/timeline/TimelineSideColumn', () => ({
  TimelineSideColumn: () => null,
}));
vi.mock('@/hooks/useGetDRepTimelineQuery', () => ({
  useGetDRepTimelineQuery: () => ({
    epochs: state.page!.epochs,
    firstPage: state.page,
    isInitialLoad: false,
    query: {
      data: { pages: [state.page] },
      isFetching: false,
      isError: false,
      hasNextPage: false,
      hasPreviousPage: false,
      refetch: vi.fn(),
    },
  }),
}));

test('API earliest-activity bounds replace registration wording when registration is unknown', () => {
  state.category = '';
  state.page = {
    epochs: [{ epochNo: 508, items: [{ id: 'claim', type: 'profile_claim' }] }],
    firstEpoch: 508,
    lastEpoch: 508,
    nextCursor: null,
    prevCursor: null,
    registrationEpoch: null,
    recordStartEpoch: 508,
    hasActivity: true,
    matchingEventCount: 1,
    chainEpoch: 594,
  };
  renderUi(<TimelineFeed drepId="drep-test" />);
  expect(
    screen.getByText(
      'Start of the record. The earliest activity on record is in epoch 508.',
    ),
  ).toBeVisible();
  expect(
    screen.getByText(
      'Showing epochs 508 to 508. Each load adds whole epochs, at least 20 events at a time.',
    ),
  ).toBeVisible();
});
test('known unplaced votes remain explained even when no timed event matches the Votes filter', () => {
  state.category = 'category=va';
  state.page = {
    epochs: [],
    firstEpoch: 594,
    lastEpoch: 508,
    nextCursor: null,
    prevCursor: null,
    registrationEpoch: null,
    recordStartEpoch: 508,
    hasActivity: true,
    matchingEventCount: 0,
    chainEpoch: 594,
    completeness: { unplacedVoteCount: 3 },
  };
  renderUi(<TimelineFeed drepId="drep-test" />);
  expect(screen.getByText('Nothing matches these filters.')).toBeVisible();
  expect(screen.getByText(/3 votes have no recorded time/)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Votes tab' })).toHaveAttribute(
    'href',
    '/dreps/drep-test/votes',
  );
});
