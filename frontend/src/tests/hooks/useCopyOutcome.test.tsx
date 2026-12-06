import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useCopyOutcome } from '@/hooks/useCopyOutcome';

const writeText = vi.fn<(text: string) => Promise<void>>();
beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
});
afterEach(() => {
  vi.useRealTimers();
  writeText.mockReset();
});

test('reports a copy, then clears the outcome after four seconds', async () => {
  writeText.mockResolvedValue();
  const { result } = renderHook(() => useCopyOutcome());
  await act(() => result.current.copy('addr_test_whole'));
  expect(writeText).toHaveBeenCalledWith('addr_test_whole');
  expect(result.current.outcome).toBe('copied');
  act(() => vi.advanceTimersByTime(4000));
  expect(result.current.outcome).toBeNull();
});

test('reports a refused copy and ignores a result that lands after unmount', async () => {
  writeText.mockRejectedValue(new Error('denied'));
  const { result, unmount } = renderHook(() => useCopyOutcome());
  await act(() => result.current.copy('addr_test_whole'));
  expect(result.current.outcome).toBe('copyFailed');
  let resolve = () => {};
  writeText.mockReturnValue(new Promise<void>((r) => (resolve = r)));
  const late = result.current.copy('addr_test_whole');
  unmount();
  resolve();
  await late;
  expect(vi.getTimerCount()).toBe(0);
});
