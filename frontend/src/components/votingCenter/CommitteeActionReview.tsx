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
import { votingCenterKey } from './useVotingCenter';

/** Spec 25 §7.7: below the committee ballot, the live tally and each seated member's vote. */
export function CommitteeActionReview({
  id,
  actionRef,
  credential,
}: {
  id: string;
  actionRef: string;
  credential: string;
}) {
  const t = useTranslations('votingCenter');
  const detail = useQuery({
    queryKey: ['governance-action-detail', id],
    queryFn: () => getGovernanceActionDetail(id),
    retry: false,
  });
  const committee = useQuery({
    queryKey: votingCenterKey(credential, 'committee-review', actionRef),
    queryFn: ({ signal }) => getCommitteeReview(actionRef, signal),
    retry: false,
  });
  const action = detail.data?.kind === 'ok' ? detail.data.data : null;
  return (
    <div className="base_container pb-space-6 grid gap-6">
      <section className="grid gap-3">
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
      <CommitteeMemberVotes data={committee.isError ? null : committee.data} />
      {committee.isError && (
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
    </div>
  );
}
