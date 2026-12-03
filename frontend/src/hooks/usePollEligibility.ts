'use client';
import { useQuery } from '@tanstack/react-query';
import { sessionGeneration } from '@/auth/sessionState';
import axiosInstance from '@/services/axiosInstance';
import { pollEligibilitySchema } from '@/lib/pollResponse';
export const getPollEligibility = async (id: string, signal?: AbortSignal) =>
  pollEligibilitySchema.parse(
    (
      await axiosInstance.get(`/actions-proposals/${id}/eligibility`, {
        signal,
        headers: { 'Cache-Control': 'no-store' },
      })
    ).data,
  );
export function usePollEligibility(id: string | undefined) {
  const generation = sessionGeneration();
  return useQuery({
    queryKey: ['proposalPollEligibility', id, generation],
    queryFn: ({ signal }) => getPollEligibility(id!, signal),
    enabled: !!id,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
    gcTime: 0,
  });
}
