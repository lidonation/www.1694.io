'use client';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import { InfoBubble } from '@/components/ui/InfoBubble';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { Table, type TableColumn } from '@/components/ui/Table';
import { focusRing, cx } from '@/components/ui/classes';
import type { ChartCardProps, ChartRow, ChartValue } from './chart.types';
import {
  chartRows,
  chartGeometry,
  formatChartValue,
  markerInPeriod,
  isChartToken,
} from './chartGeometry';
import { SeriesMark, seriesColors } from './SeriesMark';
import { useChartTranslations } from './useChartTranslations';
import { ChartReading } from './chartReading';
import { ChartBar } from './ChartBar';
import { ChartPlot } from './ChartPlot';
import { ChartRowBars } from './ChartRowBars';

export function ChartCard(props: ChartCardProps) {
  const { title, series, unit, period, view = 'chart' } = props;
  const id = useId();
  const card = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [phone, setPhone] = useState(false);
  const [selected, setSelected] = useState<number | undefined>();
  const [expanded, setExpanded] = useState(false);
  const locale = useLocale();
  const t = useChartTranslations();
  // Malformed rows (bad numbers, duplicate ids or epochs, negative stacks)
  // show the honest error state instead of throwing out of render and taking
  // the whole page down with them.
  let rows: ChartRow[] = [];
  let invalid = false;
  try {
    rows = chartRows({
      ...props,
      rows: props.rows.filter((row) => row.epoch >= props.onRecordFrom),
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    invalid = true;
  }
  const status = invalid ? 'error' : (props.status ?? 'ready');
  const model = { ...props, rows };
  const epochs = [
    ...new Set([
      ...rows.map((r) => r.epoch),
      ...(props.rollingAverage
        ?.filter((p) => p.epoch >= period.from && p.epoch <= period.to)
        .map((p) => p.epoch) ?? []),
    ]),
  ].sort((a, b) => a - b);
  const selectedIndex = selected === undefined ? -1 : epochs.indexOf(selected);
  const selectedEpoch = selectedIndex < 0 ? undefined : selected;
  const selectedRows =
    selectedEpoch === undefined
      ? []
      : rows.filter((r) => r.epoch === selectedEpoch);
  const hasStripes = series.some(({ striped }) => striped);
  const format = (value: ChartValue | null) =>
    formatChartValue(value, unit, locale);
  const display = (value: ChartValue | null) =>
    unit === 'ada' || isChartToken(unit) ? (
      <Money
        value={value}
        currency={unit === 'ada' ? 'ADA' : unit}
        context="signing"
      />
    ) : (
      format(value)
    );
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(value));
  const selectedAverage = props.rollingAverage?.find(
    (point) => point.epoch === selectedEpoch,
  );
  const averageReading = selectedAverage
    ? t('readingValue', {
        series: props.averageLabel ?? '',
        value: format(selectedAverage.value),
      })
    : '';
  let reading = selectedRows.length
    ? t('reading', {
        epoch: t('readingEpoch', {
          epoch: selectedEpoch!,
          date: date(selectedRows[0].ended),
        }),
        figures: selectedRows
          .map((row) => {
            const values = series
              .filter(
                (s) => props.layout !== 'rows' || Number(row.values[s.key]) > 0,
              )
              .map((s) =>
                t('readingValue', {
                  series: s.label,
                  value: format(row.values[s.key]),
                }),
              )
              .join(' · ');
            // Rows omit zero counts, so an epoch with none still needs a reading.
            const figures = values || t('readingNone');
            return row.label || props.kind === 'marks'
              ? t('readingItem', { item: row.label ?? row.id, figures })
              : figures;
          })
          .join(' · '),
      })
    : '';
  if (!reading && selectedAverage)
    reading = t('readingEpochOnly', { epoch: selectedEpoch! });
  useLayoutEffect(() => {
    if (!plot.current) return;
    const node = plot.current;
    const measure = () => {
      setWidth(Math.max(200, node.getBoundingClientRect().width || 600));
      setPhone(window.innerWidth < 768);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [status, view]);
  const columns: TableColumn<ChartRow>[] = [
    { key: 'epoch', header: t('epoch'), cell: (row) => row.epoch, mono: true },
    ...(width < 900 && series.length >= 4
      ? []
      : [
          {
            key: 'ended',
            header: t('ended'),
            cell: (row: ChartRow) => date(row.ended),
          },
        ]),
    ...(props.kind === 'marks'
      ? [
          {
            key: 'item',
            header: t('item'),
            cell: (row: ChartRow) => row.label ?? row.id,
          },
        ]
      : []),
    ...series.map((s) => ({
      key: s.key,
      header: s.label,
      cell: (row: ChartRow) => display(row.values[s.key]),
      mono: true,
      align: 'end' as const,
    })),
  ];
  const visibleRows = rows.toReversed().slice(0, expanded ? undefined : 6);
  const hasData =
    rows.some((row) => series.some((s) => row.values[s.key] !== null)) ||
    props.rollingAverage?.some(
      (point) =>
        point.epoch >= period.from &&
        point.epoch <= period.to &&
        point.value !== null,
    );
  const geometry =
    status === 'ready' && hasData && view === 'chart'
      ? chartGeometry(model, width, phone)
      : undefined;
  const choose = (clientX: number) => {
    const rect = plot.current?.getBoundingClientRect();
    if (!geometry || !rect || !rect.width) return;
    const target = geometry.epochAt(
      ((clientX - rect.left) / rect.width) * width,
    );
    setSelected(
      epochs.reduce<number | undefined>(
        (best, epoch) =>
          best === undefined ||
          Math.abs(epoch - target) < Math.abs(best - target)
            ? epoch
            : best,
        undefined,
      ),
    );
  };
  const renderBody = () => {
    if (status === 'loading')
      return (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-64 w-full" />
        </LoadingPlaceholder>
      );
    if (status === 'error')
      return (
        <div className="gap-space-4 flex min-h-[320px] flex-col items-start justify-center">
          <p>{t('error')}</p>
          <Button variant="secondary" onClick={props.onRetry}>
            {t('retry')}
          </Button>
        </div>
      );
    if (!hasData)
      return (
        <p className="type-body-small flex min-h-[320px] items-center">
          {t('empty')}
        </p>
      );
    if (view === 'table' && props.tableContent) return props.tableContent;
    if (view === 'table' || !geometry)
      return (
        <>
          <Table
            caption={title}
            columns={props.tableColumns ? [...props.tableColumns] : columns}
            rows={visibleRows}
            getRowKey={(row) => row.id}
          />
          {rows.length > 6 && !expanded && (
            <Button variant="secondary" onClick={() => setExpanded(true)}>
              {t(props.kind === 'marks' ? 'showAllItems' : 'showAll', {
                count: rows.length,
              })}
            </Button>
          )}
        </>
      );
    if (props.chartContent) return props.chartContent;
    return (
      <>
        <p
          data-testid="chart-reading"
          className={cx(
            'type-caption border-border-subtle py-space-2 border-b wrap-anywhere',
            !props.plotHeight && 'min-h-16',
          )}
        >
          {[reading, averageReading].filter(Boolean).join(' ')}
        </p>
        <ChartReading
          count={epochs.length}
          index={selectedIndex}
          onIndexChange={(index) =>
            setSelected(index < 0 ? undefined : epochs[index])
          }
          aria-labelledby={`${id}-title`}
          aria-describedby={
            props.embedded ? `${id}-keys` : `${id}-keys ${id}-sentence`
          }
          className={cx('rounded-small', focusRing)}
          onPointerMove={(event) => {
            if (event.pointerType !== 'touch') choose(event.clientX);
          }}
          onPointerDown={(event) => choose(event.clientX)}
        >
          {props.layout === 'rows' ? (
            <ChartRowBars
              model={model}
              geometry={geometry}
              width={width}
              locale={locale}
              selectedEpoch={selectedEpoch}
            />
          ) : (
            <ChartPlot
              model={model}
              geometry={geometry}
              width={width}
              locale={locale}
              selectedEpoch={selectedEpoch}
              onRecordFrom={Math.max(
                props.recordStartKnown === false
                  ? period.from
                  : props.onRecordFrom,
                ...(props.coverage?.map(({ epoch }) => epoch) ?? []),
              )}
              averageLabel={
                props.referenceLabel ??
                t('average', { value: format(geometry.average) })
              }
            />
          )}
        </ChartReading>
        <p id={`${id}-keys`} className="sr-only">
          {[t('keys'), markerInPeriod(model)?.label].filter(Boolean).join(' ')}
        </p>
        <p
          data-testid="chart-live"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {[reading, averageReading].filter(Boolean).join(' ')}
        </p>
      </>
    );
  };
  return (
    <div
      ref={card}
      data-chart-card={props.embedded ? undefined : true}
      data-chart-kind={props.kind}
      className={
        props.embedded
          ? 'text-text-primary mt-space-4 min-w-0'
          : 'bg-surface-raised border-border-subtle rounded-medium text-text-primary p-space-4 md:p-space-5 min-w-0 border'
      }
    >
      {props.embedded ? (
        <p id={`${id}-title`} className="type-label">
          {title}
        </p>
      ) : (
        <>
          <div className="gap-space-4 flex min-h-11 items-center justify-between">
            <h3
              id={`${id}-title`}
              className="type-title-sm min-w-0 wrap-anywhere"
            >
              {title}
            </h3>
            <InfoBubble
              label={t('about', { title })}
              title={title}
              cardRef={card}
            >
              {props.definition}{' '}
              <a
                className="text-action-primary underline"
                href={props.definitionsHref}
              >
                {t('definitions')}
              </a>
            </InfoBubble>
          </div>
          <p className="type-caption text-text-secondary">
            {props.unitDescription}
            {props.kind === 'bars' && phone ? ` · ${t('grouped')}` : ''}
          </p>
          <div className="my-space-2 gap-space-2 flex flex-wrap">
            {series.some((s) => s.derived) && (
              <Badge kind="neutral" outlined mark="ring">
                {t('derived')}
              </Badge>
            )}
            {props.curated && (
              <Badge kind="neutral" outlined mark="ring">
                {t('curated')}
              </Badge>
            )}
          </div>
        </>
      )}
      {props.plotLabel ? (
        <p className="type-label mt-space-3">{props.plotLabel}</p>
      ) : null}
      {props.beforeChart}
      <div
        ref={plot}
        className={cx('min-w-0', !props.plotHeight && 'min-h-[320px]')}
      >
        {renderBody()}
      </div>
      {status === 'loading' && series.length > 1 && (
        <Skeleton className="mt-space-3 h-6 w-3/4" />
      )}
      {status === 'loading' && <Skeleton className="mt-space-3 h-12 w-full" />}
      {status === 'ready' &&
        hasData &&
        props.layout !== 'rows' &&
        view === 'chart' &&
        (series.length > 1 || props.rollingAverage) && (
          <ul
            data-legend
            className="type-caption mt-space-3 gap-x-space-5 gap-y-space-2 flex flex-wrap"
          >
            {series.map((s, i) => (
              <li key={s.key} className="gap-space-2 flex min-w-0 items-center">
                <svg
                  width={16}
                  height={16}
                  aria-hidden="true"
                  className="shrink-0"
                  style={{ color: seriesColors[i] }}
                >
                  {hasStripes ? (
                    <ChartBar
                      x={1}
                      y={1}
                      width={14}
                      height={14}
                      seriesIndex={i}
                      derived={s.derived}
                      striped={s.striped}
                    />
                  ) : (
                    <SeriesMark index={i} outline={s.derived} />
                  )}
                </svg>
                <span className="wrap-anywhere">
                  {s.label}{' '}
                  <span className="font-mono">
                    {display(rows.at(-1)?.values[s.key] ?? null)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      {status === 'ready' &&
        hasData &&
        props.rollingAverage &&
        props.averageLabel && (
          <p className="type-caption mt-space-2 gap-space-2 flex items-center">
            <svg
              width="18"
              height="18"
              aria-hidden="true"
              style={{ color: seriesColors[1] }}
            >
              <SeriesMark index={1} outline />
            </svg>
            {props.averageLabel}
          </p>
        )}
      {props.children}
      {!props.embedded && status === 'ready' && hasData && (
        <p
          id={`${id}-sentence`}
          className="type-body-small mt-space-3 wrap-anywhere"
        >
          {props.sentence({ rows, series, format })}
        </p>
      )}
      {props.coverage
        ?.filter(({ epoch }) => period.from < epoch)
        .map(({ label, epoch }) => (
          <p
            key={label}
            className="type-caption text-text-secondary mt-space-2"
          >
            {label}: {t('missing', { epoch })}
          </p>
        ))}
      {props.recordStartKnown !== false &&
        props.recordNotice !== false &&
        period.from < props.onRecordFrom && (
          <p className="type-caption text-text-secondary mt-space-2">
            {t('missing', { epoch: props.onRecordFrom })}
          </p>
        )}
      {props.stale && (
        <p className="type-caption text-status-warning mt-space-2">
          {t('stale', {
            epoch:
              props.dataThroughEpoch ??
              rows.at(-1)?.epoch ??
              props.updatedEpoch,
          })}
        </p>
      )}
      {!props.embedded && (
        <p className="type-caption text-text-secondary border-border-subtle mt-space-4 pt-space-3 border-t wrap-anywhere">
          {props.sourceCaption ??
            t(
              props.recordStartKnown === false
                ? 'sourceWithoutStart'
                : 'source',
              {
                source: props.source,
                from: props.onRecordFrom,
                updated: props.updatedEpoch ?? '—',
              },
            )}
        </p>
      )}
    </div>
  );
}
