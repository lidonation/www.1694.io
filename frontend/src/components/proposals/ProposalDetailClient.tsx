'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getProposalDetail } from '@/services/requests/getProposalDetail';
import {
  catalystRecordSchema,
  type ProposalDetailResult,
} from '@/lib/proposalDetail';
import { useUserParticipationQuery } from '@/hooks/useUserCatalystParticipationQuery';
import { getActionProposalPoll } from '@/services/requests/getActionProposalPoll';
import axiosInstance from '@/services/axiosInstance';
import { isAxiosError } from 'axios';
import { ProposalPage, type PollState } from './ProposalPage';

export function ProposalDetailClient({
  id,
  seed,
  canonicalUrl,
}: {
  id: string;
  seed: ProposalDetailResult;
  canonicalUrl?: string;
}) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['proposal-detail-page', id],
    queryFn: async () => {
      const next = await getProposalDetail(id);
      const previous = client.getQueryData<ProposalDetailResult>([
        'proposal-detail-page',
        id,
      ]);
      return next.status === 'failed' && previous?.status === 'found'
        ? {
            status: 'found' as const,
            value: { ...previous.value, sourceFailed: true },
          }
        : next;
    },
    initialData: seed,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const detail = query.data.status === 'found' ? query.data.value : undefined;
  const record = detail?.record;
  const username =
    detail?.document?.attributes.creator?.data?.attributes.govtool_username ??
    '';
  const catalyst = useUserParticipationQuery(username);
  const documentId =
    detail?.document?.id ?? (detail?.document ? id : undefined);
  const pollId = /^[1-9]\d{0,14}$/.test(String(documentId))
    ? Number(documentId)
    : undefined;
  const poll = useQuery({
    queryKey: ['proposal-detail-poll-presence', pollId],
    enabled: record?.group.mechanism.kind === 'drep-poll' && !!pollId,
    queryFn: async () => {
      try {
        return (await getActionProposalPoll(pollId!))?.data
          ? ('available' as const)
          : ('none' as const);
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404)
          return 'none' as const;
        throw error;
      }
    },
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
  const freshness = useQuery({
    queryKey: ['cycle-freshness', record?.group.slug, record?.cycle.slug],
    enabled: record?.cycle.state === 'open',
    queryFn: async () =>
      (
        await axiosInstance.get<{ stale: boolean }>(
          '/actions-proposals/freshness',
          { params: { group: record!.group.slug, cycle: record!.cycle.slug } },
        )
      ).data,
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
  const metrics = catalystRecordSchema.safeParse(catalyst.data);
  let pollState: PollState | undefined = poll.data;
  if (poll.isFetching) pollState = 'loading';
  else if (poll.isError) pollState = 'failed';
  return (
    <ProposalPage
      id={id}
      canonicalUrl={canonicalUrl}
      catalyst={metrics.success ? metrics.data : undefined}
      pollState={pollState}
      freshness={{
        stale: freshness.data?.stale ?? record?.cycle.stale,
        failed: freshness.isError,
      }}
      result={query.data}
      loading={query.isFetching && query.data.status !== 'found'}
      onRetry={() => query.refetch()}
    />
  );
}
