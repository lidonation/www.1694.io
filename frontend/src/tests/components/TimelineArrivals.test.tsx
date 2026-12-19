import { beforeEach, expect, test, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { renderUi } from './ui/helpers';
import { TimelineFeed } from '@/components/timeline/TimelineFeed';
import { timelineFixturePage } from '../fixtures/timeline';

const state = vi.hoisted(() => ({
  result: {} as Record<string, unknown>,
  query: {} as Record<string, unknown>,
  category: null as string | null,
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () =>
    new URLSearchParams(state.category ? { category: state.category } : {}),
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
  TimelineSideColumn: () => null,
}));
vi.mock('@/components/timeline/TimelineEntry', () => ({
  TimelineEntry: ({
    entry,
    arrival,
  }: {
    entry: { id: string };
    arrival?: string;
  }) => (
    <button type="button" data-entry-id={entry.id} data-arrival={arrival}>
      {entry.id}
    </button>
  ),
}));

const note = {
  id: 'note-1',
  type: 'note',
  origin: '1694.io',
  timestamp: '2026-11-25T00:00:00Z',
};
const vote = {
  id: 'vote-1',
  type: 'voting_activity',
  origin: 'chain',
  timestamp: '2026-11-25T01:00:00Z',
};
const claim = {
  id: 'claim-1',
  type: 'profile_claim',
  origin: '1694.io',
  timestamp: '2026-11-24T23:00:00Z',
};
function show(items: object[], extra: Record<string, unknown> = {}) {
  const page = {
    ...timelineFixturePage(),
    hasActivity: true,
    matchingEventCount: items.length,
  };
  state.result = {
    epochs: [{ epochNo: 594, items }],
    firstPage: page,
    isInitialLoad: false,
    failedSources: [],
    pendingSources: [],
    ...extra,
  };
}
const feed = () => (
  <NextIntlClientProvider locale="en" messages={messages}>
    <TimelineFeed drepId="test" />
  </NextIntlClientProvider>
);
const arrival = (id: string) =>
  screen.getByText(id).getAttribute('data-arrival');

beforeEach(() => {
  state.category = null;
  state.query = {
    data: { pages: [timelineFixturePage()] },
    isFetching: false,
    hasNextPage: false,
    hasPreviousPage: false,
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
  };
});

test('the first entries are static; later arrivals slide in by source, and only once', () => {
  show([note], { pendingSources: ['chain'] });
  const { rerender } = renderUi(<TimelineFeed drepId="test" />);
  expect(arrival('note-1')).toBeNull();
  expect(screen.getByText('Loading On-chain activity…')).toBeVisible();
  show([vote, note]);
  rerender(feed());
  expect(arrival('vote-1')).toBe('chain');
  expect(arrival('note-1')).toBeNull();
  show([vote, note, claim]);
  rerender(feed());
  expect(arrival('claim-1')).toBe('site');
  expect(screen.queryByText('Loading On-chain activity…')).toBeNull();
  // Reading order follows time, not arrival order.
  expect(
    [...document.querySelectorAll('[data-entry-id]')].map((node) =>
      node.getAttribute('data-entry-id'),
    ),
  ).toEqual(['vote-1', 'note-1', 'claim-1']);
});

test('a refetch with the same entries, or a filter change, replays no motion and keeps focus', () => {
  show([note]);
  const { rerender } = renderUi(<TimelineFeed drepId="test" />);
  show([vote, note]);
  rerender(feed());
  const focused = screen.getByText('note-1');
  act(() => focused.focus());
  show([vote, note]);
  rerender(feed());
  expect(document.activeElement).toBe(focused);
  state.category = 'va';
  const other = { ...vote, id: 'vote-2' };
  show([vote, other]);
  rerender(feed());
  expect(arrival('vote-1')).toBeNull();
  expect(arrival('vote-2')).toBeNull();
});

test('a failed source is announced with a retry and never presented as empty history', () => {
  show([note], { failedSources: ['chain'] });
  renderUi(<TimelineFeed drepId="test" />);
  expect(
    screen.getAllByText('On-chain activity could not be loaded.')[0],
  ).toBeVisible();
  expect(screen.getByText('note-1')).toBeVisible();
  expect(screen.queryByText('No activity yet.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(state.query.refetch).toHaveBeenCalledOnce();
});

test('unknown activity while a source is pending shows neither entries nor an empty state', () => {
  const page = {
    ...timelineFixturePage(),
    hasActivity: undefined,
    matchingEventCount: undefined,
  };
  state.result = {
    epochs: [],
    firstPage: page,
    isInitialLoad: false,
    failedSources: [],
    pendingSources: ['site'],
  };
  renderUi(<TimelineFeed drepId="test" />);
  expect(screen.queryByText('No activity yet.')).toBeNull();
  expect(screen.queryByText('Nothing matches these filters.')).toBeNull();
});

test('delegation changes say they are unavailable when the Delegations filter asks for them', () => {
  state.category = 'd';
  show([], {
    firstPage: {
      ...timelineFixturePage(),
      hasActivity: true,
      matchingEventCount: 0,
      completeness: { delegations: { state: 'unavailable' } },
    },
  });
  renderUi(<TimelineFeed drepId="test" />);
  expect(
    screen.getByText(
      'Delegation changes are not shown: no verified on-chain history of them is available yet.',
    ),
  ).toBeVisible();
  expect(screen.queryByText('Nothing matches these filters.')).toBeNull();
  expect(screen.queryByText('No activity yet.')).toBeNull();
});

test.each([
  [
    { state: 'behind', throughEpoch: 606 },
    'Delegation changes after epoch 606 are not shown yet: the verified on-chain history only reaches that epoch.',
  ],
  [
    { state: 'partial', fromEpoch: 580 },
    'Delegation changes before epoch 580 are not shown: this DRep has more history than one Timeline read allows.',
  ],
  [
    { state: 'behind', throughEpoch: 606, fromEpoch: 580 },
    'Delegation changes before epoch 580 are not shown: this DRep has more history than one Timeline read allows.',
  ],
])(
  'verified delegations note only the epochs past their edge',
  (delegations, text) => {
    state.category = 'd';
    show([vote], {
      firstPage: {
        ...timelineFixturePage(),
        hasActivity: true,
        matchingEventCount: 1,
        completeness: { delegations },
      },
    });
    renderUi(<TimelineFeed drepId="test" />);
    expect(screen.getByText(text)).toBeVisible();
    expect(
      screen.queryByText(
        'Delegation changes are not shown: no verified on-chain history of them is available yet.',
      ),
    ).toBeNull();
  },
);

test('fully verified delegations add no note', () => {
  state.category = 'd';
  show([vote], {
    firstPage: {
      ...timelineFixturePage(),
      hasActivity: true,
      matchingEventCount: 1,
      completeness: { delegations: { state: 'available' } },
    },
  });
  renderUi(<TimelineFeed drepId="test" />);
  expect(screen.queryByText(/Delegation changes/)).toBeNull();
});

test('says poll responses are missing when the gateway could not list them', () => {
  show([], {
    firstPage: {
      ...timelineFixturePage(),
      hasActivity: true,
      matchingEventCount: 0,
      completeness: { pollResponses: 'unavailable' },
    },
  });
  renderUi(<TimelineFeed drepId="test" />);
  expect(
    screen.getByText(
      'CIP-179 poll responses are not shown: they cannot be read for this DRep right now.',
    ),
  ).toBeVisible();
});

test('an automatic voting option with no readable delegations is not called inactive', () => {
  show([], {
    firstPage: {
      ...timelineFixturePage(),
      hasActivity: false,
      matchingEventCount: 0,
      completeness: { delegations: { state: 'unavailable' } },
    },
  });
  renderUi(<TimelineFeed drepId="drep_always_abstain" />);
  expect(
    screen.getByText(
      'Delegation changes are not shown: no verified on-chain history of them is available yet.',
    ),
  ).toBeVisible();
  expect(screen.queryByText('No activity yet.')).toBeNull();
});

test('motion is opt-in: arrivals animate only without a reduced-motion preference', () => {
  const css = readFileSync(
    resolve(__dirname, '../../components/timeline/timeline.css'),
    'utf8',
  );
  const motion = css.indexOf('@media (prefers-reduced-motion: no-preference)');
  expect(motion).toBeGreaterThanOrEqual(0);
  expect(css.indexOf('animation:')).toBeGreaterThan(motion);
  expect(css.slice(0, motion)).not.toContain('animation');
  expect(css).toMatch(
    /\[data-timeline-arrival='chain'\][^}]*timeline-arrive-chain/,
  );
  expect(css).toMatch(
    /timeline-arrive-chain \{\s*from \{[^}]*translate\(1\.5rem/,
  );
  expect(css).toMatch(
    /timeline-arrive-site \{\s*from \{[^}]*translate\(-1\.5rem/,
  );
});
