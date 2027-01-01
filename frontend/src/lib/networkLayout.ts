import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from 'd3-force';
import type { AwardSource } from './entityBodyOfWork';
import type { NetworkView } from './entityNetwork';
import {
  largestRadius,
  networkBoxes,
  type NetworkPlaces,
  type NetworkShape,
} from './networkSizes';

type Placed = SimulationNodeDatum & {
  id: string;
  radius: number;
  x: number;
  y: number;
};

const steps = 120;
const edge = 6;
/** Room for the name under a node. */
const label = 18;

const funderPlaces: Record<
  NetworkShape,
  Record<AwardSource, [number, number]>
> = {
  wide: {
    'cardano-treasury': [324, 374],
    'intersect-grants': [540, 640],
    alphagrowth: [84, 94],
    'cardano-builder-dao': [624, 65],
    amaru: [84, 626],
    'project-catalyst': [972, 338],
  },
  tall: {
    'cardano-treasury': [170, 250],
    'intersect-grants': [330, 650],
    alphagrowth: [70, 70],
    'cardano-builder-dao': [420, 80],
    amaru: [70, 640],
    'project-catalyst': [410, 370],
  },
};

/** FNV-1a: a number from 0 to 1 that only depends on the text. */
function share(text: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1)
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32;
}

/**
 * Where every node goes. It depends on the nodes and links alone: not on their order,
 * the currency or the time.
 */
export function layoutNetwork(
  { nodes, links }: Pick<NetworkView, 'nodes' | 'links'>,
  shape: NetworkShape,
): NetworkPlaces {
  const { width, height } = networkBoxes[shape];
  const placed = nodes
    .map((node): Placed => {
      const { id } = node;
      const radius = largestRadius(node);
      if (node.kind === 'funder') {
        const [x, y] = funderPlaces[shape][node.source];
        return { id, radius, x, y, fx: x, fy: y };
      }
      return {
        id,
        radius,
        x: width * (0.1 + 0.8 * share(`${id} x`)),
        y: height * (0.1 + 0.8 * share(`${id} y`)),
      };
    })
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const pairs = [
    ...new Map(
      links.map(({ from, to }) => {
        const [source, target] = [from, to].sort();
        return [`${source} ${target}`, { source, target }];
      }),
    ),
  ]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, pair]) => pair);

  const keepInside = () => {
    for (const node of placed) {
      const near = node.radius + edge;
      node.x = Math.min(width - near, Math.max(near, node.x));
      node.y = Math.min(height - near - label, Math.max(near, node.y));
    }
  };
  const simulation = forceSimulation(placed)
    .force(
      'link',
      forceLink<Placed, { source: string | Placed; target: string | Placed }>(
        pairs,
      )
        .id(({ id }) => id)
        .distance(shape === 'wide' ? 110 : 80)
        .strength(0.12),
    )
    .force('charge', forceManyBody().strength(-45).distanceMax(220))
    .force('x', forceX(width / 2).strength(0.02))
    .force('y', forceY(height / 2).strength(0.03))
    .force(
      'collide',
      forceCollide<Placed>(({ radius }) => radius + 3).iterations(2),
    )
    .alphaDecay(1 - 0.001 ** (1 / steps))
    .stop();
  for (let i = 0; i < steps; i += 1) {
    simulation.tick();
    keepInside();
  }
  return Object.fromEntries(placed.map(({ id, x, y }) => [id, { x, y }]));
}
