import { seriesColors } from './SeriesMark';
export function ChartBar({
  x,
  y,
  width,
  height,
  seriesIndex,
  derived = false,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  seriesIndex: number;
  derived?: boolean;
}) {
  return (
    <rect
      data-chart-bar
      data-series={seriesIndex}
      data-derived={derived || undefined}
      x={x}
      y={y}
      width={Math.max(0, width)}
      height={Math.max(0, height)}
      fill={derived ? 'none' : seriesColors[seriesIndex]}
      stroke={seriesColors[seriesIndex]}
      strokeWidth={2}
    />
  );
}
