import { expect, test } from 'vitest';
import { layoutNetwork } from '@/lib/networkLayout';
import {
  networkBoxes,
  nodeRadius,
  type NetworkShape,
} from '@/lib/networkSizes';
import type { NetworkLink, NetworkNode } from '@/lib/entityNetwork';
import { awardSources } from '@/lib/entityBodyOfWork';
import {
  entity,
  funder,
  networkFixture,
  received,
} from './entityNetworkFixture';

// As on the directory: most entities have a small amount or none, and a few a large one.
const amountOf = (i: number) => (i % 3 ? 0 : 10 ** (i % 60 ? 4 + (i % 3) : 8));

/** 375 nodes and about 500 links, the size that the spec sets its limits for. */
function large() {
  const nodes: NetworkNode[] = [...awardSources.map((s) => funder(s))];
  const links: NetworkLink[] = [];
  for (let i = 0; i < 369; i += 1) {
    nodes.push(entity(`e${i}`, { ADA: String(amountOf(i)) }));
    links.push(received(awardSources[i % 6], `e${i}`));
    if (i % 3 === 0) links.push(received(awardSources[(i + 1) % 6], `e${i}`));
  }
  return { nodes, links };
}

const shapes: NetworkShape[] = ['wide', 'tall'];

test.each(shapes)(
  'the same data gives the same %s picture in any order',
  (shape) => {
    const { nodes, links } = networkFixture();
    const first = layoutNetwork({ nodes, links }, shape);
    expect(layoutNetwork({ nodes, links }, shape)).toEqual(first);
    expect(
      layoutNetwork(
        { nodes: nodes.toReversed(), links: links.toReversed() },
        shape,
      ),
    ).toEqual(first);
  },
);

test('amounts in another currency do not move a node', () => {
  const { nodes, links } = networkFixture();
  const swapped = nodes.map((node) =>
    node.kind === 'entity' && node.awardedTotals
      ? {
          ...node,
          awardedTotals: { totals: node.awardedTotals.totals.toReversed() },
        }
      : node,
  );
  expect(layoutNetwork({ nodes: swapped, links }, 'wide')).toEqual(
    layoutNetwork({ nodes, links }, 'wide'),
  );
});

test.each(shapes)('every node stays inside the %s picture', (shape) => {
  const { width, height } = networkBoxes[shape];
  const view = large();
  const places = layoutNetwork(view, shape);
  expect(Object.keys(places)).toHaveLength(view.nodes.length);
  for (const node of view.nodes) {
    const { x, y } = places[node.id];
    const r = nodeRadius(node, 'ADA');
    expect(x).toBeGreaterThanOrEqual(r);
    expect(x).toBeLessThanOrEqual(width - r);
    expect(y).toBeGreaterThanOrEqual(r);
    expect(y).toBeLessThanOrEqual(height - r);
  }
});

test('funding sources have a fixed place, and a new entity moves its neighbours only', () => {
  const view = large();
  const before = layoutNetwork(view, 'wide');
  const after = layoutNetwork(
    {
      nodes: [...view.nodes, entity('newcomer')],
      links: [...view.links, received('amaru', 'newcomer')],
    },
    'wide',
  );
  for (const source of awardSources)
    expect(after[`funder:${source}`]).toEqual(before[`funder:${source}`]);
  const moves = view.nodes
    .map(({ id }) =>
      Math.hypot(before[id].x - after[id].x, before[id].y - after[id].y),
    )
    .sort((a, b) => a - b);
  expect(moves[Math.floor(moves.length / 2)]).toBeLessThan(10);
});
