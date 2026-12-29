'use client';
import { useQuery } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import type { ProposalDetail } from '@/lib/proposalDetail';

type Record = ProposalDetail['record'];

export const cycleFreshnessQuery = (record: Record | undefined) => ({
  queryKey: ['cycle-freshness', record?.group.slug, record?.cycle.slug],
  queryFn: async () =>
    (
      await axiosInstance.get<{ stale: boolean }>(
        '/actions-proposals/freshness',
        { params: { group: record!.group.slug, cycle: record!.cycle.slug } },
      )
    ).data,
});

/** Whether the figures of an open cycle are behind their source. */
export const useCycleFreshness = (record: Record | undefined) =>
  useQuery({
    ...cycleFreshnessQuery(record),
    enabled: record?.cycle.state === 'open',
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
