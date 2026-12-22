import { expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../messages/en.json';
import { renderUi } from './components/ui/helpers';
import {
  ProfileFigures,
  relativeChange,
} from '@/components/profiles/ProfileFigures';
import { ProfileParticipation } from '@/components/atoms/ProfileParticipation';
import type { SingleDRep } from '../../types/api';
import type { DRepParticipation } from '../../types/profile-api';

test.each([
  [312400000, 311090000, 0.42],
  [0, 0, 0],
  [5, 0, null],
  [0, 5, -100],
  [1, undefined, null],
  [1.00004, 1, 0],
  [9, 10, -10],
])('own change %s against %s is %s', (now, before, result) =>
  expect(relativeChange(now, before)).toBe(result),
);
test('shares and signed change are meaningful text and navigation remains linked', () => {
  renderUi(
    <ProfileFigures
      drep={
        {
          view: 'drep1test',
          voting_power: '319',
          live_stake: '0',
          live_stake_as_of: '2026-12-12T02:25:00Z',
          delegation_vote_count: '1',
          profile_metrics: {
            total_voting_power: 10000,
            total_delegators: 100000,
            previous_epoch: { voting_power: 318, live_stake: 0, delegators: 2 },
          },
        } as SingleDRep
      }
    />,
  );
  expect(document.querySelector('time')).toHaveAttribute(
    'datetime',
    '2026-12-12T02:25:00Z',
  );
  expect(screen.getByText('3.19% of total')).toBeInTheDocument();
  expect(screen.getByText('<0.01% of total')).toBeInTheDocument();
  expect(screen.getByText('↑ +0.31%')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByText(/Voting power up 0.31% since/)).toBeInTheDocument();
  expect(screen.getByText('— No change')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '1' })).toHaveAttribute(
    'href',
    '/en/dreps/drep1test/delegators',
  );
  expect(screen.getByRole('link', { name: 'Participation' })).toHaveAttribute(
    'href',
    '/en/dreps/drep1test/votes',
  );
});
test('a zero denominator is unavailable even with a stray numeric API rate', () => {
  renderUi(
    <ProfileParticipation
      loading={false}
      data={
        {
          participation: 0,
          total_actions: 0,
          rate: 0,
          non_participation: 0,
          reason: 'no_closed_actions',
          window: { kind: 'since_registration', registration_epoch: 500 },
        } as DRepParticipation
      }
    />,
  );
  expect(screen.getByText(/Not available/)).toBeInTheDocument();
  expect(
    screen.queryByRole('progressbar', { hidden: true }),
  ).not.toBeInTheDocument();
});

test.each([
  [null, null, null],
  [0, 0, 0],
  [5, 0, 0],
  [0, 10, 5],
  ['', undefined, undefined],
  [1e308, 1e-308, 1e-308],
])(
  'missing and zero figure values stay distinct (%s/%s/%s)',
  (amount, total, previous) => {
    const { container } = renderUi(
      <ProfileFigures
        drep={
          {
            view: 'drep1test',
            voting_power: amount,
            live_stake: amount,
            delegation_vote_count: amount,
            profile_metrics: {
              total_voting_power: total,
              total_delegators: total,
              previous_epoch: {
                voting_power: previous,
                live_stake: previous,
                delegators: previous,
              },
            },
          } as unknown as SingleDRep
        }
      />,
    );
    expect(container.textContent).not.toMatch(/NaN|Infinity|∞/);
    if (amount === null || amount === undefined || amount === '')
      expect(screen.getAllByText('Not available')).toHaveLength(3);
    if (!total) expect(screen.queryByText(/of total/)).not.toBeInTheDocument();
  },
);

