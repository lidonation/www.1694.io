import { expect, test, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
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
test('recovers after a 503 and compares the same capture without rounding stake', async () => {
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
  await screen.findByRole('table');
  expect(screen.getAllByRole('columnheader')).toHaveLength(2);
  expect(screen.getAllByText('₳9,007,199,254.740993')).toHaveLength(3);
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
