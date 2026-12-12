import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { ActionSentiment } from '@/components/votingCenter/ActionSentiment';
import en from '../../../../messages/en.json';
const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: api }));
const action = `${'a'.repeat(64)}#0`;
const panel = {
  epoch: 614,
  delegators: 100,
  measuredAmong: 100,
  signals: 10,
  counts: { yes: 7, no: 2, abstain: 1 },
  stakeLovelace: { yes: '7000000', no: '2000000', abstain: '1000000' },
  signalledLovelace: '10000000',
  delegatedLovelace: '100000000',
  otherRespondents: 2,
  confidence: 'medium',
  flags: { disagreement: null, closeLeadPoints: null },
  trend: [],
};
function show(role: 'drep' | 'spo' | 'committee') {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <ActionSentiment action={action} role={role} credential="one" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  api.get.mockResolvedValue({
    data: {
      action,
      network: {
        ...panel,
        notCounted: { walletsWithoutDrep: 2, votingBodyAnswers: 3 },
      },
      pool: { ...panel, delegatorsWithoutDrep: 4, privateNoteCount: 1 },
    },
  });
});
test('labels pool and network bases separately and explains excluded wallets and private notes', async () => {
  show('spo');
  expect(
    await screen.findByText(
      'Measured among 100 delegators to your pool who may signal.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText('Measured among 100 wallets that may signal.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      '4 pool delegators are not delegated to a DRep and cannot signal.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText('1 private note was sent to DReps only.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      'Not counted: 2 wallets without DRep delegation and 3 voting-body answers.',
    ),
  ).toBeInTheDocument();
});
test.each(['committee', 'drep'] as const)(
  '%s never receives a pool panel even if an extra pool is returned',
  async (role) => {
    show(role);
    await screen.findByRole('heading', { name: 'Network sentiment' });
    expect(
      screen.queryByRole('heading', { name: 'Your pool’s delegators' }),
    ).not.toBeInTheDocument();
  },
);
test('a disabled or unavailable service is explicit, never zero sentiment', async () => {
  api.get.mockRejectedValue(new Error('disabled'));
  show('committee');
  expect(await screen.findByText('Sentiment unavailable')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  expect(screen.queryByText(/Measured among/)).not.toBeInTheDocument();
});
test('an empty network response has no confidence, flags or trend, and no fabricated pool', async () => {
  api.get.mockResolvedValue({ data: { action, network: null, pool: null } });
  show('committee');
  expect(
    await screen.findByText('No survey is ready for this action yet.'),
  ).toBeInTheDocument();
  expect(screen.queryByText(/confidence/i)).not.toBeInTheDocument();
});
test('rejects a response for another action', async () => {
  api.get.mockResolvedValue({
    data: { action: `${'b'.repeat(64)}#0`, network: null, pool: null },
  });
  show('drep');
  expect(await screen.findByText('Sentiment unavailable')).toBeInTheDocument();
});