test('scorecard shows participation and verified rationale counts without guessing alignment', async () => {
  const { ProfileScorecard } =
    await import('@/components/profiles/ProfileScorecard');
  renderUi(
    <ProfileScorecard
      drepId="drep1test"
      participation={{
        data: {
          participation: 41,
          total_actions: 46,
          non_participation: 5,
          rate: 89.13,
          reason: null,
          window: { kind: 'since_registration', registration_epoch: 500 },
        },
      }}
      rationale={{
        kind: 'ready',
        data: { snapshotEpoch: 612, verified: 31, votes: 41 },
      }}
    />,
  );
  expect(
    screen.getByText('Voted on 41 of 46 governance actions since registration'),
  ).toBeInTheDocument();
  // The same printed rate as the profile header and the link-preview card.
  expect(screen.getByText('89.13%')).toBeInTheDocument();
  expect(
    screen.getByText('Published a rationale with 31 of 41 votes'),
  ).toBeInTheDocument();
  expect(screen.getByText('Through the end of epoch 612')).toBeInTheDocument();
  expect(
    screen.getByText('Alignment could not be calculated'),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'See all votes' })).toHaveAttribute(
    'href',
    '/en/dreps/drep1test/votes',
  );
});

test('scorecard announces a failed rationale read separately from loading', async () => {
  const { ProfileScorecard } =
    await import('@/components/profiles/ProfileScorecard');
  const result = renderUi(
    <ProfileScorecard drepId="drep1test" rationale={{ kind: 'loading' }} />,
  );
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading rationale rate',
  );
  result.unmount();
  renderUi(
    <ProfileScorecard drepId="drep1test" rationale={{ kind: 'unavailable' }} />,
  );
  expect(screen.getByRole('status')).toHaveTextContent(
    'Rationale rate could not load',
  );
  expect(screen.queryByText('0%')).not.toBeInTheDocument();
});

test('figures use the active locale rather than English formatting', () => {
  render(
    <NextIntlClientProvider locale="de" messages={messages}>
      <ProfileFigures
        drep={
          {
            view: 'drep1test',
            voting_power: '1234567.5',
            live_stake: '0',
            delegation_vote_count: '1234',
          } as SingleDRep
        }
      />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByRole('img', { name: '₳\u00a01.234.567,50' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '1.234' })).toBeInTheDocument();
});
test('participation bar encodes the closed-action fraction and remains decorative', () => {
  const { container } = renderUi(
    <ProfileParticipation
      loading={false}
      data={{
        participation: 41,
        total_actions: 46,
        non_participation: 5,
        rate: 89.13,
        reason: null,
        window: { kind: 'since_registration', registration_epoch: 500 },
      }}
    />,
  );
  expect(screen.getByText('41 of 46 actions')).toBeInTheDocument();
  const bar = container.querySelector('progress');
  expect(bar).toHaveAttribute('value', '41');
  expect(bar).toHaveAttribute('max', '46');
  expect(bar).toHaveAttribute('aria-hidden', 'true');
  expect(container.textContent).not.toMatch(/turnout|six epochs/i);
});

test('an unknown participation reason cannot resolve a prototype property as copy', () => {
  renderUi(
    <ProfileParticipation
      loading={false}
      data={
        {
          reason: 'constructor',
          participation: null,
          total_actions: null,
          non_participation: null,
          rate: null,
          window: { kind: 'since_registration', registration_epoch: null },
        } as unknown as DRepParticipation
      }
    />,
  );
  expect(screen.getByText(/Not available/)).toBeInTheDocument();
});

test.each([undefined, 'scorecard'] as const)(
  'unverified participation (%s) says the history is being checked, never a rate or a bare gap',
  (variant) => {
    const { container } = renderUi(
      <ProfileParticipation
        variant={variant}
        loading={false}
        data={
          {
            participation: null,
            total_actions: null,
            non_participation: null,
            rate: null,
            reason: 'history_unverified',
            window: { kind: 'since_registration', registration_epoch: null },
          } as unknown as DRepParticipation
        }
      />,
    );
    expect(screen.getByText('Checking history')).toBeInTheDocument();
    expect(
      screen.getByText(/It does not mean they have not voted/),
    ).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\d|%|—|Not available/);
    expect(
      screen.queryByRole('progressbar', { hidden: true }),
    ).not.toBeInTheDocument();
  },
);
