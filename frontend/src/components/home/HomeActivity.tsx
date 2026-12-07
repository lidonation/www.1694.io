'use client';

import { useRef } from 'react';
import { useTimelineHeadingClearance } from '@/hooks/useTimelineHeadingClearance';
import { useNow, useTranslations } from 'next-intl';
import { useGetMetricsQuery } from '@/hooks/useGetMetricsQuery';
import { isMetricsStale } from '@/lib/metricsFreshness';
import { useGetHomeActivityQuery } from '@/hooks/useGetHomeActivityQuery';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { TimelineEpochGroup } from '@/components/timeline/TimelineEpochGroup';
import { TimelineEntry } from '@/components/timeline/TimelineEntry';
import { homeTimelineEntry, homeVoteReference } from '@/lib/homeActivity';
import type { ActivityItem } from '../../../types/activity';
import './panels.css';

export function HomeActivity({
  initialUnavailable = false,
}: {
  initialUnavailable?: boolean;
}) {
  const t = useTranslations('homePanels');
  const timeline = useTranslations('timeline');
  const now = useNow({ updateInterval: 60000 });
  const { metrics, isMetricsError } = useGetMetricsQuery('home');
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
    <section
      ref={root}
      onFocusCapture={clearFocusedEntry}
      aria-labelledby="home-recent"
      className="min-w-0"
      data-home-activity=""
    >
      <h2
        ref={heading}
        tabIndex={-1}
        id="home-recent"
        className="home-section-title type-title-lg text-text-primary outline-focus-ring"
      >
        {t('recent')}
      </h2>
      <p className="type-body text-text-secondary mt-space-2 mb-space-4">
        {t('recentBody')}
      </p>
      {isLoading ? (
        <LoadingPlaceholder label={t('loading')}>
          <div data-epoch-skeleton="">
            <Skeleton className="h-16 w-full" />
          </div>
          {Array.from({ length: 3 }, (_, index) => (
            <div
              key={index}
              data-activity-skeleton=""
              className="flex min-h-32 flex-col gap-3"
            >
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-20 w-full" />
            </div>
          ))}
        </LoadingPlaceholder>
      ) : null}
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
      {!isLoading
        ? epochs.map((epochNo) => {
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
          })
        : null}
      <div className="border-border-subtle py-space-5 border-t">
        <Link href={routes.pulse} arrow>
          {t('all')}
        </Link>
      </div>
    </section>
  );
}
