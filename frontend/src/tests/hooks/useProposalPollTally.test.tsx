import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';
import axios from '@/services/axiosInstance';
import { useProposalPollTally } from '@/hooks/useProposalPollTally';
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
const side = {
  count: 1,
  powerAda: '80',
  unknownPowerCount: 0,
  sharePercent: '80',
};
const tally = {
  proposalId: '20',
  pollId: '4',
  state: 'final',
  snapshot: 'close-600',
  shareBasis: 'known_power',
  totalPowerAda: '100',
  yes: side,
  no: { ...side, powerAda: '20', sharePercent: '20' },
  responders: [],
};
function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
test('accepts both authoritative shares without normalization', async () => {
  vi.mocked(axios.get).mockResolvedValue({
    data: {
      ...tally,
      yes: { ...side, sharePercent: '81.25' },
      no: { ...side, sharePercent: '12.5' },
    },
  });
  const { result } = renderHook(() => useProposalPollTally('20'), { wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data.yes.sharePercent).toBe('81.25');
  expect(result.current.data.no.sharePercent).toBe('12.5');
});
test('rejects out-of-range shares before they can become SVG bar widths', async () => {
  vi.mocked(axios.get).mockResolvedValue({
    data: { ...tally, yes: { ...side, sharePercent: '101' } },
  });
  const { result } = renderHook(() => useProposalPollTally('20'), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true), {
    timeout: 3000,
  });
  expect(result.current.data).toBeUndefined();
});
test('rejects a response belonging to a different proposal', async () => {
  vi.mocked(axios.get).mockResolvedValue({
    data: { ...tally, proposalId: '21' },
  });
  const { result } = renderHook(() => useProposalPollTally('20'), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true), {
    timeout: 3000,
  });
});

test('refuses a final result without a stored snapshot name', async () => {
  vi.mocked(axios.get).mockResolvedValue({
    data: { ...tally, snapshot: null },
  });
  const { result } = renderHook(() => useProposalPollTally('20'), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true), {
    timeout: 3000,
  });
});

test('a 404 means no poll and is not retried', async () => {
  const { AxiosError } = await import('axios');
  vi.mocked(axios.get).mockReset();
  vi.mocked(axios.get).mockRejectedValue(
    new AxiosError('Not Found', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config: { headers: {} as never },
      data: {},
    }),
  );
  const { result } = renderHook(() => useProposalPollTally('20'), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(axios.get).toHaveBeenCalledTimes(1);
});
