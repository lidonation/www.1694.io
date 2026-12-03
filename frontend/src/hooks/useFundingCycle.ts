import { queryOptions } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import type { ProposalFrameSeed } from '@/lib/fundingGroups';

type FundingCycleDetail = NonNullable<ProposalFrameSeed['detail']>;

/**
 * One definition of the group/cycle metadata read, shared by the proposals
 * frame and the cycle summary so both observers of the cache key agree on its
 * request, data shape and staleness.
 */
export function fundingCycleQuery(group?: string, cycle?: string) {
  return queryOptions({
    queryKey: ['funding-cycle', group, cycle],
    enabled: Boolean(group && cycle),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) =>
      (
        await axiosInstance.get<FundingCycleDetail>(
          `/funding-groups/${encodeURIComponent(group!)}/cycles/${encodeURIComponent(cycle!)}`,
          { signal },
        )
      ).data,
  });
}
