import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DRepVotingPowerHistory,
  PreviewDRepVotingPowerHistory,
} from '@/components/profiles/DRepVotingPowerHistory';
import { getDRepVotingPowerHistory } from '@/services/requests/getDRepVotingPowerHistory';
import english from '../../../messages/en.json';

vi.mock('@/services/requests/getDRepVotingPowerHistory', () => ({
  getDRepVotingPowerHistory: vi.fn(),
}));
const get = vi.mocked(getDRepVotingPowerHistory);
const period = { from: 1199, to: 1201 };
const data = {
  source: 'dbsync' as const,
  unit: 'lovelace' as const,
  ...period,
  epochs: [
    { epoch: 1199, voting_power_lovelace: '12345678901234567' },
    { epoch: 1201, voting_power_lovelace: '0' },
  ],
};

function renderHistory(
  view = <DRepVotingPowerHistory credential="example-drep" period={period} />,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={english}
      timeZone="UTC"
      now={new Date('2026-12-04T16:00:00Z')}
    >
      <QueryClientProvider client={client}>{view}</QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  get.mockReset();
});

describe('DRep historical voting-power card', () => {
  it('requests at most 30 epochs and leaves the current Preview epoch out', async () => {
    const window = { from: 1471, to: 1500 };
    get.mockResolvedValue({ ...data, ...window, epochs: [] });
    renderHistory(<PreviewDRepVotingPowerHistory credential="example-drep" />);
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(
        'example-drep',
        window,
        expect.any(AbortSignal),
      ),
    );
  });

  it('shows exact amounts and distinct missing and zero epochs in the native data table', async () => {
    get.mockResolvedValue(data);
    renderHistory();
    const switcher = await screen.findByRole('button', {
      name: 'Show voting power table',
    });
    fireEvent.click(switcher);
    const table = screen.getByRole('table', { name: 'Voting power by epoch' });
    const missing = within(table).getByText('1200').closest('tr');
    const zero = within(table).getByText('1201').closest('tr');
    expect(missing).not.toBeNull();
    expect(zero).not.toBeNull();
    expect(within(missing!).getByText('—')).toBeInTheDocument();
    expect(within(zero!).getByText(/₳\s+0\.00/)).toBeInTheDocument();
    expect(
      within(table).getByText(/12,345,678,901\.234567/),
    ).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(
      'example-drep',
      period,
      expect.any(AbortSignal),
    );
  });

  it('offers a retry on failure and does not present empty coverage as zero', async () => {
    get
      .mockRejectedValueOnce(new Error('gateway unavailable'))
      .mockResolvedValueOnce({ ...data, epochs: [] });
    renderHistory();
    const retry = await screen.findByRole('button', {
      name: english.analytics.chart.retry,
    });
    fireEvent.click(retry);
    expect(
      await screen.findByText(english.analytics.chart.empty),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Show voting power table' }),
    ).not.toBeInTheDocument();
  });
});
