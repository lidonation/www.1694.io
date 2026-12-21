import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { SentVotesNotice } from '@/components/votingCenter/SentVotesNotice';
import type { SigningTransaction } from '@/components/votingCenter/roleSigning.types';
import en from '../../../../messages/en.json';

const t = en.votingCenter.sentVotes;
const tx = (state: SigningTransaction['state'], hash: string) =>
  ({
    txHash: hash.repeat(64),
    state,
    votes: [
      { action: `${'a'.repeat(64)}#0`, choice: 'yes' },
      { action: `${'b'.repeat(64)}#0`, choice: 'no' },
    ],
  }) as unknown as SigningTransaction;
function show(transactions: SigningTransaction[], onDismiss = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <SentVotesNotice transactions={transactions} onDismiss={onDismiss} />
    </NextIntlClientProvider>,
  );
  return onDismiss;
}

test('counts votes across transactions and moves focus to the outcome', () => {
  show([tx('submitted', 'c'), tx('pending', 'd')]);
  const title = screen.getByText('4 votes sent');
  expect(title).toHaveFocus();
  expect(screen.getByText(t.confirming)).toBeInTheDocument();
  expect(
    screen.getAllByRole('link', { name: /View transaction \d of 2/ }),
  ).toHaveLength(2);
});

test('says when every vote is on chain', () => {
  show([tx('confirmed', 'c')]);
  expect(screen.getByText(t.onChain)).toBeInTheDocument();
});

test.each(['rejected', 'expired'] as const)(
  'tells the voter to sign again when a transaction is %s',
  (state) => {
    show([tx('confirmed', 'c'), tx(state, 'd')]);
    expect(screen.getByText(t.failed)).toBeInTheDocument();
    expect(screen.queryByText(t.confirming)).not.toBeInTheDocument();
  },
);

test('dismisses on request', () => {
  const onDismiss = show([tx('submitted', 'c')]);
  fireEvent.click(screen.getByRole('button', { name: t.dismiss }));
  expect(onDismiss).toHaveBeenCalledOnce();
});
