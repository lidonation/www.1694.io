'use client';

import { useLocale, useNow } from 'next-intl';
import type { ReactNode } from 'react';
import { Money, moneyValues } from '@/components/formatting/Money';
import { usePreferences } from '@/hooks/usePreferences';
import { dateValue, instant, isCalendarDate } from '@/lib/valueFormatters';
import { Icon } from '@/components/ui/Icon';
import { cx } from '@/components/ui/classes';
import { FigureStub } from './FigureStub';
import { useFigureTranslations } from './useFigureTranslations';
import {
  decimalText,
  figureDifference,
  isNumericFigure,
  isZeroFigure,
  numericSpeech,
  numericText,
} from './figureValues';
import type {
  FigureBySourceProps,
  FigureSource,
  NumericFigure,
} from './figures.types';

const arrangementClass = {
  beside:
    'grid grid-cols-1 items-start @min-[28rem]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]',
  below: 'flex flex-col',
} as const;

export function FigureSourceGrid({ children }: { children: ReactNode }) {
  return (
    <div className="gap-space-5 shell:grid-cols-3 grid min-w-0 grid-cols-1">
      {children}
    </div>
  );
}

function SourceRow({
  source,
  metric,
  primary,
  showSource,
  arrangement,
  none = false,
}: {
  source: FigureSource;
  metric: string;
  primary: boolean;
  showSource: boolean;
  arrangement: 'below' | 'beside';
  none?: boolean;
}) {
  const t = useFigureTranslations();
  const locale = useLocale();
  const { preferences } = usePreferences();
  const now = useNow({
    updateInterval: preferences.dates === 'relative' ? 60_000 : undefined,
  });
  const date = instant(source.readAt);
  if (!date) throw new RangeError('Invalid source read date');
  const dateLocale = locale === 'en' ? 'en-GB' : locale;
  // Keep day-precision reads as dates rather than an invented UTC midnight.
  const read = isCalendarDate(source.readAt) ? source.readAt : date;
  const absolute = dateValue(read, dateLocale, 'date', now.getTime());
  const readDate = dateValue(
    read,
    dateLocale,
    preferences.dates,
    now.getTime(),
  ).replace(/\s/g, '\u00a0');
  const value = source.value;
  const entity = source.from === 'entity';
  const sourceName = t(entity ? 'entitySourceName' : 'sourceName', {
    source: source.label,
    date: absolute,
  });
  const sourceLabel = (
    <>
      <span className="inline-flex align-middle">
        <Icon name="info" size={16} />
      </span>{' '}
      {t.rich(entity ? 'entitySourceLabel' : 'sourceLabel', {
        source: source.label,
        date: () => (
          <time
            dateTime={
              isCalendarDate(source.readAt) ? source.readAt : date.toISOString()
            }
            className="whitespace-nowrap"
          >
            {readDate}
          </time>
        ),
      })}
    </>
  );
  if (value.kind === 'not-published' || value.kind === 'not-imported')
    return (
      <div className={cx('gap-space-2 min-w-0', arrangementClass[arrangement])}>
        <p
          className={cx(
            'type-caption text-text-secondary mb-space-2',
            !showSource && 'sr-only',
          )}
        >
          {sourceLabel}
        </p>
        <FigureStub
          metric={metric}
          state={value.kind}
          sourceName={sourceName}
        />
      </div>
    );
  let text: ReactNode;
  let speech: string;
  if (value.kind === 'quote')
    speech = text = t('quotation', { text: value.text });
  else if (value.kind === 'token') {
    speech = `${decimalText(value.amount, locale)} ${value.ticker}`;
    text = (
      <Money value={value.amount} currency={value.ticker} context="signing" />
    );
  } else {
    text =
      value.kind === 'ada' ? (
        <Money lovelace={value.lovelace} context="signing" />
      ) : (
        numericText(value, locale)
      );
    speech = numericSpeech(value, locale);
    if (value.kind === 'ada') speech = t('adaSpeech', { value: speech });
  }
  if (none) speech = t('noneName', { value: speech });
  return (
    <figure
      aria-label={t('figureName', { source: sourceName, value: speech })}
      className={cx('gap-space-2 min-w-0', arrangementClass[arrangement])}
    >
      <figcaption
        className={cx(
          'type-caption text-text-secondary min-w-0 wrap-anywhere',
          !showSource && !none && 'sr-only',
        )}
      >
        {sourceLabel}
      </figcaption>
      <span
        className={cx(
          'min-w-0 wrap-anywhere',
          primary ? 'type-title-lg' : 'type-title-md',
        )}
      >
        {text}
      </span>
      {none && (
        <span className="type-body-small min-w-0 wrap-anywhere">
          {t('chainShowsNone')}
        </span>
      )}
    </figure>
  );
}

const numericValues = (value: NumericFigure, locale: string) =>
  value.kind === 'ada'
    ? moneyValues({ value: { lovelace: value.lovelace, context: 'signing' } })
    : { value: numericText(value, locale) };

export function FigureBySource({
  metric,
  groupName,
  chain,
  groupReports,
  reports = [],
  arrangement = 'below',
  showAgreement = false,
  explainZero = false,
  showSource,
  chainLabel,
}: FigureBySourceProps) {
  const t = useFigureTranslations();
  const locale = useLocale();
  const sources: FigureSource[] = [
    ...(chain ? [{ ...chain, label: chainLabel ?? t('onChain') }] : []),
    ...(groupReports ? reports : []),
  ];
  const difference =
    chain && groupReports && reports[0]
      ? figureDifference(chain.value, reports[0].value)
      : null;
  const agrees = difference !== null && isZeroFigure(difference);
  const ownConflict =
    groupReports &&
    reports.some((report, index) =>
      reports.slice(0, index).some((other) => {
        const delta = figureDifference(report.value, other.value);
        if (delta) return !isZeroFigure(delta);
        return (
          report.value.kind === 'quote' &&
          other.value.kind === 'quote' &&
          report.value.text !== other.value.text
        );
      }),
    );
  // Agreement names the shared figure; disagreement names only the gap.
  const comparison =
    agrees && chain && isNumericFigure(chain.value)
      ? t.rich('agreement', numericValues(chain.value, locale))
      : difference && t.rich('difference', numericValues(difference, locale));
  return (
    <div
      data-arrangement={arrangement}
      className="text-text-primary gap-space-3 @container flex min-w-0 flex-col"
    >
      {sources.map((source, index) => (
        <SourceRow
          key={source.id}
          source={source}
          metric={metric}
          primary={index === 0}
          showSource={showSource ?? (groupReports || !chain)}
          arrangement={arrangement}
          none={
            explainZero &&
            index === 0 &&
            Boolean(chain) &&
            isNumericFigure(source.value) &&
            isZeroFigure(source.value)
          }
        />
      ))}
      {groupReports && reports.length === 0 && (
        <p className="type-body-small">{t('noGroupFigure')}</p>
      )}
      {!chain && reports.length > 0 && groupReports && (
        <p className="type-body-small">
          {t('groupOnly', { group: groupName })}
        </p>
      )}
      {difference && (!agrees || showAgreement) && (
        <p className="type-body-small">
          <strong>{comparison}</strong>
        </p>
      )}
      {ownConflict && (
        <p className="type-body-small">
          <strong>{t('ownConflict')}</strong>
        </p>
      )}
    </div>
  );
}
