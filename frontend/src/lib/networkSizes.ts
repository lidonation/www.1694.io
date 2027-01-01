import type { NetworkNode } from './entityNetwork';

/** The picture's own units: a wide one from 768 px, a tall one for a phone. */
export const networkBoxes = {
  wide: { width: 1200, height: 720 },
  tall: { width: 520, height: 728 },
} as const;
export type NetworkShape = keyof typeof networkBoxes;
export type Point = { x: number; y: number };
/** By node ID. */
export type NetworkPlaces = Record<string, Point>;

const steps = [100_000, 1_000_000, 10_000_000, 100_000_000];
const entityRadii = [5, 7, 10, 14, 20, 26] as const;
export const funderRadius = 26;
export const personRadius = 9;

/** 0 is the ring of an entity with nothing in this currency, then five steps. */
export function sizeStep(node: NetworkNode, currency: string) {
  if (node.kind !== 'entity') return 0;
  const total = Number(
    node.awardedTotals?.totals.find(({ ticker }) => ticker === currency)
      ?.amount ?? 0,
  );
  return total > 0 ? 1 + steps.filter((step) => total >= step).length : 0;
}

export function nodeRadius(node: NetworkNode, currency: string) {
  if (node.kind === 'funder') return funderRadius;
  if (node.kind === 'person') return personRadius;
  return entityRadii[sizeStep(node, currency)];
}

/** The room a node needs, whichever currency sets its size. */
export const largestRadius = (node: NetworkNode) =>
  Math.max(
    nodeRadius(node, ''),
    ...(node.kind === 'entity'
      ? (node.awardedTotals?.totals ?? []).map(({ ticker }) =>
          nodeRadius(node, ticker),
        )
      : []),
  );
