'use client';
import type { ReactNode } from 'react';
import type {
  CycleProposal,
  ProposalCardContext,
} from '@/services/requests/getActionsProposals';
import { CycleProposalCard } from '@/components/molecules/CycleProposalCard';
import { FigureStub } from './FigureStub';
import { GrantProposalCard } from './GrantProposalCard';
import { MirWithdrawalCard, isMirWithdrawal } from './MirWithdrawalCard';
import { ReportButton } from '@/components/reports/ReportProvider';
import { Link } from '@/components/ui/Link';
import { proposalGridClass } from '@/components/ui/ShapedLoader';
import { useProposalCardTranslations } from './useProposalCardTranslations';

export function ProposalCardList({
  proposals,
  context,
  renderCard,
}: {
  proposals: CycleProposal[];
  context: ProposalCardContext;
  renderCard?: (proposal: CycleProposal) => ReactNode;
}) {
  const t = useProposalCardTranslations();
  if (context.mechanism === 'operating-group' && !proposals.length)
    return (
      <article
        aria-label={t('programme')}
        className="border-border-subtle bg-surface-raised rounded-medium p-space-5 gap-space-4 flex min-w-0 flex-col items-start border"
      >
        <h3 className="type-title-sm">
          {t('noProgrammeAwards', { group: context.groupName })}
        </h3>
        <FigureStub metric={t('awarded')} state="not-published" />
        {context.programmeRecord ? (
          <Link external href={context.programmeRecord.url}>
            {context.programmeRecord.label}
          </Link>
        ) : (
          <p>{t('programmeUnavailable')}</p>
        )}
      </article>
    );
  const awards = proposals.some(
    (row) => row.kind === 'award' && !row.agreement && !row.mirWithdrawal,
  );
  const unconfirmed = proposals.some(
    (row) => row.mirWithdrawal && !row.paymentLabel,
  );
  return (
    <div className="gap-space-4 flex min-w-0 flex-col">
      {awards && (
        <p className="type-body-small text-text-secondary">
          {t('chainAmounts')}
          {!context.hasAwardReports && <> {t('noAwardReport')}</>}
        </p>
      )}
      <ul className={proposalGridClass}>
        {proposals.map((proposal) => (
          <li key={proposal.id} className="min-w-0">
            {isMirWithdrawal(proposal) ? (
              <MirWithdrawalCard proposal={proposal} />
            ) : proposal.kind === 'grant' ? (
              <GrantProposalCard proposal={proposal} />
            ) : renderCard ? (
              renderCard(proposal)
            ) : (
              <CycleProposalCard proposal={proposal} context={context} />
            )}
          </li>
        ))}
      </ul>
      {unconfirmed && (
        <div className="type-body-small text-text-secondary gap-space-3 flex flex-col items-start">
          <p>{t('withdrawal.noSource')}</p>
          <ReportButton />
        </div>
      )}
    </div>
  );
}
