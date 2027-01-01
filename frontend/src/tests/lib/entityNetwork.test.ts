import { expect, test } from 'vitest';
import { entityNetworkResponse, type NetworkView } from '@/lib/entityNetwork';
import { createEntityNetwork } from '../../../scripts/entity-network-fixture.mjs';
import {
  filterNetwork,
  networkCurrencies,
  networkYears,
  undatedAwards,
} from '@/lib/entityNetworkView';
import { nodeRadius, sizeStep } from '@/lib/networkSizes';
import { entity, networkFixture, received } from './entityNetworkFixture';

const sourceName = (source: string) =>
  source === 'cardano-treasury' ? 'Cardano treasury' : source;
const filter = (
  filters: Partial<Parameters<typeof filterNetwork>[1]>,
  view = networkFixture(),
  narrow = false,
) => filterNetwork(view, { q: '', ...filters }, sourceName, narrow);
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
  expect(all.count).toEqual({
    nodes: 11,
    of: 11,
    entities: 8,
    both: 4,
    funders: 6,
    people: 1,
  });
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

test('a narrowed search shows what it finds with its direct links', () => {
  const search = (q: string) => filter({ q }, networkFixture(), true);
  const found = search('SUNDAE');
  expect(ids(found.nodes)).toEqual([
    'funder:cardano-treasury',
    'funder:intersect-grants',
    'entity:sundae',
  ]);
  expect(found.links).toHaveLength(2);
  expect(found.count.entities).toBe(1);
  expect(ids(search('ada sample').nodes)).toEqual([
    'entity:acme',
    'person:ada-sample',
  ]);
  expect(search('builder dao').count.entities).toBe(1);
  expect(search('nobody').empty).toBe(true);
  expect(ids(search('quiet').unlinked)).toEqual(['entity:quiet']);
});

test("the browser tests' reply keeps the contract, at the size of the speed limits", () => {
  const { nodes, links } = entityNetworkResponse.parse(createEntityNetwork());
  expect([nodes.length, links.length]).toEqual([375, 497]);
});

test('a search leaves the picture whole and names what it finds, the best match first', () => {
  const view = networkFixture();
  view.nodes.push(
    entity('big-acme', {}, { name: 'Big Acme' }),
    entity('acme-two', {}, { name: 'Acme Two' }),
  );
  const found = filter({ q: 'acme' }, view);
  expect(ids(found.matches)).toEqual([
    'entity:acme',
    'entity:acme-two',
    'entity:big-acme',
  ]);
  expect(found.links).toEqual(view.links);
  expect(found.nodes).toEqual(filter({}, view).nodes);
  expect(filter({ q: 'nobody' }, view)).toMatchObject({
    matches: [],
    empty: true,
  });
  expect(filter({}, view).matches).toEqual([]);
});

const links = (filters: Parameters<typeof filter>[0], view?: NetworkView) =>
  filter(filters, view).links.map(({ kind, from, to }) =>
    [kind, from, to].join(' '),
  );

test('a funding source leaves what it funded, and what joins those entities', () => {
  const treasury = filter({ source: 'cardano-treasury' });
  expect(ids(treasury.nodes)).toEqual([
    'funder:cardano-treasury',
    'funder:intersect-grants',
    'entity:acme',
    'entity:sundae',
    'person:ada-sample',
  ]);
  expect(treasury.links.map(({ kind }) => kind)).toEqual([
    'received',
    'received',
    'received',
    'administered',
    'role',
  ]);
  expect(treasury.unlinked).toEqual([]);
  expect(filter({ source: 'alphagrowth' }).empty).toBe(true);
});

test('a kind of link leaves only its lines, with the funding sources', () => {
  const related = filter({ link: 'related' });
  expect(links({ link: 'related' })).toEqual([
    'related entity:acme entity:beacon',
  ]);
  expect(ids(related.nodes).slice(-2)).toEqual([
    'entity:acme',
    'entity:beacon',
  ]);
  expect(related.nodes).toHaveLength(8);
  expect(links({ link: 'role', source: 'intersect-grants' })).toEqual([]);
  expect(links({ link: 'role', source: 'cardano-treasury' })).toEqual([
    'role person:ada-sample entity:acme',
  ]);
});

test('people can be left out, with their roles', () => {
  const without = filter({ people: 'off' });
  expect(without.count.people).toBe(0);
  expect(without.links.map(({ kind }) => kind)).not.toContain('role');
  // The entity is still there, and it was only the person who went.
  expect(without.count.nodes).toBe(10);
  // An entity that is a person is an entity.
  const view = networkFixture();
  view.links = view.links.map((link) =>
    link.kind === 'role' ? { ...link, from: 'entity:quiet' } : link,
  );
  expect(ids(filter({ people: 'off' }, view).nodes)).toContain('entity:quiet');
});

const dated = () => {
  const view = networkFixture();
  const dates = (
    slug: string,
    firstDate: string | null,
    lastDate: string | null,
    undated: number,
  ) => {
    view.nodes.push(entity(slug));
    view.links.push(
      received('alphagrowth', slug, {}, { firstDate, lastDate, undated }),
    );
  };
  view.links = [];
  dates('old', '2024-12-31', '2026-02-02', 0);
  dates('new', '2025-01-01', '2025-01-01', 0);
  dates('mixed', '2026-03-04', '2026-03-04', 1);
  dates('none', null, null, 2);
  return view;
};
const shownTo = (filters: Parameters<typeof filter>[0]) =>
  filter(filters, dated()).links.map(({ to }) => to.replace('entity:', ''));

test('a year shows the links that started by its end, and the undated awards stay until they are left out', () => {
  expect(shownTo({})).toEqual(['old', 'new', 'mixed', 'none']);
  expect(shownTo({ until: '2024' })).toEqual(['old', 'mixed', 'none']);
  expect(shownTo({ until: '2024', undated: 'off' })).toEqual(['old']);
  expect(shownTo({ until: '2025', undated: 'off' })).toEqual(['old', 'new']);
  expect(shownTo({ undated: 'off' })).toEqual(['old', 'new', 'mixed']);
});

test('a relationship or a role without a start date stays, and one that started later does not', () => {
  const view = networkFixture();
  view.links = view.links.map((link) =>
    link.kind === 'role' ? { ...link, startedOn: '2026-02-03' } : link,
  );
  expect(links({ until: '2025', undated: 'off' }, view)).toEqual([
    'administered funder:cardano-treasury funder:intersect-grants',
    'related entity:acme entity:beacon',
  ]);
  expect(links({ until: '2026', link: 'role' }, view)).toHaveLength(1);
});

test('the years are those of the dates, and undated awards add none', () => {
  expect(networkYears(dated())).toEqual(['2026', '2025', '2024']);
  const view = dated();
  view.links = view.links.slice(-1);
  expect(networkYears(view)).toEqual([]);
});

test('undated awards are counted once each, for every source or the chosen one', () => {
  const view = networkFixture();
  expect(undatedAwards(view)).toBe(4);
  expect(undatedAwards(view, 'alphagrowth')).toBe(3);
  expect(undatedAwards(view, 'cardano-treasury')).toBe(0);
});
