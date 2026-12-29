'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import { Link } from '@/components/ui/Link';
import { Button } from '@/components/ui/Button';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { getCommitteeReview } from '@/services/requests/committeeReview';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import { CommitteeMemberVotes } from './CommitteeMemberVotes';
import { ActionSentiment } from './ActionSentiment';
import { votingCenterKey } from './useVotingCenter';

/** Spec 25 §7.7: below the committee ballot, the live tally and each seated member's vote. */
export function CommitteeActionReview({
  id,
  actionRef,
  credential,
  role = 'committee',
}: {
  id: string;
  actionRef: string;
  credential: string;
  role?: 'drep' | 'spo' | 'committee';
}) {
  const t = useTranslations('votingCenter');
  const detail = useQuery({
    queryKey: ['governance-action-detail', id],
    queryFn: () => getGovernanceActionDetail(id),
    retry: false,
  });
  const committee = useQuery({
    queryKey: votingCenterKey(credential, 'committee-review', actionRef),
    enabled: role === 'committee',
    queryFn: ({ signal }) => getCommitteeReview(actionRef, signal),
    retry: false,
  });
  const action = detail.data?.kind === 'ok' ? detail.data.data : null;
  return (
    <div className="base_container pb-space-6 gap-space-5 grid">
      <section className="gap-space-3 grid">
        <h2 className="type-title-md">
          {action?.title ?? t('review.actionHeading')}
        </h2>
        <h3 className="type-title-sm">{t('review.liveTally')}</h3>
        {action ? (
          <GovernanceTallyRows
            tally={action.votes}
            infoAction={action.type === 'info'}
            stacked
          />
        ) : (
          <p className="type-body-small text-text-secondary">
            {t(detail.isPending ? 'review.loading' : 'review.thresholdUnknown')}
          </p>
        )}
        <div>
          <Link href={`${governanceActionPath}/${id}`} arrow>
            {t('review.fullAction')}
          </Link>
        </div>
      </section>
      {role === 'committee' && (
        <CommitteeMemberVotes
          data={committee.isError ? null : committee.data}
        />
      )}
      {role === 'committee' && committee.isError && (
        <div>
          <Button
            variant="secondary"
            disabled={committee.isFetching}
            onClick={() => void committee.refetch()}
          >
            {t('review.failed.retry')}
          </Button>
        </div>
      )}
      <ActionSentiment action={actionRef} role={role} credential={credential} />
    </div>
  );
}
