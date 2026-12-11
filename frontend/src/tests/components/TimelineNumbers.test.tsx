import { expect, test } from 'vitest';
import { screen } from '@testing-library/react';
import { renderUi } from './ui/helpers';
import { TimelineNumbers } from '@/components/timeline/TimelineNumbers';
const summary = {
  votes: {
    total: 41,
    yes: 30,
    no: 6,
    abstain: 5,
    withRationale: 33,
    byEpoch: [
      { epoch: 589, count: 4 },
      { epoch: 594, count: 9 },
    ],
  },
  delegationChanges: {
    fromEpoch: 589,
    toEpoch: 594,
    joined: 14,
    left: 3,
    netLovelace: null,
  },
};
test('whole-record figures use supplied totals, preserve six epoch positions and expose all values as text', () => {
  const { container } = renderUi(<TimelineNumbers summary={summary} />);
  expect(screen.getByRole('heading', { name: 'Votes cast' })).toBeVisible();
  expect(screen.getByText('41')).toBeVisible();
  expect(screen.getByText('33 of 41')).toBeVisible();
  expect(container.querySelectorAll('ol > li')).toHaveLength(6);
  expect(container.querySelectorAll('ol > li')[1]).toHaveTextContent('0590');
  expect(container.querySelectorAll('ol > li')[5]).toHaveTextContent('9594');
  expect(screen.getByText(/Not available/)).toBeVisible();
  expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(12);
});
test('automatic-option figures contain only delegation changes even if votes were returned', () => {
  renderUi(<TimelineNumbers summary={summary} automatic />);
  expect(screen.queryByRole('heading', { name: 'Votes cast' })).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Votes by epoch' })).toBeNull();
  expect(
    screen.queryByRole('heading', { name: 'Votes with a rationale' }),
  ).toBeNull();
  expect(
    screen.getByRole('heading', { name: 'Delegation changes' }),
  ).toBeVisible();
});

test('a negative net uses the typographic minus shared with Timeline entries', () => {
  renderUi(
    <TimelineNumbers
      summary={{
        ...summary,
        delegationChanges: {
          ...summary.delegationChanges,
          netLovelace: '-5000000',
        },
      }}
    />,
  );
  const net = screen.getByText(/Net voting power/);
  expect(net.textContent).toContain('\u2212');
  expect(net.textContent).not.toMatch(/-\d/);
});
test('delegation changes without a verified source read as unavailable, never as zero', () => {
  renderUi(
    <TimelineNumbers summary={{ ...summary, delegationChanges: null }} />,
  );
  expect(
    screen.getByRole('heading', { name: 'Delegation changes' }),
  ).toBeVisible();
  expect(
    screen.getByText(
      'Not available: no verified on-chain history of delegation changes yet.',
    ),
  ).toBeVisible();
  expect(screen.queryByText('Joined')).toBeNull();
  expect(screen.getByText('41')).toBeVisible();
});
