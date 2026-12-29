'use client';
import { useState, type ReactNode } from 'react';
import { useStickyAside } from '@/hooks/useStickyAside';
import { toggleOnActivationKey } from '@/components/ui/collapsibleKeys';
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
  const column = useStickyAside(visible);
  if (!visible) return null;
  const renderFigures = () => {
    if (figures.isError)
      return (
        <div className="type-body-small space-y-space-3">
          <p>{t('figuresError')}</p>
          <UiButton
            className={cx('rounded-pill px-space-3 min-h-11', outlinedControl)}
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
        <p className="type-caption text-text-secondary mt-space-4">{source}</p>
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
      className="gap-space-4 flex min-w-0 flex-col lg:sticky lg:top-[var(--sticky-aside-top,24px)]"
    >
      <Collapsible
        open={open}
        onOpenChange={setOpen}
        className="border-border-subtle bg-surface-raised rounded-large p-space-4 border"
      >
        <h3 className="type-title-sm">
          <CollapsibleTrigger
            className={cx(
              'gap-space-3 flex min-h-11 w-full items-center justify-between text-start',
              focusRing,
            )}
            onKeyDown={toggleOnActivationKey(setOpen)}
          >
            {t('reading')}
            <span aria-hidden="true">{open ? '⌃' : '⌄'}</span>
          </CollapsibleTrigger>
        </h3>
        <CollapsiblePanel className="type-body-small text-text-secondary gap-space-3 pt-space-3 flex flex-col">
          <p>{t(automatic ? 'automaticReadingChain' : 'readingChain')}</p>
          {!automatic ? <p>{t('readingNotes')}</p> : null}
          <p>{t(automatic ? 'automaticReadingLinks' : 'readingTitles')}</p>
        </CollapsiblePanel>
      </Collapsible>
      <div
        data-timeline-figures=""
        aria-busy={figures.isFetching || undefined}
        className={cx(
          'border-border-subtle bg-surface-raised rounded-large p-space-4 border',
          automatic ? 'min-h-[18rem]' : 'min-h-[48rem]',
        )}
      >
        <h3 className="type-title-sm mb-space-4">{t('numbers')}</h3>
        {renderFigures()}
      </div>
    </aside>
  );
}
