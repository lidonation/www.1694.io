'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { cx, focusRing } from '@/components/ui/classes';
import {
  CatalystLogo,
  CompletionCounts,
  useCatalystTranslations,
} from './CatalystParts';
import { useCatalystProposals } from './useCatalystProposals';

/**
 * One tinted line on an entity card. The whole strip opens the entity's group on
 * Catalyst Explorer; without a group it is plain text on the card.
 */
export function CatalystSummaryStrip({
  slug,
  name,
}: {
  slug: string;
  name: string;
}) {
  const t = useCatalystTranslations();
  const ui = useTranslations('ui');
  const query = useCatalystProposals(slug);
  if (query.data?.status !== 'found' || query.data.value.summary.total === 0)
    return null;
  // The card links the entity's first group, if it has one; the profile panel lists them all.
  const {
    summary,
    groups: [group],
  } = query.data.value;
  const b = (chunks: ReactNode) => (
    <b className="font-mono font-semibold">{chunks}</b>
  );
  const strip =
    'rounded-medium type-body-small flex items-center justify-between gap-space-2 bg-(--cx-tint) px-space-3 py-space-3 text-(--cx-ink)';
  const content = (
    <>
      <span className="gap-space-1 flex min-w-0 flex-col">
        <span>
          {t.rich('summary', {
            total: summary.total,
            funded: summary.funded,
            b,
          })}
        </span>
        <CompletionCounts summary={summary} className="type-caption" />
      </span>
      <CatalystLogo size="sm" />
    </>
  );
  if (!group)
    return (
      <div data-catalyst data-catalyst-strip className={strip}>
        {content}
      </div>
    );
  return (
    <a
      data-catalyst
      data-catalyst-strip
      href={group.url}
      target="_blank"
      rel="noopener noreferrer"
      className={cx(focusRing, strip, 'relative z-[1] no-underline')}
    >
      {content}
      <span className="sr-only">
        <span translate="no">{name}</span>
        {`, ${ui('opensInNewTab')}`}
      </span>
    </a>
  );
}
