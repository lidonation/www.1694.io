export const seriesShapes = [
  'circle',
  'square',
  'diamond',
  'triangle',
  'ring',
] as const;
export const seriesColors = [
  'var(--data-1)',
  'var(--data-2)',
  'var(--data-3)',
  'var(--data-4)',
  'var(--data-5)',
] as const;
export function SeriesMark({
  index,
  outline = false,
  x = 8,
  y = 8,
}: {
  index: number;
  outline?: boolean;
  x?: number;
  y?: number;
}) {
  const shape = seriesShapes[index];
  const props = {
    fill:
      outline || shape === 'ring' ? 'var(--surface-raised)' : 'currentColor',
    stroke: 'currentColor',
    strokeWidth: 2,
  };
  let mark;
  if (shape === 'circle' || shape === 'ring')
    mark = <circle cx={x} cy={y} r={4} {...props} />;
  else if (shape === 'square')
    mark = <rect x={x - 4} y={y - 4} width={8} height={8} {...props} />;
  else
    mark = (
      <path
        d={
          shape === 'diamond'
            ? `M${x} ${y - 5}L${x + 5} ${y}L${x} ${y + 5}L${x - 5} ${y}Z`
            : `M${x} ${y - 5}L${x + 5} ${y + 4}L${x - 5} ${y + 4}Z`
        }
        {...props}
      />
    );
  return (
    <g data-shape={shape} data-outline={outline ? 'true' : undefined}>
      {mark}
    </g>
  );
}
