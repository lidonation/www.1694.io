'use client';

import { TimelineSkeleton } from '@/components/ui/ShapedLoader';
import {
  useRef,
  type FocusEventHandler,
  type ReactNode,
  type Ref,
} from 'react';
import { useTimelineHeadingClearance } from '@/hooks/useTimelineHeadingClearance';
import { useNow, useTranslations } from 'next-intl';
import { useGetMetricsQuery } from '@/hooks/useGetMetricsQuery';
import { isMetricsStale } from '@/lib/metricsFreshness';
import { useGetHomeActivityQuery } from '@/hooks/useGetHomeActivityQuery';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import { TimelineEpochGroup } from '@/components/timeline/TimelineEpochGroup';
import { TimelineEntry } from '@/components/timeline/TimelineEntry';
import { homeTimelineEntry, homeVoteReference } from '@/lib/homeActivity';
import type { ActivityItem } from '../../../types/activity';
import './panels.css';

function RecentActivitySection({
  pending = false,
  sectionRef,
  headingRef,
  onFocusCapture,
  children,
}: {
  /** Streaming placeholder: same shape, distinct ids, no live-panel hooks. */
  pending?: boolean;
  sectionRef?: Ref<HTMLElement>;
  headingRef?: Ref<HTMLHeadingElement>;
  onFocusCapture?: FocusEventHandler<HTMLElement>;
  children: ReactNode;
}) {
  const t = useTranslations('homePanels');
  const headingId = pending ? 'home-recent-pending' : 'home-recent';
  return (
    <section
      ref={sectionRef}
      onFocusCapture={onFocusCapture}
      aria-labelledby={headingId}
      className="min-w-0"
      data-home-activity={pending ? undefined : ''}
      data-home-panel-loading={pending ? 'activity' : undefined}
    >
      <h2
        ref={headingRef}
        tabIndex={-1}
        id={headingId}
        className="home-section-title type-title-lg text-text-primary outline-focus-ring"
      >
        {t('recent')}
      </h2>
      <p className="type-body text-text-secondary mt-space-2 mb-space-4">
        {t('recentBody')}
      </p>
      {children}
      <div className="border-border-subtle py-space-5 border-t">
        <Link href={routes.pulse} arrow>
          {t('all')}
        </Link>
      </div>
    </section>
  );
}

/**
 * Recent activity's own loading shape while its server seed streams. Like the
 * outlook placeholder it touches no query, so the streamed seed hydrates during
 * the server render.
 */
export function HomeActivityPlaceholder() {
  const t = useTranslations('homePanels');
  return (
    <RecentActivitySection pending>
      <TimelineSkeleton label={t('loading')} />
    </RecentActivitySection>
  );
}

export function HomeActivity({
  initialUnavailable = false,
}: {
  initialUnavailable?: boolean;
}) {
  const t = useTranslations('homePanels');
  const timeline = useTranslations('timeline');
  const now = useNow({ updateInterval: 60000 });
  // Observe freshness without racing the outlook's still-pending server seed.
  const { metrics, isMetricsError } = useGetMetricsQuery('home', {
    enabled: false,
  });
  const heading = useRef<HTMLHeadingElement>(null);
  const {
    data,
    isLoading: queryLoading,
    isError: queryError,
    isFetching,
    refetch,
  } = useGetHomeActivityQuery();
  const isError = queryError || (initialUnavailable && !data);
  const isLoading = queryLoading && !isError;
  const stale =
    isError || isMetricsError || isMetricsStale(metrics, now.getTime());
  const root = useRef<HTMLElement>(null);
  const clearFocusedEntry = useTimelineHeadingClearance(root, data);
  const groups = new Map<number | null, ActivityItem[]>();
  for (const item of data?.items ?? []) {
    const epoch = item.epoch;
    if (!groups.has(epoch)) groups.set(epoch, []);
    groups.get(epoch)!.push(item);
  }
  const epochs = [...groups.keys()].sort((a, b) => (b ?? -1) - (a ?? -1));
  const retry = async () => {
    await refetch();
    heading.current?.focus();
  };
  return (
    <RecentActivitySection
      sectionRef={root}
      headingRef={heading}
      onFocusCapture={clearFocusedEntry}
    >
      {isLoading ? <TimelineSkeleton label={t('loading')} /> : null}
      {!isLoading && isError && !data?.items.length ? (
        <div className="bg-surface-sunken rounded-large p-5">
          <StatePanel
            variant="page"
            headingLevel={3}
            title={t('error')}
            actions={[
              {
                variant: 'secondary',
                children: timeline('retry'),
                disabled: isFetching,
                onClick: () => void retry(),
              },
            ]}
          >
            {t('errorBody')}
          </StatePanel>
        </div>
      ) : null}
      {!isLoading && !isError && !data?.items.length ? (
        <StatePanel title={t('empty')}>{t('emptyBody')}</StatePanel>
      ) : null}
      {epochs.length > 0 && !isLoading ? (
        <div data-content-reveal>
          {epochs.map((epochNo) => {
            const items = groups.get(epochNo)!;
            return (
              <TimelineEpochGroup
                key={epochNo ?? 'unknown'}
                epoch={{ epochNo, items: items.map(homeTimelineEntry) }}
                chainEpoch={stale ? null : data?.chainEpoch}
                showCount={false}
              >
                {items.map((item) => (
                  <TimelineEntry
                    key={`${item.kind}:${item.id}`}
                    entry={homeTimelineEntry(item)}
                    drepId={item.drep?.id ?? ''}
                    drep={item.drep ?? undefined}
                    showAllTimes
                    voteReference={homeVoteReference(item)}
                    omitUnknownStatus
                  />
                ))}
              </TimelineEpochGroup>
            );
          })}
        </div>
      ) : null}
    </RecentActivitySection>
  );
}
