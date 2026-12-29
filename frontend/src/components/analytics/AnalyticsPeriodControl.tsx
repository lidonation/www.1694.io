'use client';

import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@ui-sdk/react/popover';
import { useFormatter, useTranslations } from 'next-intl';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { cx, focusRing, outlinedControl } from '@/components/ui/classes';
import { parseEpoch } from '@/lib/analyticsAddress';
import {
  DEFAULT_EPOCH_COUNT,
  RECENT_EPOCH_COUNT,
  epochBoundary,
  epochPresets,
  type AnalyticsCalendar,
} from '@/lib/analyticsEpochs';
import type { AnalyticsPeriod } from './analytics.types';

export function AnalyticsPeriodControl({
  period,
  currentEpoch,
  calendar,
  onChange,
}: {
  period: AnalyticsPeriod | null;
  currentEpoch: number | null;
  calendar: AnalyticsCalendar;
  onChange: (period: AnalyticsPeriod) => void;
}) {
  const t = useTranslations('analytics');
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [error, setError] = useState<{
    field: 'from' | 'to';
    message: string;
  }>();
  const first = useRef<HTMLInputElement>(null);
  const last = useRef<HTMLInputElement>(null);
  const presets =
    currentEpoch === null ? null : epochPresets(currentEpoch, calendar);
  const choices = presets
    ? (Object.keys(presets) as (keyof typeof presets)[])
    : [];
  const selected = choices.find(
    (key) =>
      period?.from === presets?.[key].from && period?.to === presets?.[key].to,
  );
  const label = period ? t('range', period) : t('loadingEpochs');
  const yearLabel = calendar.defaultSpansYear ? 'year' : 'yearShort';
  const dates =
    period && currentEpoch !== null
      ? format.dateTimeRange(
          epochBoundary(period.from, calendar),
          epochBoundary(period.to + 1, calendar),
          { dateStyle: 'long', timeZone: 'UTC' },
        )
      : null;

  function choose(next: AnalyticsPeriod) {
    onChange(next);
    setOpen(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (currentEpoch === null) return;
    const from = parseEpoch(first.current?.value);
    const to = parseEpoch(last.current?.value);
    const end = to === null ? null : Math.min(to, currentEpoch);
    if (from === null || from > currentEpoch || (end !== null && from > end)) {
      setError({
        field: 'from',
        message: t(
          from !== null && from <= currentEpoch
            ? 'epochOrderError'
            : 'epochInputError',
          { currentEpoch },
        ),
      });
      first.current?.focus();
    } else if (end === null) {
      setError({
        field: 'to',
        message: t('epochInputError', { currentEpoch }),
      });
      last.current?.focus();
    } else {
      choose({ from, to: end });
    }
  }

  return (
    <div className="gap-space-3 flex min-w-0 flex-wrap items-center">
      <div className="gap-space-2 flex min-w-0 flex-wrap items-center">
        <span className="type-label text-text-primary">{t('period')}</span>
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) {
              setCustom(false);
              setError(undefined);
            }
          }}
        >
          <PopoverTrigger
            disabled={currentEpoch === null}
            aria-label={t('periodControl', { range: label })}
            className={cx(
              'type-label rounded-pill gap-space-2 px-space-4 py-space-2 flex min-h-11 max-w-full items-center text-start',
              outlinedControl,
            )}
          >
            {label}
            <Icon name="chevron-down" size={16} />
          </PopoverTrigger>
          {presets && period && currentEpoch !== null ? (
            <PopoverContent
              align="start"
              sideOffset={4}
              collisionPadding={16}
              className="border-border-control bg-surface-raised rounded-medium p-space-2 max-h-[var(--available-height,24rem)] w-[min(21.25rem,calc(100dvw-2rem))] overflow-y-auto border"
            >
              <PopoverTitle className="sr-only">{t('period')}</PopoverTitle>
              <ul>
                {choices.map((key) => (
                  <li key={key}>
                    <button
                      type="button"
                      aria-pressed={key === selected}
                      onClick={() => choose(presets[key])}
                      className={optionClass}
                    >
                      {t(`presets.${key === 'year' ? yearLabel : key}`, {
                        count:
                          key === 'recent'
                            ? RECENT_EPOCH_COUNT
                            : DEFAULT_EPOCH_COUNT,
                        epoch: calendar.governanceFrom,
                      })}
                      {key === selected ? (
                        <Icon name="check" size={16} />
                      ) : null}
                    </button>
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    aria-expanded={custom}
                    className={optionClass}
                    onClick={() => setCustom(!custom)}
                  >
                    {t('chooseEpochs')}
                    {!selected ? <Icon name="check" size={16} /> : null}
                  </button>
                </li>
              </ul>
              {custom ? (
                <form
                  noValidate
                  className="gap-space-3 p-space-2 flex flex-col"
                  onSubmit={submit}
                >
                  <Field
                    label={t('firstEpoch')}
                    ref={first}
                    type="number"
                    min={0}
                    max={currentEpoch}
                    step={1}
                    required
                    defaultValue={String(period.from)}
                    onChange={() => setError(undefined)}
                    description={t('onRecord', {
                      from: calendar.onRecordFrom,
                      to: currentEpoch,
                    })}
                    error={error?.field === 'from' ? error.message : undefined}
                  />
                  <Field
                    label={t('lastEpoch')}
                    ref={last}
                    type="number"
                    min={0}
                    step={1}
                    required
                    defaultValue={String(period.to)}
                    onChange={() => setError(undefined)}
                    error={error?.field === 'to' ? error.message : undefined}
                  />
                  <Button type="submit">{t('applyEpochs')}</Button>
                </form>
              ) : null}
            </PopoverContent>
          ) : null}
        </Popover>
      </div>
      {period && dates ? (
        <p className="type-caption text-text-secondary">
          {t('periodCaption', { count: period.to - period.from + 1, dates })}
        </p>
      ) : null}
    </div>
  );
}

const optionClass = cx(
  'type-body text-text-primary rounded-small ui-hover:bg-state-hover aria-pressed:bg-surface-sunken flex min-h-11 w-full items-center justify-between gap-space-3 px-space-3 py-space-2 text-start aria-pressed:font-semibold',
  'ui-focus:-outline-offset-2',
  focusRing,
);
