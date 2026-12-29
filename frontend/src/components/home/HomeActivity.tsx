'use client';

import { TimelineSkeleton } from '@/components/ui/ShapedLoader';
import { useRef } from 'react';
import { useTimelineHeadingClearance } from '@/hooks/useTimelineHeadingClearance';
import { useNow, useTranslations } from 'next-intl';
import { useObservedMetrics } from '@/hooks/useObservedMetrics';
import { isMetricsStale } from '@/lib/metricsFreshness';
import { useGetHomeActivityQuery } from '@/hooks/useGetHomeActivityQuery';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import { TimelineEpochGroup } from '@/components/timeline/TimelineEpochGroup';
import { TimelineEntry } from '@/components/timeline/TimelineEntry';
import { homeTimelineEntry, homeVoteReference } from '@/lib/homeActivity';
import type { ActivityItem } from '../../../types/activity';
import { RecentActivitySection } from './HomeActivityPlaceholder';
import './panels.css';

export function HomeActivity({
  initialUnavailable = false,
}: {
  initialUnavailable?: boolean;
}) {
  const t = useTranslations('homePanels');
  const timeline = useTranslations('timeline');
  const now = useNow({ updateInterval: 60000 });
  const { metrics, isMetricsError } = useObservedMetrics('home');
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
        <div className="bg-surface-sunken rounded-large p-space-5">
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
