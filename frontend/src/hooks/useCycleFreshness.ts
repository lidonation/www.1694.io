'use client';
import { useQuery } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import type { ProposalDetail } from '@/lib/proposalDetail';

type Freshness = {
  final: boolean;
  stale: boolean;
  readAt: string | null;
  basis: string;
};

/** One definition of the freshness read, shared by the list, the detail page and saved items. */
export const cycleFreshnessQuery = (group?: string, cycle?: string) => ({
  queryKey: ['cycle-freshness', group, cycle],
  queryFn: async () =>
    (
      await axiosInstance.get<Freshness>('/actions-proposals/freshness', {
        params: { group, cycle },
      })
    ).data,
});

/** Whether the figures of an open cycle are behind their source. */
export const useCycleFreshness = (
  record: ProposalDetail['record'] | undefined,
) =>
  useQuery({
    ...cycleFreshnessQuery(record?.group.slug, record?.cycle.slug),
    enabled: record?.cycle.state === 'open',
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
