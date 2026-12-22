'use client';

import { useLocale, useNow, useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { useGetHomeActivityQuery } from '@/hooks/useGetHomeActivityQuery';
import { dateValue } from '@/lib/valueFormatters';
import type { ActivityItem } from '../../../types/activity';

const PREVIEW_ROWS = 3;

/** The newest entries of Home's activity feed, sharing its cached read. */
export function PulsePreview() {
  const t = useTranslations('shell.exploreMenu');
  const votes = useTranslations('governanceReference.vote');
  const locale = useLocale();
  const now = useNow({ updateInterval: 60_000 });
  const { data, isPending } = useGetHomeActivityQuery();

  if (isPending)
    return (
      <div role="status" className="explore-pulse-rows">
        <span className="sr-only">{t('loading')}</span>
        {Array.from({ length: PREVIEW_ROWS }, (_, row) => (
          <div key={row} className="explore-pulse-row" aria-hidden="true">
            <Skeleton className="h-5 w-full" />
          </div>
        ))}
      </div>
    );
  if (!data) return <p className="explore-pulse-note">{t('failed')}</p>;

  const event = (item: ActivityItem) => {
    if (item.kind === 'vote') return item.vote ? votes(item.vote) : null;
    return item.kind === 'delegation_group' ? null : t(`events.${item.kind}`);
  };
  const rows = data.items
    .flatMap((item) => {
      const label = event(item);
      return label ? [{ item, label }] : [];
    })
    .slice(0, PREVIEW_ROWS);
  // An unreadable source means events are missing, not that there are none.
  if (!rows.length)
    return (
      <p className="explore-pulse-note">
        {t(data.unavailable?.length ? 'failed' : 'empty')}
      </p>
    );

  return (
    <ul className="explore-pulse-rows">
      {rows.map(({ item, label }) => (
        <li key={`${item.kind}:${item.id}`} className="explore-pulse-row">
          <span className="min-w-0">
            {item.drep && (
              <span className="block truncate font-semibold">
                {item.drep.name?.trim() || t('unnamed')}
              </span>
            )}
            <span className="block truncate">{label}</span>
          </span>
          <time
            dateTime={item.timestamp}
            className="text-text-secondary shrink-0"
          >
            {dateValue(item.timestamp, locale, 'relative', now.getTime())}
          </time>
        </li>
      ))}
    </ul>
  );
}
