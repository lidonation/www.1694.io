'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { useLocale, useNow, useTranslations } from 'next-intl';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import { usePreferences } from '@/hooks/usePreferences';
import {
  adaValue,
  dateValue,
  instant,
  isCalendarDate,
  timeOfDayValue,
} from '@/lib/valueFormatters';
import type {
  AdaContext,
  AmountValue,
  InstantValue,
} from '@/lib/valueFormatters.types';
import { cx, focusRing, tooltipContent } from '@/components/ui/classes';

function ExactValue({
  exact,
  children,
}: {
  exact: string;
  children: ReactNode;
}) {
  return (
    <Tooltip type="description">
      <TooltipTrigger
        render={<span role="img" />}
        tabIndex={0}
        className={cx('rounded-small', focusRing)}
        aria-label={exact}
        title={exact}
      >
        <span aria-hidden="true">{children}</span>
      </TooltipTrigger>
      <TooltipContent render={<span />} className={tooltipContent}>
        {exact}
      </TooltipContent>
    </Tooltip>
  );
}

export function AdaAmount({
  value,
  context = 'list',
}: {
  value: AmountValue;
  context?: AdaContext;
}) {
  const locale = useLocale();
  const { preferences } = usePreferences();
  const exact = adaValue(value, locale, preferences.adaAmounts, 'signing');
  if (exact === '—') return <>—</>;
  return (
    <ExactValue exact={exact}>
      {adaValue(value, locale, preferences.adaAmounts, context)}
    </ExactValue>
  );
}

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

export function useAdaFormatter() {
  const locale = useLocale();
  const { preferences } = usePreferences();
  return (value: AmountValue, context: AdaContext) =>
    adaValue(value, locale, preferences.adaAmounts, context);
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
