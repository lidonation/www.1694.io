import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, it, vi } from 'vitest';
import { TreasuryDRepTurnout } from '@/components/analytics/TreasuryDRepTurnout';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { getTreasuryDRepTurnout } from '@/services/requests/getTreasuryDRepTurnout';
import messages from '../../../messages/en.json';

vi.mock('@/services/requests/getTreasuryDRepTurnout');
vi.mock('@/navigation', () => ({ Link: 'a' }));
const input = `${'ab'.repeat(32)}#7`;
const actionId = canonicalGovernanceActionId(input)!;
const record = {
  source: 'dbsync' as const,
  unit: 'lovelace' as const,
  actionId,
  observation_epoch: 1483,
  eligible_credentialed_lovelace: '12345678901234567',
  participating_lovelace: '0',
  yes_lovelace: '0',
  no_lovelace: '0',
  explicit_abstain_lovelace: '0',
  non_voting_lovelace: '12345678901234567',
  always_abstain_lovelace: null,
  always_no_confidence_lovelace: '4',
};
function mount() {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <TreasuryDRepTurnout />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const field = () =>
  screen.getByRole('textbox', { name: 'Governance action ID' });
function lookup(value: string) {
  fireEvent.change(field(), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Look up turnout' }));
}

beforeEach(() => vi.resetAllMocks());

it('waits for submission, gives a linked invalid-input message and makes no invalid read', () => {
  mount();
  expect(getTreasuryDRepTurnout).not.toHaveBeenCalled();
  screen.getByRole('button', { name: 'Look up turnout' }).focus();
  lookup('nonsense');
  expect(field()).toHaveFocus();
  expect(field()).toHaveAccessibleDescription(
    /Enter a valid governance action ID/,
  );
  expect(getTreasuryDRepTurnout).not.toHaveBeenCalled();
});

it('shows a real 0%, exact power and a marked missing automatic choice', async () => {
  vi.mocked(getTreasuryDRepTurnout).mockResolvedValue(record);
  mount();
  lookup(input);
  const table = await screen.findByRole('table', {
    name: 'Exact voting power',
  });
  expect(getTreasuryDRepTurnout).toHaveBeenCalledExactlyOnceWith(
    actionId,
    expect.any(AbortSignal),
  );
  expect(screen.getByText('0%')).toBeInTheDocument();
  expect(
    within(table).getByRole('rowheader', { name: 'Eligible DRep power' })
      .parentElement,
  ).toHaveTextContent('12,345,678,901.234567');
  expect(
    within(table).getByRole('rowheader', { name: 'Always Abstain' })
      .parentElement,
  ).toHaveTextContent('Not on record');
});

it('does not round nonzero turnout to a true zero', async () => {
  vi.mocked(getTreasuryDRepTurnout).mockResolvedValue({
    ...record,
    participating_lovelace: '1',
    yes_lovelace: '1',
    non_voting_lovelace: '12345678901234566',
  });
  mount();
  lookup(actionId);
  expect(await screen.findByText('Less than 0.01%')).toBeInTheDocument();
});

it('does not display 0% when the read fails and allows resubmitting', async () => {
  vi.mocked(getTreasuryDRepTurnout)
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce(record);
  mount();
  lookup(actionId);
  await screen.findByText(/Turnout is unavailable for this action/);
  expect(screen.queryByText('0%')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Look up turnout' }));
  expect(await screen.findByText('0%')).toBeInTheDocument();
  expect(getTreasuryDRepTurnout).toHaveBeenCalledTimes(2);
});

it('clears field errors on editing without starting a request', () => {
  mount();
  lookup('nonsense');
  expect(field()).toHaveAttribute('aria-invalid', 'true');
  fireEvent.change(field(), { target: { value: input } });
  expect(field()).not.toHaveAttribute('aria-invalid', 'true');
  expect(field()).not.toHaveAccessibleDescription(
    /Enter a valid governance action ID/,
  );
  expect(getTreasuryDRepTurnout).not.toHaveBeenCalled();
});

it.each([
  ['12345678901234566', '99.99%'],
  ['12345678901234567', '100%'],
])(
  'preserves the full-turnout endpoint for %s',
  async (participating, share) => {
    vi.mocked(getTreasuryDRepTurnout).mockResolvedValue({
      ...record,
      participating_lovelace: participating,
      yes_lovelace: participating,
      non_voting_lovelace: String(
        BigInt(record.eligible_credentialed_lovelace) - BigInt(participating),
      ),
    });
    mount();
    lookup(actionId);
    expect(await screen.findByText(share)).toBeInTheDocument();
  },
);
