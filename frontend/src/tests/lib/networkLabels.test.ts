import { expect, test } from 'vitest';
import { networkLabels } from '@/lib/networkLabels';
import type { NetworkPlaces } from '@/lib/networkSizes';
import { entity, funder } from './entityNetworkFixture';

const places: NetworkPlaces = {
  'funder:amaru': { x: 100, y: 100 },
  'entity:large': { x: 300, y: 100 },
  'entity:small': { x: 310, y: 120 },
  'entity:edge': { x: 4, y: 300 },
};
const shown = (pixel: number, currency = 'ADA') =>
  networkLabels({
    nodes: [
      entity('edge'),
      entity('small', { ADA: '5', USDM: '200000000' }),
      entity('large', { ADA: '200000000' }),
      funder('amaru'),
    ],
    at: (id) => places[id],
    name: ({ id }) => id,
    currency,
    pixel,
    width: 400,
  });

test('of two names that overlap the larger entity keeps its own, and zooming in shows both', () => {
  expect([...shown(1).keys()]).toEqual([
    'funder:amaru',
    'entity:large',
    'entity:edge',
  ]);
  expect([...shown(1, 'USDM').keys()]).toContain('entity:small');
  expect(shown(0.1).size).toBe(4);
});

test('a name at the edge moves inside the picture', () => {
  const half = shown(1).get('entity:edge')!.shift + 4;
  expect(half).toBeGreaterThan(20);
  expect(shown(1).get('funder:amaru')!.shift).toBe(0);
});
