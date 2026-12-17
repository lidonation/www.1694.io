import type { QueueAction } from '@/services/requests/votingCenter';
import type { BallotEntry } from '@/services/requests/votingCenterBallot';

/** A change in delegator sentiment is not itself a change of vote. */
export function pendingVotes(
  entries: readonly BallotEntry[],
  actions: readonly QueueAction[],
) {
  const recorded = new Map(
    actions.map((row) => [
      row.action,
      row.vote?.choice ??
        (row.status.kind === 'open' ? undefined : row.status.vote),
    ]),
  );
  return entries.filter(
    (entry) => entry.inBallot && recorded.get(entry.action) !== entry.choice,
  );
}
