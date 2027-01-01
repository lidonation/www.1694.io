import type { AwardSource } from '@/lib/entityBodyOfWork';
import type { NetworkLinkKind, NetworkNode, NodeOf } from '@/lib/entityNetwork';
import {
  funderRadius,
  nodeRadius,
  personRadius,
  sizeStep,
} from '@/lib/networkSizes';

/** The line says what a link is. Its colour only repeats that. */
export const linkStyles: Record<
  NetworkLinkKind,
  { className: string; strokeDasharray?: string; strokeWidth: number }
> = {
  received: { className: 'stroke-(--data-1)', strokeWidth: 1.25 },
  administered: {
    className: 'stroke-(--data-2)',
    strokeDasharray: '7 5',
    strokeWidth: 2.5,
  },
  related: {
    className: 'stroke-(--data-3)',
    strokeDasharray: '9 4 2 4',
    strokeWidth: 2,
  },
  role: {
    className: 'stroke-(--data-5)',
    strokeDasharray: '0.1 5',
    strokeWidth: 2.5,
  },
};

export function LinkSample({ kind }: { kind: NetworkLinkKind }) {
  return (
    <svg
      aria-hidden="true"
      width="32"
      height="8"
      data-link={kind}
      className="shrink-0"
    >
      <line
        x1="2"
        x2="30"
        y1="4"
        y2="4"
        strokeLinecap="round"
        {...linkStyles[kind]}
      />
    </svg>
  );
}

const funderMarks: Record<AwardSource, string> = {
  'cardano-treasury': 'CT',
  'intersect-grants': 'IN',
  alphagrowth: 'AL',
  'cardano-builder-dao': 'CB',
  amaru: 'AM',
  'project-catalyst': 'PC',
};

const edge = 'stroke-surface-raised';

/** The shape says what a node is, drawn around 0, 0. */
export function NodeShape({
  node,
  currency,
}: {
  node: NetworkNode;
  currency: string;
}) {
  if (node.kind === 'funder')
    return (
      <>
        <rect
          x={-funderRadius}
          y={-funderRadius}
          width={funderRadius * 2}
          height={funderRadius * 2}
          rx="10"
          strokeWidth="2"
          className={`fill-text-primary ${edge}`}
        />
        <text
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="15"
          className="fill-surface-raised font-semibold"
        >
          {funderMarks[node.source]}
        </text>
      </>
    );
  if (node.kind === 'person')
    return (
      <path
        d={`M0 ${-personRadius}L${personRadius} 0L0 ${personRadius}L${-personRadius} 0Z`}
        strokeWidth="1.5"
        className={`fill-(--data-5) ${edge}`}
      />
    );
  const radius = nodeRadius(node, currency);
  return sizeStep(node, currency) === 0 ? (
    <circle
      data-ring
      r={radius - 1}
      strokeWidth="2"
      className="fill-surface-raised stroke-border-control"
    />
  ) : (
    <circle
      r={radius}
      strokeWidth="1.5"
      className={`fill-(--data-1) ${edge}`}
    />
  );
}

/** A small copy of a node's shape for the legend. */
export function ShapeSample({
  shape,
}: {
  shape: 'funder' | 'entity' | 'ring' | 'person';
}) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="-10 -10 20 20"
      className="shrink-0"
    >
      {shape === 'funder' && (
        <rect
          x="-9"
          y="-9"
          width="18"
          height="18"
          rx="4"
          className="fill-text-primary"
        />
      )}
      {shape === 'entity' && <circle r="8" className="fill-(--data-1)" />}
      {shape === 'ring' && (
        <circle
          r="5"
          strokeWidth="2"
          className="fill-surface-raised stroke-border-control"
        />
      )}
      {shape === 'person' && (
        <path d="M0 -9L9 0L0 9L-9 0Z" className="fill-(--data-5)" />
      )}
    </svg>
  );
}
