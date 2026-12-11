import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test } from 'vitest';
import { CommitteeMemberVotes } from '@/components/votingCenter/CommitteeMemberVotes';
import type { CommitteeReview } from '@/services/requests/committeeReview';
import en from '../../../../messages/en.json';

const data: CommitteeReview = {
  epoch: 1510,
  threshold: { kind: 'required', yesNeeded: 2, denominator: 2, quorum: 2 / 3 },
  counts: { yes: 1, abstain: 0, no: 0 },
  members: [
    {
      credential: 'cc_cold_own',
      name: 'Member One',
      own: true,
      vote: {
        choice: 'yes',
        date: '2026-01-02T03:04:05.000Z',
        rationale: 'https://example.org/rationale',
      },
    },
    { credential: 'cc_cold_other', name: null, own: false, vote: null },
  ],
};

function show(input: CommitteeReview | null | undefined) {
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <CommitteeMemberVotes data={input} />
    </NextIntlClientProvider>,
  );
}

test('shows the signed-in member first, the cold credential fallback, and the published vote', () => {
  show(data);
  expect(screen.getByText('1 of 2 members have voted')).toBeInTheDocument();
  expect(screen.getByText('1 Yes · 0 No · 0 Abstain')).toBeInTheDocument();
  const [, own, other] = within(screen.getByRole('table')).getAllByRole('row');
  expect(own).toHaveTextContent('Member One');
  expect(own).toHaveTextContent('You');
  expect(own.querySelector('time')).toHaveAttribute(
    'datetime',
    data.members[0].vote?.date,
  );
  expect(
    within(own).getByRole('link', { name: /^Read rationale/ }),
  ).toHaveAttribute('href', 'https://example.org/rationale');
  expect(other).toHaveTextContent('cc_cold_other');
  expect(other).toHaveTextContent('Not voted yet');
});

test.each([
  [undefined, 'Loading committee votes'],
  [null, 'Committee votes are unavailable'],
])('reports the loading and unavailable states', (value, label) => {
  show(value);
  expect(screen.getByText(label)).toBeInTheDocument();
});

test('keeps the roster visible when no one voted and the committee is below minimum', () => {
  show({
    ...data,
    threshold: { kind: 'below-minimum', active: 2, minimum: 3 },
    counts: { yes: 0, no: 0, abstain: 0 },
    members: data.members.map((m) => ({ ...m, vote: null })),
  });
  expect(
    screen.getByText('No committee member has voted yet.'),
  ).toBeInTheDocument();
  expect(screen.getByText(/below its minimum size/)).toBeInTheDocument();
  expect(
    within(screen.getByRole('table')).getAllByText('Not voted yet'),
  ).toHaveLength(2);
});

test('does not turn unsupported rationale addresses into links', () => {
  const first = data.members[0];
  show({
    ...data,
    members: [
      { ...first, vote: { ...first.vote!, rationale: 'javascript:alert(1)' } },
    ],
  });
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});
