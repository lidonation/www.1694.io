import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CatalystTransfer } from '@/components/analytics/earlyTreasury.types';
import { CatalystProposalsPanel } from '@/components/catalyst/CatalystProposalsPanel';
import type { CatalystProposals } from '@/lib/catalystProposals';
import { getCatalystTransfers } from '@/services/requests/getCatalystTransfers';
import messages from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';

vi.mock('@/services/requests/getCatalystTransfers', () => ({
  getCatalystTransfers: vi.fn(),
}));
const read = vi.mocked(getCatalystTransfers);

const shared: CatalystTransfer = {
  id: 'mir-treasury-495-transfer',
  firstPaidAt: '2024-07-03T21:46:16Z',
  paid: '102140000000000',
  transactions: [{ hash: 'a'.repeat(64), at: '2024-07-03T21:46:16Z' }],
  funds: [12, 13],
};
const single: CatalystTransfer = {
  id: 'mir-treasury-374-transfer',
  firstPaidAt: '2022-11-07T21:45:00Z',
  paid: '14000000000000',
  transactions: [{ hash: 'b'.repeat(64), at: '2022-11-07T21:45:00Z' }],
  funds: [9],
};

const proposal = (
  fund: string,
  fundingStatus: 'funded' | 'over_budget' = 'funded',
): CatalystProposals['proposals'][number] => ({
  id: `${fund}-${fundingStatus}`,
  title: `Proposal in ${fund}`,
  fund,
  campaign: 'Developers',
  fundingStatus,
  completion: 'completed',
  paused: false,
  currency: 'ADA',
  amount: 1000,
  paid: null,
  url: 'https://www.catalystexplorer.com/en/proposals/one',
});

function panel(
  proposals: CatalystProposals['proposals'],
  variant?: 'section' | 'rail',
) {
  const body: CatalystProposals = {
    groups: [],
    summary: {
      total: proposals.length,
      funded: 1,
      notFunded: 0,
      completed: 1,
      open: 0,
      didNotFinish: 0,
      funding: [{ currency: 'ADA', awarded: 148950, received: 1000 }],
    },
    proposals,
    readAt: '2026-12-17T20:00:00.000Z',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(body)))),
  );
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <CatalystProposalsPanel slug="txpipe" name="TxPipe" variant={variant} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const lines = async () =>
  within(
    await screen.findByRole('list', { name: 'Where the money came from' }),
  ).getAllByRole('listitem');
const totals = (container: HTMLElement) =>
  container.querySelector('[data-catalyst-funding]')?.textContent;

beforeEach(() => {
  read.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

test.each(['section', 'rail'] as const)(
  'a transfer for two funds shows whole on both, with its date and transaction (%s)',
  async (variant) => {
    read.mockResolvedValue({ transfers: [shared, single], funds: [] });
    const { container } = panel(
      [proposal('Fund 12'), proposal('Fund 13'), proposal('Fund 14')],
      variant,
    );
    const [newest, older, ...rest] = await lines();
    expect(rest).toEqual([]);
    for (const [line, fund, other] of [
      [newest, 'Fund 13', 'Fund 12'],
      [older, 'Fund 12', 'Fund 13'],
    ] as const) {
      expect(line.textContent!.startsWith(fund)).toBe(true);
      expect(line).toHaveTextContent('102,140,000');
      expect(line).toHaveTextContent(/3 Jul(y)? 2024|Jul(y)? 3, 2024/);
      expect(line).toHaveTextContent(
        `The same transfer covered ${other}. The amount is not split.`,
      );
      expect(
        within(line).getByRole('link', { name: /Transaction aaaaaaaa…aaaaaa/ }),
      ).toHaveAttribute('href', expect.stringContaining('a'.repeat(64)));
    }
    expect(
      screen.getByText(/not what TxPipe received. It is in no total here/),
    ).toBeVisible();
    await expectNoAxeViolations(container);
  },
);

test('shows no transfer for a fund without a confirmed one, or for a proposal that was not funded', async () => {
  read.mockResolvedValue({ transfers: [shared, single], funds: [] });
  panel([
    proposal('Fund 14'),
    proposal('Fund 13'),
    proposal('Fund 9', 'over_budget'),
  ]);
  const shown = await lines();
  expect(shown).toHaveLength(1);
  expect(shown[0].textContent!.startsWith('Fund 13')).toBe(true);
});

test('keeps the proposals and their totals, without the transfer, when the gateway fails', async () => {
  read.mockResolvedValue({ transfers: [single], funds: [] });
  const working = panel([proposal('Fund 9')]);
  await lines();
  const before = totals(working.container);
  expect(before).toContain('148,950');
  working.unmount();
  read.mockRejectedValue(new Error('503'));
  const { container } = panel([proposal('Fund 9')]);
  expect(await screen.findByText('Proposal in Fund 9')).toBeVisible();
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  expect(screen.queryByText('Where the money came from')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(totals(container)).toBe(before);
});
