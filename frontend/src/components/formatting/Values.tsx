'use client';

import { useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import { useLocale, useNow, useTranslations } from 'next-intl';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import { usePreferences } from '@/hooks/usePreferences';
import {
  adaValue,
  dateValue,
  instant,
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
  element = <span />,
}: {
  exact: string;
  children: ReactNode;
  element?: ReactElement;
}) {
  return (
    <Tooltip type="description">
      <TooltipTrigger
        render={element}
        tabIndex={0}
        className={cx('rounded-small', focusRing)}
        aria-label={exact}
        title={exact}
      >
        <span aria-hidden="true">{children}</span>
      </TooltipTrigger>
      <TooltipContent className={tooltipContent}>{exact}</TooltipContent>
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

export function TimeOfDay({ value }: { value: InstantValue }) {
  const locale = useLocale();
  const { preferences } = usePreferences();
  const zone = useSyncExternalStore(subscribeZone, browserZone, serverZone);
  const date = instant(value);
  return date ? (
    <time dateTime={date.toISOString()}>
      {timeOfDayValue(date, locale, preferences.timeOfDay, zone)}
    </time>
  ) : (
    <>—</>
  );
}

export function DateValue({
  value,
  epoch,
  now,
}: {
  value: InstantValue;
  epoch?: number | null;
  now?: number;
}) {
  const locale = useLocale();
  const t = useTranslations('valueFormatting');
  const { preferences } = usePreferences();
  const clock = useNow({ updateInterval: 60_000 });
  const date = instant(value);
  if (!date) return <>—</>;
  const exact = new Intl.DateTimeFormat(locale, {
    dateStyle: 'full',
    timeStyle: 'long',
    timeZone: 'UTC',
  }).format(date);
  return (
    <span aria-live="off">
      <ExactValue
        exact={exact}
        element={<time dateTime={date.toISOString()} />}
      >
        {dateValue(date, locale, preferences.dates, now ?? clock.getTime())}
      </ExactValue>
      {' · '}
      {epoch != null && Number.isFinite(epoch)
        ? t('epoch', { epoch })
        : t('unknownEpoch')}
    </span>
  );
}
