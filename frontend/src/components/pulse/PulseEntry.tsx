'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { TimelineEntry } from '@/components/timeline/TimelineEntry';
import {
  AdaAmount,
  DateValue,
  TimeOfDay,
} from '@/components/formatting/Values';
import { homeTimelineEntry, homeVoteReference } from '@/lib/homeActivity';
import type { ActivityItem } from '../../../types/activity';
export function PulseEntry({
  item,
  active,
  index,
  position,
  count,
  fresh,
}: {
  item: ActivityItem;
  active: boolean;
  index: number;
  position?: number;
  count: number;
  fresh: boolean;
}) {
  const t = useTranslations('pulse');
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
  const titleId = `pulse-group-${item.day}`;
  const renderEntry = () => {
    if (!show) return <div aria-hidden="true" data-released-entry="" />;
    if (item.kind === 'delegation_group')
      return (
        <article
          data-entry-id={`delegation_group:${item.id}`}
          tabIndex={-1}
          aria-labelledby={titleId}
          aria-posinset={position}
          aria-setsize={count}
          className="grid min-w-0 gap-3 py-4 md:grid-cols-[7.5rem_minmax(0,1fr)]"
        >
          <div className="type-caption text-text-secondary">
            <DateValue value={item.timestamp} epoch={item.epoch} />
            <br />
            <TimeOfDay value={item.timestamp} />
          </div>
          <div className="type-body-small bg-surface-sunken border-border-control rounded-large border-s-2 p-4">
            <h4 id={titleId} className="type-label">
              {t('smallDelegations', { count: item.count ?? 0 })}
            </h4>
            <p>{t('underFloor')}</p>
            <p className="type-title-sm mt-2">
              + <AdaAmount value={item.amountAda ?? null} />
            </p>
          </div>
        </article>
      );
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
