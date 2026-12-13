'use client';

import '@/components/timeline/activity-colors.css';
import { useLayoutEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { pulseGroupDay } from '@/lib/pulseGroupDay';
import {
  TimelineDelegationBundle,
  TimelineEntry,
} from '@/components/timeline/TimelineEntry';
import { homeTimelineEntry, homeVoteReference } from '@/lib/homeActivity';
import type { ActivityItem } from '../../../types/activity';
export function PulseEntry({
  item,
  active,
  index,
  position,
  count,
  fresh,
  drepFilter,
}: {
  item: ActivityItem;
  drepFilter?: string;
  active: boolean;
  index: number;
  position?: number;
  count: number;
  fresh: boolean;
}) {
  const t = useTranslations('pulse');
  const locale = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [focused, setFocused] = useState(false);
  const show = active || focused || height === 0;
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !show) return;
    const measure = () => setHeight(element.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [show]);
  const day = item.day ?? item.timestamp.slice(0, 10);
  const titleId = `pulse-group-${day}`;
  const renderEntry = () => {
    if (!show) return <div aria-hidden="true" data-released-entry="" />;
    if (item.kind === 'delegation_group') {
      const calendarDay = pulseGroupDay(day, locale);
      const dayLabel = calendarDay
        ? t('utcDay', { day: calendarDay })
        : undefined;
      return (
        <article
          data-entry-id={`delegation_group:${item.id}`}
          tabIndex={-1}
          aria-labelledby={titleId}
          aria-posinset={position}
          aria-setsize={count}
          className="grid min-w-0 gap-3 py-4 md:grid-cols-[7.5rem_minmax(0,1fr)]"
        >
          <div className="type-caption text-text-secondary">{dayLabel}</div>
          <div
            data-pulse-group-rail=""
            className="type-body-small bg-surface-sunken border-border-control rounded-large min-w-0 border-s-2 p-4"
          >
            <p className="type-caption text-text-secondary mb-2">
              {t('delegationsOrigin')}
            </p>
            <TimelineDelegationBundle
              entry={{ ...homeTimelineEntry(item), count: item.count }}
              siteWide={{
                day,
                dayLabel,
                drepCount: item.drepCount,
                drep: drepFilter,
                titleId,
              }}
            />
          </div>
        </article>
      );
    }
    return (
      <TimelineEntry
        entry={homeTimelineEntry(item)}
        drepId={item.drep?.id ?? ''}
        drep={item.drep ?? undefined}
        showAllTimes
        voteReference={homeVoteReference(item)}
        omitUnknownStatus
        articleProps={{
          tabIndex: -1,
          'aria-posinset': position,
          'aria-setsize': count,
        }}
      />
    );
  };
  return (
    <div
      ref={ref}
      data-pulse-cursor={item.cursor}
      data-pulse-index={index}
      data-pulse-kind={item.kind}
      data-fresh={fresh || undefined}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
      className="pulse-entry"
      style={!show ? { height } : undefined}
    >
      {renderEntry()}
    </div>
  );
}
