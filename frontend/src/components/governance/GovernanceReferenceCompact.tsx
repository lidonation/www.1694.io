'use client';

import { useId, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/components/ui/Link';
import { votesTabActionHref } from '@/lib/governanceReference';
import type { GovernanceReference } from '@/lib/governanceReference.types';
import { sourceLanguage } from '@/lib/sourceLanguage';
import { ActionId } from './ActionId';
import { useReferenceTitle } from './GovernanceReferenceCard';
import { ReferenceLabels } from './ReferenceLabels';
import { ReferenceLinks } from './ReferenceLinks';
import { useRationale } from './VoteRationale';

function RationaleQuote({ reference }: { reference: GovernanceReference }) {
  const t = useTranslations('governanceReference');
  const rationale = useRationale(reference.rationale);
  if (rationale.state !== 'ready') return null;
  return (
    <p
      translate="no"
      lang={sourceLanguage(rationale.text)}
      className="type-body-small text-text-secondary line-clamp-2 wrap-anywhere"
    >
      {t('rationaleQuote', { text: rationale.text })}
    </p>
  );
}

/** The Timeline form: one link out, no tally, and the way to the Votes tab. */
export function GovernanceReferenceCompact({
  reference,
  drepId,
  actions,
}: {
  reference: GovernanceReference;
  /** Whose Votes tab "Rationale and tally" opens; without it the link is left out. */
  drepId?: string;
  actions?: ReactNode;
}) {
  const t = useTranslations('governanceReference');
  const titleId = useId();
  const { title, detail } = useReferenceTitle(reference);
  return (
    <article
      aria-labelledby={titleId}
      className="border-border-subtle bg-surface-raised rounded-large flex min-w-0 flex-col gap-3 border p-4"
    >
      <ReferenceLabels reference={reference} />
      <div className="flex min-w-0 flex-col gap-2">
        <h3
          id={titleId}
          title={title}
          className="type-title-sm line-clamp-3 wrap-anywhere md:line-clamp-2"
        >
          {title}
        </h3>
        {detail ? (
          <p className="type-body-small text-text-secondary">{detail}</p>
        ) : null}
        <ActionId id={reference.id} />
      </div>
      {reference.vote === 'notVoted' ? null : (
        <RationaleQuote reference={reference} />
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2 empty:hidden">
        <ReferenceLinks reference={reference} single />
        {drepId && reference.found ? (
          <Link href={votesTabActionHref(drepId, reference.id)}>
            {t('rationaleAndTally')}
          </Link>
        ) : null}
      </div>
      {actions}
    </article>
  );
}
