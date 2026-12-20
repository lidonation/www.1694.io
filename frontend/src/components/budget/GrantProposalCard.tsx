'use client';
import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { headerDestinations } from '@/components/layout/header.types';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { Amount } from '@/components/molecules/CycleProposalCard';
import { milestoneProgress } from '@/lib/grantRecord';
import type { CycleProposal } from '@/services/requests/getActionsProposals';
import { grantStateKind } from './grantState';

export function GrantProposalCard({ proposal }: { proposal: CycleProposal }) {
  const t = useTranslations('grants');
  const titleId = useId();
  const grant = proposal.grant;
  if (!grant) return null;
  const progress = milestoneProgress(grant);
  const href = `${headerDestinations.offChain}/${encodeURIComponent(proposal.id)}?${new URLSearchParams({ group: proposal.group, cycle: proposal.cycle })}`;
  return (
    <article
      aria-labelledby={titleId}
      data-proposal-card
      data-grant-card
      className="border-border-subtle bg-surface-raised rounded-medium gap-space-4 p-space-5 focus-within:outline-focus-ring relative flex h-full min-w-0 flex-col border wrap-anywhere focus-within:outline-2 focus-within:outline-offset-2 [&_a]:relative [&_a]:z-10"
    >
      <header className="gap-space-3 flex min-w-0 flex-col">
        <div className="gap-space-2 flex flex-wrap">
          <Badge kind="info" outlined>
            {t('tag')}
          </Badge>
          <Badge kind={grantStateKind(grant.status.state)} outlined>
            {grant.status.text}
          </Badge>
        </div>
        <h3 id={titleId} className="type-title-sm line-clamp-2">
          {proposal.title}
        </h3>
        <p className="type-body-small text-text-secondary">
          {t('grantee', { grantee: grant.grantee })}
        </p>
        <p className="type-body-small text-text-secondary">
          {grant.cohort
            ? t('programmeCohort', {
                programme: grant.programme,
                cohort: grant.cohort,
              })
            : grant.programme}
        </p>
      </header>
      <dl className="gap-space-3 flex flex-col">
        <Amount label={t('awarded')} figure={proposal.awarded} />
        <div>
          <dt className="type-label text-text-secondary">{t('milestones')}</dt>
          <dd className="type-body">
            {progress.total
              ? t('milestonesDelivered', progress)
              : t('noMilestones')}
          </dd>
        </div>
      </dl>
      <footer className="mt-auto [&>a]:static! [&>a]:min-h-11 [&>a]:after:absolute [&>a]:after:inset-0">
        <Link
          href={href}
          aria-label={t('viewGrantName', { title: proposal.title })}
          arrow
        >
          {t('viewGrant')}
        </Link>
      </footer>
    </article>
  );
}
