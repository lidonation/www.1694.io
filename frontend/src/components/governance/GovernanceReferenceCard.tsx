'use client';

import { useId, type ReactNode } from 'react';
import { cx, focusRing } from '@/components/ui/classes';
import './reference-card.css';
import { useTranslations } from 'next-intl';
import { DateValue, TimeOfDay } from '@/components/formatting/Values';
import { instant } from '@/lib/valueFormatters';
import { Icon } from '@/components/ui/Icon';
import { sourceLanguage } from '@/lib/sourceLanguage';
import {
  absentVoteKey,
  actionAnchorId,
  rationaleFileUrl,
  isCountedVote,
} from '@/lib/governanceReference';
import type { GovernanceReference } from '@/lib/governanceReference.types';
import { ActionId } from './ActionId';
import { ReferenceLabels } from './ReferenceLabels';
import { ReferenceLinks } from './ReferenceLinks';
import { VoteRationale } from './VoteRationale';

export type GovernanceReferenceCardProps = {
  reference: GovernanceReference;
  mandate?: {
    label: string;
    details?: ReactNode;
    beforeLinks?: ReactNode;
    hideActionLinks?: boolean;
  };
  externalLabel?: (destination: string) => string;
  /** The Votes list mutes a not-voted row; the card itself never decides to. */
  muted?: boolean;
  /** Tally rows for the bodies that vote on this type of action. */
  tally?: ReactNode;
  /** On Impact: the DRep who cast the vote, named and linked. */
  drep?: ReactNode;
  /** False where one action can appear more than once on a page, as on Impact. */
  anchor?: boolean;
  /** Impact does not repeat the rationale; it is on that DRep's Votes tab. */
  hideRationale?: boolean;
  /** Further controls, such as the owner's Add rationale. */
  actions?: ReactNode;
  /** Set on the governance action page, where the link to itself is left out. */
  currentActionId?: string;
  initialRationale?: unknown;
  rationaleExpanded?: boolean;
};

export function useReferenceTitle(reference: GovernanceReference) {
  const t = useTranslations('governanceReference');
  if (!reference.found)
    return { title: t('notFound'), detail: t('notFoundDetail') };
  if (!reference.title)
    return {
      title: t('titleUnavailable'),
      detail: t('titleUnavailableDetail'),
    };
  return { title: reference.title, detail: null };
}

function VoteDate({ reference }: { reference: GovernanceReference }) {
  const t = useTranslations('governanceReference');
  if (reference.vote === 'notVoted') return null;
  if (instant(reference.votedAt))
    return (
      <span className="type-caption text-text-secondary">
        <DateValue value={reference.votedAt} epoch={reference.votedEpoch} />
        {' · '}
        <TimeOfDay value={reference.votedAt} />
      </span>
    );
  // Nobody casts an automatic option's vote, so it has no date to be missing.
  if (isCountedVote(reference.vote)) return null;
  return (
    <span className="type-caption-strong text-status-warning gap-space-1 inline-flex items-center">
      <Icon name="triangle-alert" size={16} />
      {t('dateUnknown')}
    </span>
  );
}

export function GovernanceReferenceCard({
  reference,
  mandate,
  externalLabel,
  muted,
  tally,
  drep,
  anchor = true,
  hideRationale,
  actions,
  currentActionId,
  initialRationale,
  rationaleExpanded,
}: GovernanceReferenceCardProps) {
  const t = useTranslations('governanceReference');
  const titleId = useId();
  const labelId = useId();
  const Title = mandate ? 'p' : 'h3';
  const { title, detail } = useReferenceTitle(reference);
  const voted = reference.vote !== 'notVoted';
  let rationale: ReactNode = null;
  if (!mandate && !hideRationale && voted) {
    rationale = (
      <VoteRationale
        anchor={reference.rationale}
        initialMetadata={initialRationale}
        initiallyExpanded={rationaleExpanded}
        fileUrl={
          reference.rationale ? rationaleFileUrl(reference.rationale.url) : null
        }
      />
    );
  } else if (!mandate && !hideRationale) {
    rationale = (
      <p className="type-body-small text-text-secondary">
        {t(
          {
            notVoted: 'didNotVote',
            notVotedYet: 'notVotedYetDetail',
            noVoteRecorded: 'noVoteRecordedDetail',
          }[absentVoteKey(reference.status)],
        )}
      </p>
    );
  }
  return (
    <article
      tabIndex={-1}
      id={anchor ? actionAnchorId(reference.id) : undefined}
      aria-labelledby={mandate ? labelId : titleId}
      data-muted={muted || undefined}
      className={cx(
        'governance-reference reference-card-container border-border-subtle bg-surface-raised rounded-large data-muted:bg-surface-sunken gap-space-4 p-space-4 md:p-space-5 flex min-w-0 scroll-mt-24 flex-col border',
        focusRing,
      )}
    >
      {mandate && (
        <h2 id={labelId} className="type-caption-strong text-text-secondary">
          {mandate.label}
        </h2>
      )}
      <div
        className={cx(
          !mandate && 'reference-full-layout',
          'gap-space-4 flex min-w-0 flex-col',
        )}
        style={
          mandate
            ? undefined
            : {
                gridTemplateRows: `repeat(${3 + Number(Boolean(drep)) + Number(Boolean(rationale)) + Number(Boolean(actions))}, auto)`,
              }
        }
      >
        <div className="reference-top gap-space-2 flex min-w-0 flex-wrap items-center justify-between">
          <ReferenceLabels reference={reference} showVote={!mandate} />
          {!mandate && <VoteDate reference={reference} />}
        </div>
        <div className="reference-left reference-title gap-space-2 flex min-w-0 flex-col">
          <Title
            id={titleId}
            className="type-title-sm wrap-anywhere"
            translate={reference.title ? 'no' : undefined}
            lang={reference.title ? sourceLanguage(reference.title) : undefined}
          >
            {title}
          </Title>
          {detail ? (
            <p className="type-body-small text-text-secondary">{detail}</p>
          ) : null}
          <ActionId id={reference.id} />
        </div>
        {drep && <div className="reference-left min-w-0">{drep}</div>}
        {tally && (
          <div data-reference-tally="" className="reference-tally min-w-0">
            {tally}
          </div>
        )}
        {rationale && <div className="reference-left min-w-0">{rationale}</div>}
        {mandate?.details}
        {mandate?.beforeLinks}
        {!mandate?.hideActionLinks && (
          <div
            data-reference-links=""
            className="reference-left gap-x-space-5 gap-y-space-2 flex min-w-0 flex-wrap items-center empty:hidden"
          >
            <ReferenceLinks
              reference={reference}
              currentActionId={currentActionId}
              externalLabel={externalLabel}
            />
          </div>
        )}
        {actions && <div className="reference-left min-w-0">{actions}</div>}
      </div>
    </article>
  );
}
