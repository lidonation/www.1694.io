import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { usePulseFigures } from '@/hooks/usePulseFigures';
import type { ActivityFigures } from '../../../types/activity';
const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/requests/getPulseFigures', () => ({
  getPulseFigures: api.get,
}));
const figures = (epoch = 594): ActivityFigures => ({
  epoch,
  sourceUpdatedAt: '2026-12-01T10:00:00Z',
  votes: { total: 12, yes: 8, no: 2, abstain: 2 },
  delegations: { count: 20, dreps: 7, lovelace: '4000003047640000' },
  notes: { count: 4, dreps: 4 },
});
afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});
test('loads independently once, accepts head figures silently, freezes while paused and does not reload for rerenders', async () => {
  api.get.mockResolvedValue(figures());
  const { result, rerender } = renderHook(
    ({ paused }) => usePulseFigures(paused),
    { initialProps: { paused: false } },
  );
  await waitFor(() => expect(result.current.figures?.votes.total).toBe(12));
  act(() => result.current.receive(figures(595)));
  expect(result.current.figures?.epoch).toBe(595);
  rerender({ paused: true });
  act(() => result.current.receive(figures(596)));
  expect(result.current.figures?.epoch).toBe(595);
  rerender({ paused: false });
  act(() => result.current.receive(figures(597)));
  expect(result.current.figures?.epoch).toBe(597);
  expect(api.get).toHaveBeenCalledTimes(1);
});
test('a delayed initial read cannot replace a newer head response', async () => {
  let resolve!: (value: ActivityFigures) => void;
  api.get.mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const { result } = renderHook(() => usePulseFigures(false));
  await waitFor(() => expect(resolve).toBeTypeOf('function'));
  act(() => result.current.receive(figures(595)));
  await act(async () => resolve(figures(594)));
  expect(result.current.figures?.epoch).toBe(595);
});
test('independent initial failure can be refreshed without dropping previously loaded values on later failure', async () => {
  api.get
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(figures())
    .mockRejectedValueOnce(new Error('offline'));
  const { result } = renderHook(() => usePulseFigures(false));
  await waitFor(() => expect(result.current.error).toBe(true));
  expect(result.current.figures).toBeUndefined();
  await act(async () => result.current.refresh());
  expect(result.current.figures?.epoch).toBe(594);
  await act(async () => result.current.refresh());
  expect(result.current.figures?.epoch).toBe(594);
  expect(result.current.error).toBe(true);
});
