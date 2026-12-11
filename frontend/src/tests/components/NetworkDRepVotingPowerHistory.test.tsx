import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import { NetworkDRepVotingPowerHistory } from '@/components/analytics/NetworkDRepVotingPowerHistory';
import { getNetworkDRepVotingPower } from '@/services/requests/getNetworkDRepVotingPower';
import english from '../../../messages/en.json';

vi.mock('@/services/requests/getNetworkDRepVotingPower', () => ({
  getNetworkDRepVotingPower: vi.fn(),
}));
const get = vi.mocked(getNetworkDRepVotingPower);
const period = { from: 1471, to: 1500 };
const data = {
  source: 'dbsync' as const,
  unit: 'lovelace' as const,
  ...period,
  epochs: [
    {
      epoch: 1500,
      credentialed_drep_count: 3145,
      credentialed_voting_power_lovelace: '12345678901234567',
      always_abstain_lovelace: '0',
      always_no_confidence_lovelace: null,
    },
  ],
};

function renderHistory() {
  render(
    <NextIntlClientProvider
      locale="en"
      messages={english}
      timeZone="UTC"
      now={new Date('2026-12-04T16:00:00Z')}
    >
      <QueryClientProvider
        client={
          new QueryClient({
            defaultOptions: { queries: { retry: false, gcTime: 0 } },
          })
        }
      >
        <NetworkDRepVotingPowerHistory />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  get.mockReset();
});

it('requests only completed epochs and exposes exact amounts, count, an absent option and a missing epoch', async () => {
  get.mockResolvedValue(data);
  renderHistory();
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith(period, expect.any(AbortSignal)),
  );
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Show network voting power table',
    }),
  );
  const table = screen.getByRole('table', {
    name: 'Network DRep voting power by epoch',
  });
  const latest = within(table).getByText('1500').closest('tr')!;
  expect(within(latest).getByText('3,145')).toBeInTheDocument();
  expect(
    within(latest).getByText(/12,345,678,901\.234567/),
  ).toBeInTheDocument();
  expect(within(latest).getByText(/₳\s+0\.00/)).toBeInTheDocument();
  expect(within(latest).getByText('—')).toBeInTheDocument();
  const missing = within(table).getByText('1499').closest('tr')!;
  expect(within(missing).getAllByText('—')).toHaveLength(4);
});

it('retries an unavailable source and does not show a table for empty coverage', async () => {
  get
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce({ ...data, epochs: [] });
  renderHistory();
  fireEvent.click(
    await screen.findByRole('button', { name: english.analytics.chart.retry }),
  );
  expect(
    await screen.findByText(english.analytics.chart.empty),
  ).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});
