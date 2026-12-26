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

/** One tinted line on an entity card; the whole strip opens the group on Catalyst Explorer. */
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
  // The card links the entity's first group; the profile panel lists them all.
  const {
    summary,
    groups: [group],
  } = query.data.value;
  const b = (chunks: ReactNode) => (
    <b className="font-mono font-semibold">{chunks}</b>
  );
  return (
    <a
      data-catalyst
      data-catalyst-strip
      href={group.url}
      target="_blank"
      rel="noopener noreferrer"
      className={cx(
        focusRing,
        'rounded-medium type-body-small relative z-[1] flex items-center justify-between gap-2 bg-(--cx-tint) px-3 py-2.5 text-(--cx-ink) no-underline',
      )}
    >
      <span className="flex min-w-0 flex-col gap-0.5">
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
      <span className="sr-only">
        <span translate="no">{name}</span>
        {`, ${ui('opensInNewTab')}`}
      </span>
    </a>
  );
}
