import { expect, test } from 'vitest';
import { entityNetworkResponse } from '@/lib/entityNetwork';
import { createEntityNetwork } from '../../../scripts/entity-network-fixture.mjs';
import { filterNetwork, networkCurrencies } from '@/lib/entityNetworkView';
import { nodeRadius, sizeStep } from '@/lib/networkSizes';
import { entity, networkFixture } from './entityNetworkFixture';

const sourceName = (source: string) =>
  source === 'cardano-treasury' ? 'Cardano treasury' : source;
const filter = (
  filters: Partial<Parameters<typeof filterNetwork>[1]>,
  view = networkFixture(),
) => filterNetwork(view, { q: '', ...filters }, sourceName);
const ids = (nodes: Array<{ id: string }>) => nodes.map(({ id }) => id);

test('the reply is read as it is, and refused when a link joins no node', () => {
  const view = networkFixture();
  expect(entityNetworkResponse.parse(view)).toEqual(view);
  view.nodes = view.nodes.filter(({ id }) => id !== 'entity:acme');
  expect(() => entityNetworkResponse.parse(view)).toThrow('entity:acme');
});

test('a link to a source that is not a web address is refused', () => {
  const view = networkFixture();
  for (const link of view.links)
    if (link.kind === 'role') link.source.urls = ['javascript:alert(1)'];
  expect(() => entityNetworkResponse.parse(view)).toThrow();
});

test.each([
  ['21100', 1],
  ['99999.999999', 1],
  ['100000', 2],
  ['999999.999999', 2],
  ['1000000', 3],
  ['9999999.99', 3],
  ['10000000', 4],
  ['99999999.99', 4],
  ['100000000', 5],
  ['364535731.25', 5],
])('%s is size step %i in every currency', (amount, step) => {
  for (const currency of ['ADA', 'USDM'])
    expect(sizeStep(entity('a', { [currency]: amount }), currency)).toBe(step);
});

test('an entity with nothing in the currency is a ring, and other nodes have one size', () => {
  const [treasury, , , , , , acme, sundae, beacon] = networkFixture().nodes;
  const person = networkFixture().nodes.at(-1)!;
  expect(sizeStep(acme, 'USDM')).toBe(0);
  expect(sizeStep(beacon, 'ADA')).toBe(0);
  expect(sizeStep(entity('a', { ADA: '0' }), 'ADA')).toBe(0);
  expect(sizeStep(entity('a', {}, { awardedTotals: null }), 'ADA')).toBe(0);
  expect([sizeStep(sundae, 'ADA'), sizeStep(sundae, 'USDM')]).toEqual([1, 2]);
  for (const node of [treasury, person])
    expect(nodeRadius(node, 'ADA')).toBe(nodeRadius(node, 'USDM'));
});

test('the currencies are those in the data, ada first', () => {
  expect(networkCurrencies(networkFixture())).toEqual(['ADA', 'USDM']);
  expect(networkCurrencies({ ...networkFixture(), nodes: [] })).toEqual([
    'ADA',
  ]);
});

test('without a filter everything shows, and an entity without a link stands apart', () => {
  const view = networkFixture();
  const all = filter({}, view);
  expect(all.links).toEqual(view.links);
  expect(ids(all.nodes)).toEqual(
    ids(view.nodes).filter((id) => id !== 'entity:quiet'),
  );
  expect(ids(all.unlinked)).toEqual(['entity:quiet']);
  expect(all.unread).toEqual([]);
  // Three funding sources are entities of the directory too, and Amaru is the fourth.
  expect(all.count).toEqual({ entities: 8, of: 8, funders: 6, people: 1 });
  expect(all.empty).toBe(false);
});

test('an entity whose source could not be read is not said to have no award', () => {
  const view = networkFixture();
  view.nodes = view.nodes.map((node) =>
    node.id === 'entity:quiet'
      ? { ...node, unavailable: ['project-catalyst'] }
      : node,
  );
  const all = filter({}, view);
  expect(ids(all.unread)).toEqual(['entity:quiet']);
  expect(all.unlinked).toEqual([]);
});

test('kind and profile remove entities, and funding sources stay', () => {
  const daos = filter({ kind: 'dao' });
  expect(ids(daos.nodes).filter((id) => !id.startsWith('funder:'))).toEqual([
    'entity:beacon',
  ]);
  expect(daos.nodes).toHaveLength(7);
  expect(daos.links.map(({ kind, to }) => [kind, to])).toEqual([
    ['received', 'entity:beacon'],
    ['received', 'funder:intersect-grants'],
    ['administered', 'funder:intersect-grants'],
  ]);
  expect(daos.count.entities).toBe(1);
  expect(filter({ profile: 'claimed' }).count.entities).toBe(1);
  expect(filter({ kind: 'person' }).empty).toBe(true);
});

test('a claimed profile with a wallet is a claimed profile', () => {
  const view = networkFixture();
  view.nodes = [
    ...view.nodes,
    entity('w', {}, { status: 'claimed_wallet_linked' }),
  ];
  expect(filter({ profile: 'claimed' }, view).count.entities).toBe(2);
});

test('a search shows what it finds with its direct links', () => {
  const found = filter({ q: 'SUNDAE' });
  expect(ids(found.nodes)).toEqual([
    'funder:cardano-treasury',
    'funder:intersect-grants',
    'entity:sundae',
  ]);
  expect(found.links).toHaveLength(2);
  expect(found.count.entities).toBe(1);
  expect(ids(filter({ q: 'ada sample' }).nodes)).toEqual([
    'entity:acme',
    'person:ada-sample',
  ]);
  expect(filter({ q: 'builder dao' }).count.entities).toBe(1);
  expect(filter({ q: 'nobody' }).empty).toBe(true);
  expect(ids(filter({ q: 'quiet' }).unlinked)).toEqual(['entity:quiet']);
});

test("the browser tests' reply keeps the contract, at the size of the speed limits", () => {
  const { nodes, links } = entityNetworkResponse.parse(createEntityNetwork());
  expect([nodes.length, links.length]).toEqual([375, 497]);
});
