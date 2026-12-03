import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { expect, test, vi } from 'vitest';
import type { ReactNode } from 'react';
import { getTreasuryAnalytics } from '@/services/requests/getTreasuryAnalytics';
import { useTreasuryAnalytics } from '@/hooks/useTreasuryAnalytics';
import { treasuryFixture } from '../fixtures/treasury';
vi.mock('@/services/requests/getTreasuryAnalytics', () => ({
  getTreasuryAnalytics: vi.fn(),
}));
function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
test('one period-keyed request, AbortSignal, no extra request for unchanged epochs', async () => {
  vi.mocked(getTreasuryAnalytics)
    .mockReset()
    .mockResolvedValue(treasuryFixture());
  const { result, rerender } = renderHook(
    ({ from }) => useTreasuryAnalytics({ from, to: 671 }),
    { initialProps: { from: 670 }, wrapper },
  );
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(getTreasuryAnalytics).toHaveBeenCalledTimes(1);
  expect(getTreasuryAnalytics).toHaveBeenLastCalledWith(
    { from: 670, to: 671 },
    expect.any(AbortSignal),
  );
  rerender({ from: 670 });
  expect(getTreasuryAnalytics).toHaveBeenCalledTimes(1);
  rerender({ from: 669 });
  await waitFor(() => expect(getTreasuryAnalytics).toHaveBeenCalledTimes(2));
});
test('default period uses the same one endpoint without a metrics dependency', async () => {
  vi.mocked(getTreasuryAnalytics)
    .mockReset()
    .mockResolvedValue(treasuryFixture());
  const { result } = renderHook(() => useTreasuryAnalytics(null), { wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(getTreasuryAnalytics).toHaveBeenCalledWith(
    null,
    expect.any(AbortSignal),
  );
  expect(getTreasuryAnalytics).toHaveBeenCalledTimes(1);
});
test('server rejects a future-first period: read horizon for the frame to drop it', async () => {
  const error = new AxiosError('Invalid period');
  error.response = { status: 400 } as AxiosError['response'];
  vi.mocked(getTreasuryAnalytics)
    .mockReset()
    .mockRejectedValueOnce(error)
    .mockResolvedValueOnce(treasuryFixture());
  const { result } = renderHook(
    () => useTreasuryAnalytics({ from: 900, to: 999 }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(getTreasuryAnalytics).toHaveBeenLastCalledWith(
    null,
    expect.any(AbortSignal),
  );
});
