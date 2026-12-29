'use client';
import { useQuery } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import type {
  DRepRationaleRate,
  RationaleRateState,
} from '../../types/drep-scorecard';

export const rationaleRateQuery = (id: string) => ({
  queryKey: ['drepRationaleRate', id],
  queryFn: async ({ signal }: { signal: AbortSignal }) => {
    const { data } = await axiosInstance.get<DRepRationaleRate>(
      `/dreps/${encodeURIComponent(id)}/rationale-rate`,
      { signal },
    );
    if (
      !data ||
      ![data.snapshotEpoch, data.verified, data.votes].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ) ||
      data.verified > data.votes
    )
      throw new Error('Invalid DRep rationale rate');
    return data;
  },
});

export function useDRepRationaleRate(id: string): RationaleRateState {
  const { data, isLoading } = useQuery({
    ...rationaleRateQuery(id),
    enabled: !!id,
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  if (isLoading) return { kind: 'loading' };
  if (data) return { kind: 'ready', data };
  return { kind: 'unavailable' };
}
