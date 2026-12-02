'use client';
import { useAuth } from '@/context/authContext';
import { useProposalPollTally } from '@/hooks/useProposalPollTally';
import { CycleProposalCard } from '@/components/molecules/CycleProposalCard';
import type {
  CycleProposal,
  ProposalCardContext,
  CardPoll,
} from '@/services/requests/getActionsProposals';
import { profileLookupId as drepIdentity } from '@/lib/profileRoute';

export function ConnectedProposalCard({
  proposal,
  context,
}: {
  proposal: CycleProposal;
  context: ProposalCardContext;
}) {
  const { isAuthenticated, accountInfo } = useAuth();
  const enabled =
    context.mechanism === 'drep-poll' &&
    proposal.kind === 'proposal' &&
    Boolean(proposal.poll);
  const pollProposalId =
    proposal.poll?.proposalId ??
    (/^[1-9]\d{0,14}$/.test(proposal.id) ? proposal.id : undefined);
  const result = useProposalPollTally(enabled ? pollProposalId : undefined);
  const tally =
    enabled &&
    pollProposalId &&
    result.data?.proposalId === pollProposalId &&
    !result.isError
      ? result.data
      : undefined;
  const drep = accountInfo?.dRepInfo;
  const ownId =
    isAuthenticated && drep?.isDRep
      ? drepIdentity(drep.dRepIdBech32 ?? drep.dRepId ?? '')
      : null;
  const own =
    ownId &&
    tally?.responders.find(
      (row) => !row.withdrawn && drepIdentity(row.drepId) === ownId,
    );
  const poll: CardPoll | undefined = tally
    ? {
        state: tally.state,
        yesShare: tally.yes.sharePercent,
        noShare: tally.no.sharePercent,
        responses: tally.yes.count + tally.no.count,
        ...(ownId && !result.isFetching
          ? {
              ownResponse: own
                ? own.vote
                  ? ('yes' as const)
                  : ('no' as const)
                : null,
            }
          : {}),
      }
    : enabled && result.isError && proposal.poll
      ? {
          state: 'unavailable',
          yesShare: null,
          noShare: null,
          responses: proposal.poll.responses,
        }
      : enabled &&
          !pollProposalId &&
          context.cycleState === 'closed' &&
          proposal.poll
        ? {
            state: 'pending',
            yesShare: null,
            noShare: null,
            responses: proposal.poll.responses,
          }
        : undefined;
  return (
    <CycleProposalCard proposal={proposal} context={context} poll={poll} />
  );
}
