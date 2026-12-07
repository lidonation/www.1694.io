import { render, screen, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test } from 'vitest';
import { RecordContents } from '@/components/votingCenter/DelegatorRecord';
import type { DelegatorRecord } from '@/services/requests/delegatorRecord';
import messages from '../../../messages/en.json';

const data: DelegatorRecord = {
  credential: 'stake_test',
  currentPeriod: 'now',
  periods: [
    {
      id: 'now',
      drep: 'current',
      name: 'Current DRep',
      fromEpoch: 600,
      toEpoch: null,
      counts: { matched: 6, different: 2, didNotVote: 1, waiting: 1 },
    },
    {
      id: 'before',
      drep: 'earlier',
      name: 'Earlier DRep',
      fromEpoch: 598,
      toEpoch: 600,
      counts: { matched: 1, different: 1, didNotVote: 0, waiting: 0 },
    },
  ],
  actions: Array.from({ length: 12 }, (_, i) => ({
    action: `action-${i}`,
    period: i < 10 ? 'now' : 'before',
    title: `Proposal ${i + 1}`,
    type: 'info',
    closesAt: null,
    answer: 'abstain',
    vote: i >= 8 && i < 10 ? null : i < 6 || i === 10 ? 'abstain' : 'yes',
    status:
      i === 8
        ? 'didNotVote'
        : i === 9
          ? 'waiting'
          : i < 6 || i === 10
            ? 'matched'
            : 'different',
    rationale: null,
  })),
};

test('gives both percentages their denominator and shows more across periods', () => {
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <RecordContents data={data} />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByText('75% · 6 of 8 actions where you answered and they voted'),
  ).toBeVisible();
  expect(screen.getByText(/50% · 1 of 2 actions/)).toBeVisible();
  expect(screen.getAllByText('You: Abstain')[0]).toBeVisible();
  expect(screen.queryByText('Proposal 9')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show 10 more' }));
  expect(screen.getByText('Proposal 12')).toBeVisible();
  expect(screen.getAllByText('DRep did not vote').length).toBeGreaterThan(0);
  expect(screen.getByText('Waiting for their vote')).toBeVisible();
});

test('says when a filter matches no answers', () => {
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <RecordContents
        data={{
          ...data,
          actions: data.actions.filter((a) => a.status !== 'waiting'),
        }}
      />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole('combobox', { name: /Filter answers/ }));
  fireEvent.click(screen.getByRole('option', { name: 'Not voted yet' }));
  expect(screen.getByRole('status')).toHaveTextContent(
    'No answers match this filter',
  );
});
