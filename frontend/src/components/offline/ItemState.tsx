'use client';

import { useFormatter, useTranslations } from 'next-intl';
import type { HeldItem, ItemProblem } from '@/lib/offline/items';
import type { Progress } from '@/lib/offline/saveItem';

/** When a chosen item was saved, or that its copy is gone (#898). */
export function ItemState({ item }: { item: HeldItem }) {
  const t = useTranslations('savedItems');
  // The reader's own time zone: this is their device, not a chain event.
  const time = useDeviceTime(item.savedAt);
  if (item.savedAt === null) return <p>{t('gone')}</p>;
  return (
    <>
      <p>{t('savedAt', { time })}</p>
      {item.missing && <p>{t('missing')}</p>}
    </>
  );
}

function useDeviceTime(at: number | null) {
  const format = useFormatter();
  if (at === null) return '';
  return format.dateTime(at, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
}

/** Why saving or removing did not work, and whether an earlier copy is still there. */
export function SaveFailure({
  problem,
  earlier = false,
}: {
  problem: ItemProblem;
  earlier?: boolean;
}) {
  const t = useTranslations('savedItems');
  return (
    <p role="alert" className="text-status-danger">
      {t(problem)} {earlier && t('earlierKept')}
    </p>
  );
}

/** Saving a DRep reads many pages, so the button counts them. */
export function SaveLabel({
  progress,
  idle,
}: {
  progress: Progress | null;
  idle: string;
}) {
  const t = useTranslations('savedItems');
  if (!progress) return idle;
  return progress.total ? t('saving', progress) : t('savingStart');
}
