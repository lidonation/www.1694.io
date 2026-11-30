'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { useGetDRepTimelineFiguresQuery } from '@/hooks/useGetDRepTimelineFiguresQuery';
import { Button as UiButton } from '@ui-sdk/react/button';
import { DateValue } from '@/components/formatting/Values';
import { TimelineNumbers } from './TimelineNumbers';
import { cx, focusRing, outlinedControl } from '@/components/ui/classes';

export function TimelineSideColumn({
  drepId,
  listRevision,
  listEpoch,
  visible,
  automatic,
}: {
  drepId: string;
  listRevision?: string | null;
  listEpoch?: number | null;
  visible: boolean;
  automatic: boolean;
}) {
  const t = useTranslations('timeline');
  const figures = useGetDRepTimelineFiguresQuery(
    drepId,
    listRevision,
    listEpoch,
  );
  const [open, setOpen] = useState(false);
  const column = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!visible || !column.current) return;
    const node = column.current;
    let lastScroll = window.scrollY;
    let offset = 24;
    let frame = 0;
    const size = () => {
      const minimum = Math.min(
        24,
        window.innerHeight - node.getBoundingClientRect().height - 24,
      );
      offset = Math.max(
        minimum,
        Math.min(24, offset - (window.scrollY - lastScroll)),
      );
      lastScroll = window.scrollY;
      node.style.setProperty('--timeline-side-top', `${offset}px`);
      frame = 0;
    };
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(size);
    };
    const observer = new ResizeObserver(size);
    observer.observe(node);
    window.addEventListener('resize', size);
    window.addEventListener('scroll', scroll, { passive: true });
    size();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', size);
      window.removeEventListener('scroll', scroll);
      cancelAnimationFrame(frame);
    };
  }, [visible]);
  if (!visible) return null;
  const renderFigures = () => {
    if (figures.isError)
      return (
        <div className="type-body-small space-y-3">
          <p>{t('figuresError')}</p>
          <UiButton
            className={cx('rounded-pill min-h-11 px-3', outlinedControl)}
            onClick={() => void figures.refetch()}
          >
            {t('retry')}
          </UiButton>
        </div>
      );
    if (!figures.data)
      return (
        <p className="type-body-small text-text-secondary">
          {t('figuresLoading')}
        </p>
      );
    let source: ReactNode = t('figuresNoTime');
    if (figures.data.sourceUpdatedAt)
      source = (
        <>
          {t('figuresUpdated')}{' '}
          <DateValue
            value={figures.data.sourceUpdatedAt}
            epoch={figures.data.epoch}
          />
        </>
      );
    return (
      <>
        <TimelineNumbers summary={figures.data.summary} automatic={automatic} />
        <p className="type-caption text-text-secondary mt-4">{source}</p>
        {figures.data.coverage === 'unknown' && (
          <p className="type-caption text-text-secondary">
            {t('figuresCoverage')}
          </p>
        )}
      </>
    );
  };
  return (
    <aside
      ref={column}
      aria-label={t('numbers')}
      className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[var(--timeline-side-top,24px)]"
    >
      <Collapsible
        open={open}
        onOpenChange={setOpen}
        className="border-border-subtle bg-surface-raised rounded-large border p-4"
      >
        <h3 className="type-title-sm">
          <CollapsibleTrigger
            className={cx(
              'flex min-h-11 w-full items-center justify-between gap-3 text-start',
              focusRing,
            )}
            onKeyDown={(event) => {
              // beta.10 suppresses native keyboard clicks in the browser.
              if (
                (event.key === 'Enter' || event.key === ' ') &&
                !event.repeat
              ) {
                event.preventDefault();
                setOpen((value) => !value);
              }
            }}
          >
            {t('reading')}
            <span aria-hidden="true">{open ? '⌃' : '⌄'}</span>
          </CollapsibleTrigger>
        </h3>
        <CollapsiblePanel className="type-body-small text-text-secondary flex flex-col gap-3 pt-3">
          <p>{t(automatic ? 'automaticReadingChain' : 'readingChain')}</p>
          {!automatic ? <p>{t('readingNotes')}</p> : null}
          <p>{t(automatic ? 'automaticReadingLinks' : 'readingTitles')}</p>
        </CollapsiblePanel>
      </Collapsible>
      <div
        data-timeline-figures=""
        aria-busy={figures.isFetching || undefined}
        className={cx(
          'border-border-subtle bg-surface-raised rounded-large border p-4',
          automatic ? 'min-h-[18rem]' : 'min-h-[48rem]',
        )}
      >
        <h3 className="type-title-sm mb-4">{t('numbers')}</h3>
        {renderFigures()}
      </div>
    </aside>
  );
}
