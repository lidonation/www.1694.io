'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getProposalDetail } from '@/services/requests/getProposalDetail';
import {
  catalystRecordSchema,
  type ProposalDetailResult,
  type ProposalSlots,
} from '@/lib/proposalDetail';
import { useUserParticipationQuery } from '@/hooks/useUserCatalystParticipationQuery';
import { savedPageTime } from '@/lib/offline/savedView';
import { UnreachableError } from '@/lib/offline/rules';
import axiosInstance from '@/services/axiosInstance';
import { ProposalPage } from './ProposalPage';
import { ProposalDecision } from './ProposalDecision';
import { ProposalResponse } from './ProposalResponse';
import ProposalComments from './ProposalComments';
import { OfflineCopy, OfflineGone } from '@/components/offline/OfflineCopy';
import { OnlinePart } from '@/components/offline/OnlineOnly';
import { useCommentTranslations } from './useCommentTranslations';
import { ArchivedBudgetComments } from './ArchivedBudgetComments';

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
  const commentText = useCommentTranslations();
  const query = useQuery({
    queryKey: ['proposal-detail-page', id],
    queryFn: async () => {
      const next = await getProposalDetail(id);
      const previous = client.getQueryData<ProposalDetailResult>([
        'proposal-detail-page',
        id,
      ]);
      // Failing keeps the earlier copy and the time it was read.
      if (next.status === 'failed' && previous?.status === 'found')
        throw new UnreachableError();
      return next;
    },
    initialData: seed,
    initialDataUpdatedAt: savedPageTime,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const result: ProposalDetailResult =
    query.isError && query.data.status === 'found'
      ? { status: 'found', value: { ...query.data.value, sourceFailed: true } }
      : query.data;
  const detail = result.status === 'found' ? result.value : undefined;
  const record = detail?.record;
  const username =
    detail?.document?.attributes.creator?.data?.attributes.govtool_username ??
    '';
  const catalyst = useUserParticipationQuery(username);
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
  const response =
    detail && !detail.archive ? (
      <ProposalResponse key={id} id={id} detail={detail} />
    ) : undefined;
  let comments: ProposalSlots['comments'];
  if (detail?.archive) {
    comments = (
      <OnlinePart title={commentText('titleUncounted')}>
        <ArchivedBudgetComments key={id} id={id} />
      </OnlinePart>
    );
  } else if (detail) {
    comments = (
      <OnlinePart title={commentText('titleUncounted')}>
        <ProposalComments key={id} id={id} detail={detail} />
      </OnlinePart>
    );
  }
  return (
    <>
      {seed.status === 'found' && (
        <OfflineCopy
          stale={Boolean(
            seed.value.record?.cycle.stale || seed.value.sourceFailed,
          )}
        />
      )}
      {seed.status === 'not-found' && <OfflineGone />}
      <ProposalPage
        id={id}
        canonicalUrl={canonicalUrl}
        catalyst={metrics.success ? metrics.data : undefined}
        slots={{
          comments,
          response,
          ownResponse: response,
          decision:
            detail && !detail.archive ? (
              <ProposalDecision key={id} id={id} detail={detail} />
            ) : undefined,
        }}
        freshness={{
          stale: freshness.data?.stale ?? record?.cycle.stale,
          failed: freshness.isError,
        }}
        result={result}
        loading={query.isFetching && query.data.status !== 'found'}
        onRetry={() => query.refetch()}
      />
    </>
  );
}
