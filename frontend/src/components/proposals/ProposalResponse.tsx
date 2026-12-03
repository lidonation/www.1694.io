'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import { usePollGovtoolSignIn } from '@/hooks/usePollGovtoolSignIn';
import axiosInstance from '@/services/axiosInstance';
import { postProposalVote } from '@/services/requests/postProposalVote';
import { supportsPoll } from '@/lib/proposalScope';
import {
  proposalSourceId,
  proposalTitle,
  type ProposalDetail,
} from '@/lib/proposalDetail';
import {
  PollResponseError,
  pollEligibilitySchema,
  type PollEligibility,
} from '@/lib/pollResponse';
import { PollResponse } from './PollResponse';
export function ProposalResponse({
  id,
  detail,
}: {
  id: string;
  detail: ProposalDetail;
}) {
  const record = detail.record;
  const sourceId = record?.poll?.proposalId ?? proposalSourceId(detail, id);
  if (!supportsPoll(record?.group) || record?.historicalPoll || !sourceId)
    return null;
  return (
    <CurrentProposalResponse key={sourceId} id={sourceId} detail={detail} />
  );
}
export function samePollReview(a: PollEligibility, b: PollEligibility) {
  return [
    'drepId',
    'drepName',
    'network',
    'publishedTo',
    'pollId',
    'votingPowerAda',
  ].every(
    (key) =>
      a[key as keyof PollEligibility] === b[key as keyof PollEligibility],
  );
}
function CurrentProposalResponse({
  id,
  detail,
}: {
  id: string;
  detail: ProposalDetail;
}) {
  const { requestSignIn } = useAuth();
  const generation = sessionGeneration();
  const client = useQueryClient();
  const signIn = usePollGovtoolSignIn();
  const key = ['proposalPollEligibility', id, generation];
  const read = async (signal?: AbortSignal) =>
    pollEligibilitySchema.parse(
      (
        await axiosInstance.get(`/actions-proposals/${id}/eligibility`, {
          signal,
          headers: { 'Cache-Control': 'no-store' },
        })
      ).data,
    );
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => read(signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
    gcTime: 0,
  });
  const current = () => {
    if (generation !== sessionGeneration())
      throw new PollResponseError('ended');
  };
  const refresh = async () => {
    const next = await read();
    current();
    client.setQueryData(key, next);
    return next;
  };
  const publish = async (choice: boolean) => {
    current();
    const reviewed = query.data;
    let next: PollEligibility;
    try {
      next = await refresh();
    } catch {
      throw new PollResponseError('changed');
    }
    if (next.reason === 'poll_closed') throw new PollResponseError('closed');
    if (next.reason === 'signed_out') {
      requestSignIn();
      throw new PollResponseError('ended');
    }
    if (next.reason === 'govtool_sign_in_needed')
      throw new PollResponseError('ended');
    if (
      !next.canRespond ||
      !next.drepId ||
      !next.pollId ||
      !reviewed ||
      !samePollReview(reviewed, next)
    )
      throw new PollResponseError('changed');
    try {
      await postProposalVote(id, {
        bd_poll_id: next.pollId,
        vote_result: choice,
      });
      current();
    } catch (error) {
      current();
      let latest: PollEligibility | undefined;
      try {
        latest = await refresh();
      } catch {
        /* An unknown write result must not become a retryable refusal. */
      }
      if (latest?.response?.vote_result === choice) return;
      if (latest?.reason === 'poll_closed')
        throw new PollResponseError('closed');
      if (isAxiosError(error)) {
        if (
          error.response?.status === 401 ||
          latest?.reason === 'govtool_sign_in_needed'
        )
          throw new PollResponseError('ended');
        if ([400, 403, 404].includes(error.response?.status))
          throw new PollResponseError('not-published');
      }
      throw new PollResponseError('uncertain');
    } finally {
      if (generation === sessionGeneration()) {
        await Promise.all(
          [
            'proposalPollTally',
            'getActionProposalPollKey',
            'getUserProposalVoteKey',
            'getActionsProposalsKey',
            'cycle-proposals',
            'proposal-list',
          ].map((name) => client.invalidateQueries({ queryKey: [name] })),
        );
        await client.invalidateQueries({ queryKey: key });
      }
    }
  };
  return (
    <PollResponse
      key={`${id}:${generation}`}
      proposal={proposalTitle(detail)}
      cycle={detail.record?.cycle.label ?? ''}
      eligibility={query.data}
      loading={query.isPending}
      closed={detail.record?.cycle.state === 'closed'}
      resultHref="#decision"
      onRetry={() => query.refetch()}
      onSignIn={() => requestSignIn()}
      onPublish={publish}
      onGovtoolSignIn={async (progress, signal) => {
        if (!query.data) throw new PollResponseError('ended');
        current();
        await signIn(query.data, progress, signal);
        current();
        if (signal.aborted) throw new PollResponseError('declined');
        await refresh();
      }}
    />
  );
}
