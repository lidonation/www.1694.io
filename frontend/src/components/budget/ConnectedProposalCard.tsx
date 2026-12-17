'use client';
import { useAuth } from '@/context/authContext';
import { useProposalPollTally } from '@/hooks/useProposalPollTally';
import { isPollMechanism } from '@/lib/proposalScope';
import { CycleProposalCard } from '@/components/molecules/CycleProposalCard';
import type {
  CycleProposal,
  ProposalCardContext,
  CardPoll,
} from '@/services/requests/getActionsProposals';
import { usePollEligibility } from '@/hooks/usePollEligibility';
import { pollProviderId } from '@/lib/cycleProposalList';
import { activeResponse } from '@/lib/pollResponse';

export function ConnectedProposalCard({
  proposal,
  context,
  snapshotPending = false,
}: {
  proposal: CycleProposal;
  context: ProposalCardContext;
  snapshotPending?: boolean;
}) {
  const { isAuthenticated } = useAuth();
  const enabled =
    !snapshotPending &&
    !proposal.upstream &&
    isPollMechanism(context.mechanism) &&
    proposal.kind === 'proposal' &&
    Boolean(proposal.poll);
  const pollProposalId =
    proposal.poll?.proposalId ??
    (pollProviderId.test(proposal.id) ? proposal.id : undefined);
  const result = useProposalPollTally(enabled ? pollProposalId : undefined);
  const tally =
    enabled &&
    pollProposalId &&
    result.data?.proposalId === pollProposalId &&
    !result.isError
      ? result.data
      : undefined;
  const eligibility = usePollEligibility(
    enabled && isAuthenticated ? pollProposalId : undefined,
    { list: true },
  );
  const reader =
    !eligibility.isFetching && !eligibility.isError
      ? eligibility.data
      : undefined;
  const knownDrep =
    !!reader?.drepId && (reader.canRespond || !!reader.response);
  const own = activeResponse(reader);
  let poll: CardPoll | undefined;
  if (
    !proposal.upstream &&
    snapshotPending &&
    context.cycleState === 'closed' &&
    proposal.poll
  ) {
    poll = {
      state: 'pending',
      yesShare: null,
      noShare: null,
      responses: proposal.poll.responses,
    };
  } else if (tally) {
    poll = {
      state: tally.state,
      yesShare: tally.yes.sharePercent,
      noShare: tally.no.sharePercent,
      responses: tally.yes.count + tally.no.count,
    };
    if (knownDrep && !result.isFetching) {
      poll.ownResponse = null;
      if (own) poll.ownResponse = own.vote_result ? 'yes' : 'no';
    }
  } else if (enabled && proposal.poll) {
    const unavailable = result.isError;
    const unmappedClosed = !pollProposalId && context.cycleState === 'closed';
    if (unavailable || unmappedClosed)
      poll = {
        state: unavailable ? 'unavailable' : 'pending',
        yesShare: null,
        noShare: null,
        responses: proposal.poll.responses,
      };
  }
  return (
    <CycleProposalCard proposal={proposal} context={context} poll={poll} />
  );
}
