'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import type { ReviewCounts } from '@/services/requests/reviewer';

/** Who is asking: every review query is keyed by it, so another account never sees a cached answer. */
export function useReviewSession() {
  const auth = useAuth();
  const stake = auth.isAuthenticated
    ? (auth.accountInfo?.stakeKeyBech32 ?? null)
    : null;
  return {
    settling: auth.isAuthenticating || Boolean(auth.sessionChange),
    identity: stake ? `${stake}:${sessionGeneration()}` : 'anonymous',
    stake,
  };
}

export const reviewKey = (identity: string, ...rest: unknown[]) => [
  'review',
  identity,
  ...rest,
];

/** Counts for the account menu and the column; null means not on the reviewers' list. */
export function useReviewCounts(enabled = true) {
  const { identity, settling } = useReviewSession();
  return useQuery<ReviewCounts | null>({
    queryKey: reviewKey(identity, 'counts'),
    queryFn: async ({ signal }) => {
      const { getReviewCounts, reviewNotFound } =
        await import('@/services/requests/reviewer');
      try {
        return await getReviewCounts(signal);
      } catch (error) {
        if (reviewNotFound(error)) return null;
        throw error;
      }
    },
    enabled: enabled && !settling,
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });
}

/** After a decision: the counts and every list read again. */
export function useReviewRefresh() {
  const client = useQueryClient();
  const { identity } = useReviewSession();
  return () => client.invalidateQueries({ queryKey: reviewKey(identity) });
}
