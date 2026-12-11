'use client';
import {
  isNoPollError,
  useProposalPollTally,
} from '@/hooks/useProposalPollTally';
import { supportsPoll } from '@/lib/proposalScope';
import type { DecisionMechanism } from '@/lib/decisionMechanism';
import { DecisionCard, type PollResult } from './DecisionCard';

// Compatibility for the old identity component. A poll record alone does not
// establish that its group uses a DRep poll.
export default function VoteResultsCard({
  poll,
  group,
  isPollLoading,
}: {
  poll?: { attributes?: { bd_proposal_id?: string | number } }[];
  group?: { name: string; mechanism?: DecisionMechanism };
  isPollLoading?: boolean;
}) {
  const id = poll?.[0]?.attributes?.bd_proposal_id;
  const result = useProposalPollTally(
    supportsPoll(group) && id !== null && id !== undefined
      ? String(id)
      : undefined,
  );
  let state: PollResult = { status: 'loading' };
  if (isNoPollError(result.error)) state = { status: 'none' };
  else if (result.isError)
    state = { status: 'failed', retry: () => result.refetch() };
  else if (!isPollLoading && result.data)
    state = { status: 'ready', tally: result.data };
  else if (!isPollLoading && !result.isLoading) state = { status: 'none' };
  return <DecisionCard group={group ?? { name: '' }} poll={state} />;
}
