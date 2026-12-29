import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import {
  TimelineFiguresLayout,
  TimelineFiguresPanel,
} from '@/components/molecules/TimelineFiguresLayout';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
vi.mock('@/components/formatting/Money', () => ({
  Money: ({ lovelace }: { lovelace: string }) => (
    <span>{lovelaceAdaValue(lovelace)}</span>
  ),
}));
vi.mock('@/components/formatting/Values', () => ({
  DateValue: ({ value }: { value: string }) => <span>{value}</span>,
}));
vi.mock('@/components/ui/Button', async () => {
  const { Button } = await import('@ui-sdk/react/button');
  return { Button };
});
vi.mock('@/hooks/useGetDRepTimelineFiguresQuery', () => ({
  useGetDRepTimelineFiguresQuery: () => ({ isPending: true, refetch: vi.fn() }),
}));
const agent = createAgent();
test('a named, agent-operable figures-only retry leaves entries usable', async () => {
  const retry = vi.fn();
  const { rerender } = render(
    <>
      <a href="#entry">Existing entry</a>
      <TimelineFiguresPanel pending={false} error retry={retry} />
    </>,
  );
  expect(screen.getByText('The figures could not be loaded.')).toBeVisible();
  for (const control of agent
    .snapshot()
    .filter((c) => !c.offPage && c.component !== 'more'))
    expect(control.label).toBeTruthy();
  expect(agent.snapshot().some((c) => c.label === 'Try again')).toBe(true);
  await act(async () => {
    expect(
      (await agent.act({ steps: [{ ref: 'Try again', action: 'press' }] })).ok,
    ).toBe(true);
  });
  expect(retry).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('link', { name: 'Existing entry' })).toBeVisible();
  rerender(<TimelineFiguresPanel pending error={false} retry={retry} />);
  expect(screen.getByText('Loading figures…')).toBeVisible();
  expect(
    screen.queryByText('The figures could not be loaded.'),
  ).not.toBeInTheDocument();
});
test.each([
  { initialLoad: true, error: false, page: undefined },
  { initialLoad: false, error: true, page: undefined },
  {
    initialLoad: false,
    error: false,
    page: { hasActivity: false, matchingEventCount: 0 },
  },
  {
    initialLoad: false,
    error: false,
    page: { hasActivity: true, matchingEventCount: 0 },
  },
])(
  'no side column in first-load, whole-list-error, no-activity or no-match state %#',
  (state) => {
    render(
      <TimelineFiguresLayout
        id="drep"
        {...state}
        page={
          state.page
            ? { ...state.page, epochs: [], nextCursor: null, prevCursor: null }
            : undefined
        }
      >
        <p>List state</p>
      </TimelineFiguresLayout>,
    );
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.getByText('List state')).toBeVisible();
  },
);
test('reading disclosure remains operable while figures are pending', async () => {
  render(
    <TimelineFiguresLayout
      id="drep"
      initialLoad={false}
      error={false}
      page={{
        epochs: [],
        hasActivity: true,
        matchingEventCount: 1,
        nextCursor: null,
        prevCursor: null,
      }}
    >
      <p>Existing entry</p>
    </TimelineFiguresLayout>,
  );
  const trigger = screen.getByRole('button', { name: 'Reading this timeline' });
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(trigger);
  await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'true'));
  expect(screen.getByText(/Votes, delegations/)).toBeVisible();
  expect(screen.getByText('Loading figures…')).toBeVisible();
});

test.each([
  ['2000000000', '2000.000000'],
  ['-1', '-0.000001'],
  [null, 'Unavailable'],
])(
  'passes exact ADA, not raw lovelace, to the shared formatter for %s',
  (netLovelace, expected) => {
    render(
      <TimelineFiguresPanel
        pending={false}
        error={false}
        retry={vi.fn()}
        data={{
          summary: {
            delegationChanges: {
              joined: 1,
              left: 0,
              netLovelace,
              fromEpoch: 604,
              toEpoch: 609,
            },
          },
          network: 'preview',
          canonicalDrepId: 'drep',
          sourceRevision: '1',
          sourceUpdatedAt: null,
          epoch: 609,
          coverage: 'unknown',
        }}
      />,
    );
    if (netLovelace === null)
      expect(screen.getByText(/Net voting power:\s*Unavailable/)).toBeVisible();
    else expect(screen.getByText(expected)).toBeVisible();
  },
);
