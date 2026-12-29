'use client';

import { useSyncExternalStore } from 'react';
import { useLocale, useNow, useTranslations } from 'next-intl';
import { usePreferences } from '@/hooks/usePreferences';
import {
  dateValue,
  instant,
  isCalendarDate,
  moneyValue,
  timeOfDayValue,
} from '@/lib/valueFormatters';
import type {
  AmountValue,
  InstantValue,
  MoneyContext,
} from '@/lib/valueFormatters.types';
import { ExactValue } from './ExactValue';

const subscribeZone = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverZone = () => 'UTC';

const useBrowserZone = () =>
  useSyncExternalStore(subscribeZone, browserZone, serverZone);

export function useTimeOfDayFormatter() {
  const locale = useLocale();
  const { preferences } = usePreferences();
  const zone = useBrowserZone();
  return (value: InstantValue) =>
    timeOfDayValue(value, locale, preferences.timeOfDay, zone);
}

/** Plain text for names, chart labels and other places markup cannot go; otherwise use Money. */
export function useMoneyText() {
  const locale = useLocale();
  const { preferences } = usePreferences();
  return (value: AmountValue, context: MoneyContext) =>
    moneyValue(value, {
      locale,
      context,
      preference: preferences.adaAmounts,
    });
}

export function TimeOfDay({ value }: { value: InstantValue }) {
  const formatTime = useTimeOfDayFormatter();
  const date = instant(value);
  return date ? (
    <time dateTime={date.toISOString()}>{formatTime(date)}</time>
  ) : (
    <>—</>
  );
}

export function DateValue({
  value,
  epoch,
  now,
  hideEpoch = false,
  besideTime = false,
}: {
  value: InstantValue;
  epoch?: number | null;
  now?: number;
  hideEpoch?: boolean;
  /** Stands beside a TimeOfDay, so it names the day in the zone of that time. */
  besideTime?: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations('valueFormatting');
  const { preferences } = usePreferences();
  const zone = useBrowserZone();
  const clock = useNow({
    updateInterval:
      preferences.dates === 'relative' && now === undefined
        ? 60_000
        : undefined,
  });
  const date = instant(value);
  const calendar = isCalendarDate(value);
  const exact = date
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: 'full',
        ...(calendar ? {} : { timeStyle: 'long' as const }),
        timeZone: 'UTC',
      }).format(date)
    : '';
  return (
    <span aria-live="off">
      {date ? (
        <ExactValue exact={exact}>
          <time dateTime={calendar ? value : date.toISOString()}>
            {dateValue(
              calendar ? value : date,
              locale,
              preferences.dates,
              now ?? clock.getTime(),
              besideTime && !calendar && preferences.timeOfDay === 'local'
                ? zone
                : 'UTC',
            )}
          </time>
        </ExactValue>
      ) : (
        '—'
      )}
      {!hideEpoch && (
        <>
          {' · '}
          {epoch !== null &&
          epoch !== undefined &&
          Number.isInteger(epoch) &&
          epoch >= 0
            ? t('epoch', { epoch })
            : t('unknownEpoch')}
        </>
      )}
    </span>
  );
}
