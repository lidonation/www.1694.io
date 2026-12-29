'use client';

import './reference-card.css';
import { useId, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/components/ui/Link';
import { votesTabActionHref } from '@/lib/governanceReference';
import type { GovernanceReference } from '@/lib/governanceReference.types';
import { ActionId } from './ActionId';
import { useReferenceTitle } from './GovernanceReferenceCard';
import { ReferenceLabels } from './ReferenceLabels';
import { ReferenceLinks } from './ReferenceLinks';
import { RationaleExcerpt, useRationale } from './VoteRationale';

function RationaleQuote({ reference }: { reference: GovernanceReference }) {
  const t = useTranslations('governanceReference');
  const rationale = useRationale(reference.rationale);
  if (rationale.state !== 'ready') return null;
  // The locale's quote marks, wrapped around the rendered markdown.
  const [before, after] = t('rationaleQuote', { text: '\u0000' }).split(
    '\u0000',
  );
  return (
    <RationaleExcerpt
      text={rationale.text}
      before={before}
      after={after}
      className="reference-excerpt text-text-secondary"
    />
  );
}

/** The Timeline form: one link out, no tally, and the way to the Votes tab. */
export function GovernanceReferenceCompact({
  reference,
  drepId,
  actions,
  headingLevel = 3,
  linkContext,
  showStatus = true,
  headingId,
}: {
  reference: GovernanceReference;
  /** Whose Votes tab "Rationale and tally" opens; without it the link is left out. */
  drepId?: string;
  actions?: ReactNode;
  headingLevel?: 3 | 4;
  linkContext?: string;
  showStatus?: boolean;
  headingId?: string;
}) {
  const t = useTranslations('governanceReference');
  const generatedTitleId = useId();
  const titleId = headingId ?? generatedTitleId;
  const Heading = headingLevel === 4 ? 'h4' : 'h3';
  const { title, detail } = useReferenceTitle(reference);
  return (
    <article
      aria-labelledby={titleId}
      className="reference-card-container border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-4 flex min-w-0 flex-col border"
    >
      <div className="reference-compact-layout gap-space-3 flex min-w-0 flex-col">
        <div className="reference-top">
          <ReferenceLabels reference={reference} showStatus={showStatus} />
        </div>
        <div className="reference-left reference-title gap-space-2 flex min-w-0 flex-col">
          <Heading
            id={titleId}
            title={title}
            className="type-title-sm line-clamp-3 wrap-anywhere md:line-clamp-2"
          >
            {title}
          </Heading>
          {detail ? (
            <p className="type-body-small text-text-secondary">{detail}</p>
          ) : null}
          <ActionId id={reference.id} />
        </div>
        {reference.vote === 'notVoted' ? null : (
          <RationaleQuote reference={reference} />
        )}
        <div className="reference-left gap-x-space-5 gap-y-space-4 flex min-w-0 flex-wrap items-center empty:hidden [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
          <ReferenceLinks reference={reference} single context={linkContext} />
          {drepId && reference.found && (
            <Link
              href={votesTabActionHref(drepId, reference.id)}
              aria-label={
                linkContext
                  ? t('withContext', {
                      label: t('rationaleAndTally'),
                      context: linkContext,
                    })
                  : undefined
              }
            >
              {t('rationaleAndTally')}
            </Link>
          )}
        </div>
        {actions && <div className="reference-left min-w-0">{actions}</div>}
      </div>
    </article>
  );
}
