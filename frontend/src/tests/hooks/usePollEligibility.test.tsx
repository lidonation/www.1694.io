import { describe, expect, test, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

const useQuery = vi.fn((options: unknown) => options);
vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQuery(options),
}));
vi.mock('@/auth/sessionState', () => ({ sessionGeneration: () => 7 }));
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));

import {
  pollEligibilityKey,
  usePollEligibility,
} from '@/hooks/usePollEligibility';

describe('usePollEligibility', () => {
  beforeEach(() => useQuery.mockClear());

  test('the detail reader always reads fresh eligibility', () => {
    renderHook(() => usePollEligibility('20'));
    expect(useQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: pollEligibilityKey('20', 7),
        staleTime: 0,
        refetchOnWindowFocus: true,
      }),
    );
  });

  test('list cards share a short-lived cache instead of re-locking every poll on each focus', () => {
    renderHook(() => usePollEligibility('20', { list: true }));
    const options = useQuery.mock.calls[0][0] as Record<string, unknown>;
    expect(options.queryKey).toEqual(['proposalPollEligibility', '20', 7]);
    expect(options.staleTime).toBeGreaterThan(0);
    expect(options.refetchOnWindowFocus).toBe(false);
    expect(options).not.toHaveProperty('gcTime', 0);
  });
});
