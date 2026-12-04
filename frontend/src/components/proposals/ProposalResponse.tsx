'use client';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import { usePollGovtoolSignIn } from '@/hooks/usePollGovtoolSignIn';
import {
  getPollEligibility,
  pollEligibilityKey,
  usePollEligibility,
} from '@/hooks/usePollEligibility';
import {
  changePollResponse,
  withdrawPollResponse,
} from '@/services/requests/changePollResponse';
import { postProposalVote } from '@/services/requests/postProposalVote';
import { supportsPoll } from '@/lib/proposalScope';
import {
  proposalSourceId,
  proposalTitle,
  type ProposalDetail,
} from '@/lib/proposalDetail';
import { PollResponseError, type PollEligibility } from '@/lib/pollResponse';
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
  const key = pollEligibilityKey(id, generation);
  const query = usePollEligibility(id);
  const current = () => {
    if (generation !== sessionGeneration())
      throw new PollResponseError('ended');
  };
  const refresh = async () => {
    const next = await getPollEligibility(id);
    current();
    client.setQueryData(key, next);
    return next;
  };
  const mutate = async (
    operation: 'new' | 'change' | 'withdraw',
    choice?: boolean,
  ) => {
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
      !(operation === 'new'
        ? next.canRespond
        : operation === 'change'
          ? next.canChange
          : next.canWithdraw) ||
      !(operation === 'new'
        ? next.reason === null
        : [null, 'already_responded'].includes(next.reason)) ||
      !next.drepId ||
      !next.pollId ||
      !reviewed ||
      !samePollReview(reviewed, next) ||
      (operation !== 'new' &&
        (!next.response ||
          next.response.withdrawn ||
          next.response.id !== reviewed.response?.id ||
          next.response.vote_result !== reviewed.response?.vote_result))
    )
      throw new PollResponseError('changed');
    try {
      if (operation === 'withdraw') await withdrawPollResponse(id);
      else if (operation === 'change') await changePollResponse(id, choice!);
      else
        await postProposalVote(id, {
          bd_poll_id: next.pollId,
          vote_result: choice!,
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
      if (
        latest &&
        samePollReview(next, latest) &&
        (operation === 'withdraw'
          ? latest.reason === null &&
            latest.canRespond &&
            (!latest.response || latest.response.withdrawn)
          : latest.response?.vote_result === choice &&
            !latest.response.withdrawn)
      )
        return;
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
        if (operation === 'withdraw') {
          await client.cancelQueries({ queryKey: ['getUserProposalVoteKey'] });
          client.removeQueries({ queryKey: ['getUserProposalVoteKey'] });
          client.removeQueries({
            queryKey: ['proposalPollEligibility', id],
            type: 'inactive',
          });
          await client.resetQueries({ queryKey: ['proposalPollTally', id] });
          await client.resetQueries({ queryKey: ['getActionProposalPollKey'] });
        }
        await Promise.all(
          [
            'proposalPollTally',
            'getActionProposalPollKey',
            'getUserProposalVoteKey',
            'getActionsProposalsKey',
          ].map((name) => client.invalidateQueries({ queryKey: [name] })),
        );
        await client.invalidateQueries({ queryKey: key });
      }
    }
  };
  return (
    <PollResponse
      key={`${id}:${generation}:${detail.record?.cycle.slug}:${proposalTitle(detail)}`}
      proposal={proposalTitle(detail)}
      cycle={detail.record?.cycle.label ?? ''}
      eligibility={query.data}
      loading={query.isPending}
      closed={detail.record?.cycle.state === 'closed'}
      resultHref="#decision"
      onRetry={() => query.refetch()}
      onSignIn={() => requestSignIn()}
      onPublish={(choice) => mutate('new', choice)}
      onChange={(choice) => mutate('change', choice)}
      onWithdraw={() => mutate('withdraw')}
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
