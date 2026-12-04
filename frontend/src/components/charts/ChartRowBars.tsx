'use client';
import type { ChartModel } from './chart.types';
import type { ChartGeometry } from './chartGeometry';
import { formatChartValue } from './chartGeometry';

export function ChartRowBars({
  model,
  geometry: g,
  width,
  locale,
  selectedEpoch,
}: {
  model: ChartModel;
  geometry: ChartGeometry;
  width: number;
  locale: string;
  selectedEpoch?: number;
}) {
  const compact = width < 700;
  const rowHeight = compact ? 76 : 52;
  const maximum = Math.max(
    1,
    ...g.bars.flatMap((bar) => bar.values.map((v) => v ?? 0)),
  );
  const epochAnchor = (index: number, total: number) => {
    if (index === 0) return 'start';
    if (index === total - 1) return 'end';
    return 'middle';
  };
  const top = 18;
  const bottom = model.series.length * rowHeight;
  return (
    <svg
      data-chart-svg
      data-kind="row-bars"
      data-scale-max={maximum}
      viewBox={`0 0 ${width} ${bottom + 38}`}
      className="block w-full"
      aria-hidden="true"
    >
      {model.series.map((series, index) => {
        const baseline = (index + 1) * rowHeight - 8;
        const total = g.rows.reduce(
          (sum, row) => sum + Number(row.values[series.key] ?? 0),
          0,
        );
        return (
          <g key={series.key} data-row-series={series.key}>
            <text
              x={0}
              y={compact ? index * rowHeight + top : baseline - 14}
              className="fill-text-primary text-[13px]"
            >
              {series.label} · {formatChartValue(total, 'count', locale)}
            </text>
            <text
              x={g.left - 8}
              y={baseline - 35}
              textAnchor="end"
              className="fill-text-secondary font-mono text-[10px]"
            >
              {formatChartValue(maximum, 'count', locale)}
            </text>
            <text
              x={g.left - 8}
              y={baseline + 3}
              textAnchor="end"
              className="fill-text-secondary font-mono text-[10px]"
            >
              0
            </text>
            <line
              x1={g.left}
              x2={g.right}
              y1={baseline}
              y2={baseline}
              stroke="var(--border-subtle)"
            />
            {g.bars.map((bar) => {
              const count = bar.values[index];
              if (!count) return null;
              const height = (count / maximum) * 38;
              return (
                <rect
                  key={bar.epoch}
                  data-row-bar
                  data-count={count}
                  x={g.edge(bar.epoch) + 1}
                  y={baseline - height}
                  width={Math.max(
                    1,
                    g.edge(bar.end + 1) - g.edge(bar.epoch) - 2,
                  )}
                  height={height}
                  fill="var(--data-1)"
                />
              );
            })}
          </g>
        );
      })}
      {g.epochTicks.map((epoch, i) => (
        <text
          key={epoch}
          data-epoch-label
          x={g.x(epoch)}
          y={bottom + 24}
          textAnchor={epochAnchor(i, g.epochTicks.length)}
          className="fill-text-secondary font-mono text-[12px]"
        >
          {epoch}
        </text>
      ))}
      {selectedEpoch !== undefined && (
        <line
          data-reading-line
          x1={g.x(selectedEpoch)}
          x2={g.x(selectedEpoch)}
          y1={0}
          y2={bottom}
          stroke="var(--text-primary)"
          strokeDasharray="3 3"
        />
      )}
    </svg>
  );
}
