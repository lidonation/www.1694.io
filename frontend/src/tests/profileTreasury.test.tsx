import { expect, test } from 'vitest';
import { screen } from '@testing-library/react';
import { renderUi, expectNoAxeViolations } from './components/ui/helpers';
import { ProfileTreasury } from '@/components/profiles/ProfileTreasury';
const totals = {
  yes: { amount_lovelace: '7000000', count: 2 },
  no: { amount_lovelace: '2000000', count: 1 },
  abstained_or_not_voted: { amount_lovelace: '1000000', count: 1 },
};
test('enacted treasury parts sum to the total with counts and shares as text', async () => {
  const { container } = renderUi(
    <ProfileTreasury treasury={{ totals, reason: null }} />,
  );
  expect(screen.getByRole('img', { name: '₳\u00a010.00' })).toBeInTheDocument();
  expect(screen.getByText('· 4 withdrawals')).toBeInTheDocument();
  for (const value of [
    '2 withdrawals · 70%',
    '1 withdrawal · 20%',
    '1 withdrawal · 10%',
  ])
    expect(screen.getByText(value)).toBeInTheDocument();
  for (const amount of ['7.00', '2.00', '1.00'])
    expect(
      screen.getByRole('img', { name: `₳\u00a0${amount}` }),
    ).toBeInTheDocument();
  expect(container.querySelector('svg circle')).toBeInTheDocument();
  expect(
    container.querySelector('svg circle')?.closest('[aria-hidden]'),
  ).toHaveAttribute('aria-hidden', 'true');
  await expectNoAxeViolations(container);
});
test('unknown treasury is not represented as an empty enacted record', () => {
  const { container, unmount } = renderUi(
    <ProfileTreasury
      treasury={{ totals: null, reason: 'historical_votes_unavailable' }}
    />,
  );
  expect(screen.getByText(/Complete historical votes/)).toBeInTheDocument();
  expect(container.querySelector('circle[pathLength]')).toBeNull();
  unmount();
  const empty = renderUi(
    <ProfileTreasury
      treasury={{
        totals: {
          yes: { amount_lovelace: '0', count: 0 },
          no: { amount_lovelace: '0', count: 0 },
          abstained_or_not_voted: { amount_lovelace: '0', count: 0 },
        },
        reason: null,
      }}
    />,
  );
  expect(
    screen.getByText(/No treasury withdrawal has passed/),
  ).toBeInTheDocument();
  expect(empty.container.querySelector('circle[pathLength]')).toBeNull();
});
test('shares round to the nearest hundredth rather than down', () => {
  renderUi(
    <ProfileTreasury
      treasury={{
        totals: {
          yes: { amount_lovelace: '2000000', count: 2 },
          no: { amount_lovelace: '1000000', count: 1 },
          abstained_or_not_voted: { amount_lovelace: '0', count: 0 },
        },
        reason: null,
      }}
    />,
  );
  expect(screen.getByText('2 withdrawals · 66.67%')).toBeInTheDocument();
  expect(screen.getByText('1 withdrawal · 33.33%')).toBeInTheDocument();
});
