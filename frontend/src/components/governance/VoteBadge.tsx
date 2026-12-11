import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import type { BadgeMark, StatusKind } from '@/components/ui/feedback.types';
import type { GovernanceActionVote } from '@/services/requests/governanceActions.contract';

export type CastVote = NonNullable<GovernanceActionVote['vote']>;
type VoteKey = CastVote | 'didNotVote';

// Marks follow the board: a dot for Yes, a square for No, a dash for Abstain
// and a ring for no vote, so the four differ by shape as well as colour.
export const voteBadgeStyles: Record<
  VoteKey,
  { kind: StatusKind; mark?: BadgeMark }
> = {
  yes: { kind: 'success' },
  no: { kind: 'danger' },
  abstain: { kind: 'neutral', mark: 'dash' },
  didNotVote: { kind: 'neutral', mark: 'ring' },
};

/** A voter's vote on one action as a word with a mark; null did not vote. */
export function VoteBadge({ vote }: { vote: CastVote | null }) {
  const t = useTranslations('votesTab');
  const reference = useTranslations('governanceReference.vote');
  const key: VoteKey = vote ?? 'didNotVote';
  return (
    <Badge {...voteBadgeStyles[key]} outlined={vote === null}>
      {key === 'didNotVote' ? reference('notVoted') : t(key)}
    </Badge>
  );
}
