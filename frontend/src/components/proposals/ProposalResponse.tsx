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
  closedUpstreamPoll,
  proposalSourceId,
  proposalTitle,
  type ProposalDetail,
} from '@/lib/proposalDetail';
import { QUERY_KEYS } from '@/constants/queryKeys';
import {
  PollResponseError,
  activeResponse,
  allowsResponseMutation,
  type PollEligibility,
  type PollOperation,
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
  if (!supportsPoll(record?.group) || closedUpstreamPoll(record) || !sourceId)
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
type PollMutation =
  | { operation: Exclude<PollOperation, 'withdraw'>; choice: boolean }
  | { operation: 'withdraw' };
const capability = {
  new: 'canRespond',
  change: 'canChange',
  withdraw: 'canWithdraw',
} as const;
/**
 * The write goes ahead only when the fresh server read still grants this
 * operation, matches what the reader reviewed and, for change or withdrawal,
 * still holds the same standing response.
 */
function mayWrite(
  mutation: PollMutation,
  reviewed: PollEligibility | undefined,
  next: PollEligibility,
) {
  if (
    !next[capability[mutation.operation]] ||
    !next.drepId ||
    !reviewed ||
    !samePollReview(reviewed, next)
  )
    return false;
  if (mutation.operation === 'new') return next.reason === null;
  const own = activeResponse(next);
  return (
    allowsResponseMutation(next.reason) &&
    !!own &&
    own.id === reviewed.response?.id &&
    own.vote_result === reviewed.response?.vote_result
  );
}
/**
 * After an unknown write result, only a matching usable read proves the write
 * landed: an empty expired-sign-in read is not evidence of deletion.
 */
function landed(
  mutation: PollMutation,
  next: PollEligibility,
  latest: PollEligibility | undefined,
) {
  if (!latest || !samePollReview(next, latest)) return false;
  if (mutation.operation === 'withdraw')
    return (
      latest.reason === null && latest.canRespond && !activeResponse(latest)
    );
  return activeResponse(latest)?.vote_result === mutation.choice;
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
  const mutate = async (mutation: PollMutation) => {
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
    if (!next.pollId || !mayWrite(mutation, reviewed, next))
      throw new PollResponseError('changed');
    try {
      if (mutation.operation === 'withdraw') await withdrawPollResponse(id);
      else if (mutation.operation === 'change')
        await changePollResponse(id, mutation.choice);
      else
        await postProposalVote(id, {
          bd_poll_id: next.pollId,
          vote_result: mutation.choice,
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
      if (landed(mutation, next, latest)) return;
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
        if (mutation.operation === 'withdraw') {
          // The deleted response must not survive in any cache: drop private
          // copies and clear public poll data before its single reread.
          const userVote = [QUERY_KEYS.getUserProposalVoteKey];
          await client.cancelQueries({ queryKey: userVote });
          client.removeQueries({ queryKey: userVote });
          client.removeQueries({
            queryKey: [QUERY_KEYS.proposalPollEligibility, id],
            type: 'inactive',
          });
          await Promise.all([
            client.resetQueries({
              queryKey: [QUERY_KEYS.proposalPollTally, id],
            }),
            client.resetQueries({
              queryKey: [QUERY_KEYS.getActionProposalPollKey],
            }),
            client.invalidateQueries({
              queryKey: [QUERY_KEYS.getActionsProposalsKey],
            }),
          ]);
        } else
          await Promise.all(
            [
              QUERY_KEYS.proposalPollTally,
              QUERY_KEYS.getActionProposalPollKey,
              QUERY_KEYS.getUserProposalVoteKey,
              QUERY_KEYS.getActionsProposalsKey,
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
      onPublish={(choice) => mutate({ operation: 'new', choice })}
      onChange={(choice) => mutate({ operation: 'change', choice })}
      onWithdraw={() => mutate({ operation: 'withdraw' })}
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
