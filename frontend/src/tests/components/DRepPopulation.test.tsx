import { expect, test, vi } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderUi } from './ui/helpers';
import axiosInstance from '@/services/axiosInstance';
import { DRepPopulation } from '@/components/analytics/DRepPopulation';
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
const cohort = {
  count: 1,
  delegatedLovelace: '9007199254740993',
  meanLovelace: '9007199254740993',
  medianLovelace: '9007199254740993',
  zeroStake: 0,
  delegatingAddresses: 1,
  everVoted: 1,
  everVotedPercent: 100,
  concentration: { top10: 100, top25: 100, top50: 100, top100: 100 },
};
const indexedCounts = {
  epoch: 660,
  activeInDistribution: 308,
  registeredAtEpochStart: 1049,
};
const data = {
  population: 'compare',
  chainEpoch: 600,
  votingPowerEpoch: 599,
  updatedAt: '2026-10-10T00:00:00Z',
  populations: {
    active: cohort,
    registered: { ...cohort, count: 2, zeroStake: 1, everVotedPercent: 50 },
  },
  inactive: { count: 1, delegatedLovelace: '0', delegatingAddresses: 0 },
};
test('can retry a failed request and compare the same capture without rounding stake', async () => {
  const get = vi
    .mocked(axiosInstance.get)
    .mockRejectedValueOnce(new Error('503'))
    .mockResolvedValueOnce({ data });
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <DRepPopulation />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: /try again/i }));
  const table = await screen.findByRole('table');
  const scrollRegion = screen.getByRole('region', { name: 'DRep snapshot' });
  expect(scrollRegion).toHaveAttribute('data-table-scroll');
  expect(scrollRegion).toHaveAttribute('tabindex', '0');
  expect(table.parentElement).toBe(scrollRegion);
  expect(screen.getAllByRole('columnheader')).toHaveLength(2);
  expect(within(table).getAllByText('₳9,007,199,254.740993')).toHaveLength(3);
  fireEvent.click(screen.getByRole('radio', { name: 'Registered DReps' }));
  expect(screen.getByText('1 (50%)')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Compare' }));
  expect(screen.getAllByRole('columnheader')).toHaveLength(3);
  expect(get).toHaveBeenCalledTimes(2);
  expect(get).toHaveBeenCalledWith(
    'analytics/dreps/population',
    expect.objectContaining({ params: { population: 'compare' } }),
  );
});

test('shows dated indexed counts after a 503 and restores the full table when it recovers', async () => {
  const get = vi.mocked(axiosInstance.get).mockReset();
  get
    .mockRejectedValueOnce({ isAxiosError: true, response: { status: 503 } })
    .mockResolvedValueOnce({ data: indexedCounts })
    .mockResolvedValueOnce({ data });
  const client = new QueryClient();
  renderUi(
    <QueryClientProvider client={client}>
      <DRepPopulation />
    </QueryClientProvider>,
  );
  const table = await screen.findByRole('table', {
    name: 'Indexed DRep counts',
  });
  expect(within(table).getByText('308')).toBeInTheDocument();
  expect(within(table).getByText('1,049')).toBeInTheDocument();
  expect(table).toHaveAccessibleDescription(/epoch 660.*unavailable/i);
  expect(
    screen.queryByRole('radio', { name: 'Compare' }),
  ).not.toBeInTheDocument();
  expect(get).toHaveBeenNthCalledWith(
    2,
    'analytics/dreps/population/indexed',
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );

  await client.refetchQueries({ queryKey: ['analytics', 'population'] });
  expect(
    await screen.findByRole('table', { name: 'DRep snapshot' }),
  ).toBeInTheDocument();
  expect(screen.queryByText('308')).not.toBeInTheDocument();
});

test('the page cohort also scopes the indexed fallback when the full snapshot is unavailable', async () => {
  vi.mocked(axiosInstance.get)
    .mockReset()
    .mockRejectedValueOnce({ isAxiosError: true, response: { status: 503 } })
    .mockResolvedValueOnce({ data: indexedCounts });
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <DRepPopulation mode="registered" showModeControl={false} />
    </QueryClientProvider>,
  );
  const table = await screen.findByRole('table', {
    name: 'Indexed DRep counts',
  });
  expect(within(table).getByText('1,049')).toBeInTheDocument();
  expect(within(table).queryByText('308')).not.toBeInTheDocument();
});

test('a controlled snapshot reports its coverage to assistive tech and hands mode changes up', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValueOnce({ data });
  const onChange = vi.fn();
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <DRepPopulation mode="registered" onChange={onChange} />
    </QueryClientProvider>,
  );
  expect(
    await screen.findByRole('img', { name: 'DReps with stake: 50%' }),
  ).toBeInTheDocument();
  expect(
    screen.queryAllByRole('img', { name: /DReps with stake/ }),
  ).toHaveLength(1);
  fireEvent.click(screen.getByRole('radio', { name: 'Active DReps' }));
  expect(onChange.mock.calls[0]?.[0]).toBe('active');
});
