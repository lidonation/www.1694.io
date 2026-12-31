import { seriesColors } from './SeriesMark';

const STRIPE_GAP = 5;
/** Below this width the border would cover the gaps between the stripes. */
const MIN_BORDERED_WIDTH = 4;

export function ChartBar({
  x,
  y,
  width,
  height,
  seriesIndex,
  derived = false,
  striped = false,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  seriesIndex: number;
  derived?: boolean;
  striped?: boolean;
}) {
  const color = seriesColors[seriesIndex];
  const bordered =
    !striped || width >= MIN_BORDERED_WIDTH || height <= STRIPE_GAP;
  // Without a border the first stripe marks the top, so the bar keeps its height.
  const firstStripe = bordered ? y + STRIPE_GAP : y + 1;
  const stripes = striped
    ? Array.from(
        { length: Math.max(0, Math.ceil(height / STRIPE_GAP) - 1) },
        (_, i) => `M${x},${firstStripe + i * STRIPE_GAP}h${width}`,
      ).join('')
    : '';
  return (
    <>
      <rect
        data-chart-bar
        data-series={seriesIndex}
        data-derived={derived || undefined}
        data-striped={striped || undefined}
        x={x}
        y={y}
        width={Math.max(0, width)}
        height={Math.max(0, height)}
        fill={derived || striped ? 'none' : color}
        stroke={bordered ? color : 'none'}
        strokeWidth={striped ? 1 : 2}
      />
      {stripes && (
        <path data-stripes d={stripes} stroke={color} strokeWidth={2} />
      )}
    </>
  );
}
