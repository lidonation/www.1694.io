'use client';

import { useTranslations } from 'next-intl';
import { absentVoteKey, isCountedVote } from '@/lib/governanceReference';
import { Badge } from '@/components/ui/Badge';
import type { BadgeMark, StatusKind } from '@/components/ui/feedback.types';
import { voteBadgeStyles } from './VoteBadge';
import type {
  GovernanceReference,
  ReferenceStatus,
  ReferenceVote,
} from '@/lib/governanceReference.types';

const votes: Record<ReferenceVote, { kind: StatusKind; mark?: BadgeMark }> = {
  yes: voteBadgeStyles.yes,
  no: voteBadgeStyles.no,
  abstain: voteBadgeStyles.abstain,
  countedAbstain: voteBadgeStyles.abstain,
  countedYes: voteBadgeStyles.yes,
  countedNo: voteBadgeStyles.no,
  notVoted: voteBadgeStyles.didNotVote,
};

const statuses: Record<ReferenceStatus, StatusKind> = {
  voting_open: 'info',
  ratified: 'success',
  enacted: 'success',
  expired: 'neutral',
  dropped: 'neutral',
  unknown: 'warning',
};

/** The vote, the type of action and its status, each a word with a mark. */
export function ReferenceLabels({
  reference,
  showStatus = true,
  showVote = true,
}: {
  reference: Pick<
    GovernanceReference,
    'vote' | 'type' | 'status' | 'openUntilEpoch'
  >;
  showStatus?: boolean;
  showVote?: boolean;
}) {
  const t = useTranslations('governanceReference');
  const { vote, type, status, openUntilEpoch } = reference;
  let statusWord = t(`status.${status}`, { epoch: String(openUntilEpoch) });
  if (status === 'voting_open' && openUntilEpoch === null)
    statusWord = t('status.votingOpen');
  return (
    <ul
      data-reference-labels=""
      aria-label={t('labels')}
      className="gap-space-2 m-0 flex min-w-0 list-none flex-wrap items-center p-0"
    >
      {showVote && (
        <li className="inline-flex min-w-0">
          <Badge
            {...votes[vote]}
            outlined={vote === 'notVoted' || isCountedVote(vote)}
          >
            {t(`vote.${vote === 'notVoted' ? absentVoteKey(status) : vote}`)}
          </Badge>
        </li>
      )}
      <li className="inline-flex min-w-0">
        <Badge kind="neutral">{t(`type.${type}`)}</Badge>
      </li>
      {showStatus ? (
        <li className="inline-flex min-w-0">
          <Badge kind={statuses[status]}>{statusWord}</Badge>
        </li>
      ) : null}
    </ul>
  );
}
