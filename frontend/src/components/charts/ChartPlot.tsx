'use client';
import type { ChartModel } from './chart.types';
import {
  chartNumber,
  formatChartValue,
  markerInPeriod,
  type ChartGeometry,
} from './chartGeometry';
import { ChartBar } from './ChartBar';
import { SeriesMark, seriesColors } from './SeriesMark';

/** Below this width a full marker label can leave the plot or cover the axis. */
const MIN_FULL_LABEL_WIDTH = 600;

export function ChartPlot({
  model,
  geometry: g,
  width,
  locale,
  selectedEpoch,
  averageLabel,
  onRecordFrom,
}: {
  model: ChartModel;
  geometry: ChartGeometry;
  width: number;
  locale: string;
  selectedEpoch?: number;
  averageLabel: string;
  onRecordFrom: number;
}) {
  const path = (points: ({ x: number; y: number } | null)[]) =>
    points
      .map((point, index) => {
        if (!point) return '';
        if (index === 0 || !points[index - 1]) return `M${point.x},${point.y}`;
        if (model.stepped) return `H${point.x} V${point.y}`;
        return `L${point.x},${point.y}`;
      })
      .join(' ');
  const epochAnchor = (index: number, count: number) => {
    if (index === 0) return 'start';
    if (index === count - 1) return 'end';
    return 'middle';
  };
  const marker = markerInPeriod(model);
  const markerX = marker ? g.edge(marker.epoch) : 0;
  const markerOnRight = markerX > (g.left + g.right) / 2;
  return (
    <svg
      data-chart-svg
      data-kind={model.kind}
      data-min={g.min}
      data-max={g.max}
      viewBox={`0 0 ${width} ${model.plotHeight ?? 256}`}
      className="block w-full overflow-visible"
      aria-hidden="true"
    >
      {model.period.from < onRecordFrom && (
        <rect
          data-unrecorded
          x={g.left}
          y={g.top}
          width={Math.max(
            0,
            g.edge(Math.min(onRecordFrom, model.period.to)) - g.left,
          )}
          height={g.bottom - g.top}
          fill="var(--surface-sunken)"
        />
      )}
      {g.ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={g.left}
            x2={g.right}
            y1={g.y(tick)}
            y2={g.y(tick)}
            stroke="var(--border-subtle)"
          />
          <text
            x={g.left - 8}
            y={g.y(tick) + 4}
            textAnchor="end"
            className="fill-text-secondary font-mono text-[12px]"
          >
            {formatChartValue(tick, model.unit, locale, true)}
            {model.unit === 'epochs' ? ' e' : ''}
          </text>
        </g>
      ))}
      {g.epochTicks.map((epoch, i) => (
        <text
          key={epoch}
          data-epoch-label
          x={g.x(epoch)}
          y={245}
          textAnchor={epochAnchor(i, g.epochTicks.length)}
          className="fill-text-secondary font-mono text-[12px]"
        >
          {epoch}
        </text>
      ))}
      {model.kind === 'bars' &&
        g.bars.map((bar) => {
          if (bar.values.some((value) => value === null)) return null;
          let sum = 0;
          const slot =
            (g.right - g.left) /
            Math.max(1, (model.period.to - model.period.from + 1) / g.group);
          const center = g.x(bar.epoch + (g.group - 1) / 2);
          return (
            <g key={bar.epoch} data-bar-from={bar.epoch} data-bar-to={bar.end}>
              {bar.values.map((value, i) => {
                if (value === null) return null;
                const bottom = g.y(sum);
                sum += value;
                return (
                  <ChartBar
                    key={model.series[i].key}
                    x={Math.max(g.left, center - slot * 0.35)}
                    y={g.y(sum)}
                    width={Math.min(
                      slot * 0.7,
                      g.right - Math.max(g.left, center - slot * 0.35),
                    )}
                    height={bottom - g.y(sum)}
                    seriesIndex={i}
                    derived={model.series[i].derived}
                    striped={model.series[i].striped}
                  />
                );
              })}
            </g>
          );
        })}
      {model.kind === 'bands' &&
        model.series.map((s, i) => {
          const points = g.rows.map((row) => {
            const values = model.series
              .slice(0, i + 1)
              .map((series) => row.values[series.key]);
            if (values.some((v) => v === null)) return null;
            const upper = values.reduce<number>(
              (sum, v) => sum + chartNumber(v!),
              0,
            );
            return {
              x: g.x(row.epoch),
              top: g.y(upper),
              bottom: g.y(upper - chartNumber(row.values[s.key]!)),
            };
          });
          const segments: NonNullable<(typeof points)[number]>[][] = [];
          let previous: number | undefined;
          points.forEach((p, index) => {
            if (!p) {
              previous = undefined;
              return;
            }
            if (previous === undefined || g.rows[index].epoch !== previous + 1)
              segments.push([]);
            segments.at(-1)!.push(p);
            previous = g.rows[index].epoch;
          });
          return (
            <g key={s.key} style={{ color: seriesColors[i] }}>
              {segments.map((segment) => (
                <g key={segment[0].x}>
                  <path
                    data-band
                    fill={s.derived ? 'none' : 'currentColor'}
                    fillOpacity={0.22}
                    d={`${path(segment.map((p) => ({ x: p.x, y: p.top })))} ${segment
                      .toReversed()
                      .map((p) => `L${p.x},${p.bottom}`)
                      .join(' ')} Z`}
                  />
                  <path
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    d={path(segment.map((p) => ({ x: p.x, y: p.top })))}
                  />
                </g>
              ))}
            </g>
          );
        })}
      {model.kind === 'line' &&
        model.series.map((s, i) => (
          <path
            key={s.key}
            data-line
            fill="none"
            stroke={seriesColors[i]}
            strokeWidth={2}
            d={path(
              g.rows.flatMap((row, index) => {
                const value = row.values[s.key];
                const point =
                  value === null
                    ? null
                    : { x: g.x(row.epoch), y: g.y(chartNumber(value)) };
                return index > 0 && row.epoch !== g.rows[index - 1].epoch + 1
                  ? [null, point]
                  : [point];
              }),
            )}
          />
        ))}
      {model.kind === 'marks' && !model.rollingAverage && (
        <g>
          <line
            data-average
            x1={g.left}
            x2={g.right}
            y1={g.y(g.average)}
            y2={g.y(g.average)}
            stroke={seriesColors[0]}
            strokeDasharray="5 4"
          />
          <text
            x={g.right}
            y={Math.max(12, g.y(g.average) - 8)}
            textAnchor="end"
            className="fill-text-primary font-mono text-[12px]"
          >
            {averageLabel}
          </text>
        </g>
      )}
      {model.rollingAverage && (
        <path
          data-rolling-average
          fill="none"
          stroke={seriesColors[1]}
          strokeWidth={2}
          d={path(
            model.rollingAverage
              .filter(
                ({ epoch }) =>
                  epoch >= model.period.from && epoch <= model.period.to,
              )
              .flatMap((point, index, points) => {
                const next =
                  point.value === null
                    ? null
                    : { x: g.x(point.epoch), y: g.y(point.value) };
                return index > 0 && point.epoch !== points[index - 1].epoch + 1
                  ? [null, next]
                  : [next];
              }),
          )}
        />
      )}
      {model.kind !== 'bars' &&
        model.series.map((s, i) => {
          const rows =
            model.kind === 'marks'
              ? g.rows
              : g.rows.filter((r) => r.values[s.key] !== null).slice(-1);
          return rows.map((row) => {
            const value = row.values[s.key];
            if (value === null) return null;
            let upper = chartNumber(value);
            if (model.kind === 'bands') {
              const parts = model.series
                .slice(0, i + 1)
                .map((series) => row.values[series.key]);
              if (parts.some((part) => part === null)) return null;
              upper = parts.reduce<number>(
                (sum, part) => sum + chartNumber(part!),
                0,
              );
            }
            return (
              <g key={`${s.key}:${row.id}`} style={{ color: seriesColors[i] }}>
                <SeriesMark
                  index={i}
                  x={g.x(row.epoch)}
                  y={g.y(upper)}
                  outline={s.derived}
                />
              </g>
            );
          });
        })}
      {marker && (
        <g data-marker>
          <line
            x1={markerX}
            x2={markerX}
            y1={0}
            y2={g.bottom}
            stroke="var(--text-secondary)"
            strokeWidth={2}
          />
          <text
            x={markerX + (markerOnRight ? -8 : 8)}
            y={10}
            textAnchor={markerOnRight ? 'end' : 'start'}
            className="fill-text-primary text-[12px]"
          >
            {width < MIN_FULL_LABEL_WIDTH ? marker.shortLabel : marker.label}
          </text>
        </g>
      )}
      {selectedEpoch !== undefined && (
        <line
          data-reading-line
          x1={g.x(selectedEpoch)}
          x2={g.x(selectedEpoch)}
          y1={g.top}
          y2={g.bottom}
          stroke="var(--text-primary)"
          strokeDasharray="3 3"
        />
      )}
    </svg>
  );
}
