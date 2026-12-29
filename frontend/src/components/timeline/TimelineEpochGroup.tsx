'use client';
import type { ReactNode, MouseEventHandler } from 'react';
import { useLocale, useNow, useTranslations } from 'next-intl';
import { Link } from '@/components/ui/Link';
import { usePreferences } from '@/hooks/usePreferences';
import { dateValue } from '@/lib/valueFormatters';
import { epochHeadingId, timelineEventCount } from '@/lib/timeline';
import type { TimelineApiEpoch } from '../../../types/drep-timeline';

export function TimelineEpochGroup({
  epoch,
  chainEpoch,
  showCount = true,
  children,
  opening = false,
  headingHref,
  onHeadingClick,
  eventCount,
  feed = false,
}: {
  epoch: Omit<TimelineApiEpoch, 'epochNo'> & { epochNo: number | null };
  chainEpoch?: number | null;
  showCount?: boolean;
  opening?: boolean;
  headingHref?: string;
  onHeadingClick?: MouseEventHandler<HTMLAnchorElement>;
  eventCount?: number;
  feed?: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('timeline');
  const values = useTranslations('valueFormatting');
  const locale = useLocale();
  const now = useNow();
  const { preferences } = usePreferences();
  const date = (value?: string) =>
    value
      ? dateValue(new Date(value), locale, preferences.dates, now.getTime())
      : '—';
  const Entries = feed ? 'div' : 'ol';
  const heading =
    epoch.epochNo === null
      ? values('unknownEpoch')
      : t('epoch', { epoch: epoch.epochNo });
  const headingId =
    epoch.epochNo === null ? 'epoch-unknown' : epochHeadingId(epoch.epochNo);
  const feedLabel = feed ? headingId : undefined;
  return (
    <section data-timeline-epoch={epoch.epochNo} className="relative min-w-0">
      <div
        data-epoch-header=""
        className="bg-surface-page border-border-subtle gap-x-space-4 gap-y-space-1 py-space-3 sticky top-[var(--sticky-tabs-height,0px)] z-10 flex min-h-16 min-w-0 flex-wrap items-center border-b"
      >
        <h3
          id={
            epoch.epochNo === null
              ? 'epoch-unknown'
              : epochHeadingId(epoch.epochNo)
          }
          tabIndex={-1}
          data-opening={opening || undefined}
          className="type-title-sm outline-focus-ring scroll-mt-4 data-opening:[scroll-initial-target:nearest]"
        >
          {headingHref ? (
            <Link href={headingHref} onClick={onHeadingClick}>
              {heading}
            </Link>
          ) : (
            heading
          )}
        </h3>
        {epoch.startTime && epoch.endTime ? (
          <p className="type-caption text-text-secondary">
            {date(epoch.startTime)} – {date(epoch.endTime)}
          </p>
        ) : null}
        {epoch.epochNo !== null && epoch.epochNo === chainEpoch ? (
          <span className="type-caption-strong text-status-info">
            {t('current')}
          </span>
        ) : null}
        {showCount ? (
          <p className="type-caption text-text-secondary ms-auto">
            {t('eventCount', {
              count: eventCount ?? timelineEventCount(epoch.items),
            })}
          </p>
        ) : null}
      </div>
      <Entries
        role={feed ? 'feed' : undefined}
        aria-labelledby={feedLabel}
        className="before:bg-border-control relative m-0 list-none p-0 before:absolute before:inset-y-0 before:hidden before:w-0.5 md:before:left-[8.25rem] md:before:block"
      >
        {children}
      </Entries>
    </section>
  );
}
