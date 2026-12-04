'use client';
import { useQuery } from '@tanstack/react-query';
import { sessionGeneration } from '@/auth/sessionState';
import axiosInstance from '@/services/axiosInstance';
import { pollEligibilitySchema } from '@/lib/pollResponse';
import { QUERY_KEYS } from '@/constants/queryKeys';
const LIST_STALE_MS = 60_000;
export const pollEligibilityKey = (
  id: string | undefined,
  generation: number | null,
) => [QUERY_KEYS.proposalPollEligibility, id, generation] as const;
export const getPollEligibility = async (id: string, signal?: AbortSignal) =>
  pollEligibilitySchema.parse(
    (
      await axiosInstance.get(`/actions-proposals/${id}/eligibility`, {
        signal,
        headers: { 'Cache-Control': 'no-store' },
      })
    ).data,
  );
/**
 * The detail reader always rereads before acting. List cards only show a
 * participation badge, so they share a short cache: each read opens a locked
 * registry transaction server-side, and a page holds a dozen cards.
 */
export function usePollEligibility(
  id: string | undefined,
  { list = false }: { list?: boolean } = {},
) {
  const generation = sessionGeneration();
  return useQuery({
    queryKey: pollEligibilityKey(id, generation),
    queryFn: ({ signal }) => getPollEligibility(id!, signal),
    enabled: !!id,
    retry: false,
    ...(list
      ? { staleTime: LIST_STALE_MS, refetchOnWindowFocus: false }
      : { staleTime: 0, refetchOnWindowFocus: true, gcTime: 0 }),
  });
}
