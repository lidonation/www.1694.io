const sources = [
  'cardano-treasury',
  'intersect-grants',
  'alphagrowth',
  'cardano-builder-dao',
  'amaru',
  'project-catalyst',
];
const groups = {
  'intersect-grants': 'Intersect',
  alphagrowth: 'AlphaGrowth',
  'cardano-builder-dao': 'Cardano Builder DAO',
  amaru: 'Amaru',
};
const kinds = ['company', 'organisation', 'dao', 'community_group'];
const roles = ['founder', 'executive_lead', 'board_member', 'proposal_lead'];
const relations = ['investor', 'subcontractor', 'parent', 'member'];
const evidence = {
  basis: 'published',
  recordedOn: '2026-12-31',
  urls: ['https://example.org/source'],
};
const entities = 169;
const unlinked = 28;
const people = 200;

/** A reply of `GET /entities/:slug/awards`. */
export const networkEntityAwards = () => ({
  kind: 'awards',
  awards: ['2026-11-01', '2025-08-01', null].map((date, i) => ({
    source: sources[i],
    id: `sample-award-${i}`,
    round: null,
    title: `Sample award ${i}`,
    record: { kind: 'proposal', id: `sample-award-${i}` },
    status: 'awarded',
    date,
    amount: {
      availability: 'published',
      meaning: 'awarded',
      currency: 'ADA',
      value: '250000',
    },
    shared: false,
  })),
  sources: [],
});

/**
 * A reply of `GET /entities/network` of the size the spec sets its limits for:
 * 375 nodes and 497 links. The names are invented.
 */
export function createEntityNetwork() {
  const linked = entities - unlinked;
  const amount = (i) =>
    String((1 + (i % 9)) * 10 ** (i % 20 ? 4 + (i % 4) : 8));
  const ticker = (i) => (i % 5 ? 'ADA' : 'USDM');
  const award = (source, to, i) => ({
    kind: 'received',
    source,
    from: `funder:${source}`,
    to,
    awards: 1 + (i % 4),
    ...(source === 'alphagrowth' && i % 9 === 0
      ? { firstDate: null, lastDate: null, undated: 1 + (i % 4) }
      : {
          firstDate: i % 3 ? '2025-08-01' : '2026-02-03',
          lastDate: '2026-11-01',
          undated: 0,
        }),
    totals:
      i % 7
        ? [{ meaning: 'withdrawn', currency: ticker(i), value: amount(i) }]
        : [],
    notPublished: i % 7 ? 0 : 1 + (i % 4),
  });
  const nodes = [
    ...sources.map((source) => ({
      id: `funder:${source}`,
      kind: 'funder',
      source,
      entity: groups[source]
        ? { slug: `sample-${source}`, name: groups[source] }
        : null,
      awards: 40,
      totals: [
        { meaning: 'withdrawn', currency: 'ADA', value: '120700000' },
        { meaning: 'withdrawn', currency: 'USDM', value: '791390.75' },
      ],
      notPublished: 2,
      undated: source === 'alphagrowth' ? 4 : 0,
    })),
    ...Array.from({ length: entities }, (_, i) => ({
      id: `entity:network-${i}`,
      kind: 'entity',
      slug: `network-${i}`,
      name: `Network sample ${i}`,
      entityKind: kinds[i % kinds.length],
      status: i % 3 ? 'unclaimed' : 'claimed',
      awardedTotals: {
        totals:
          i < linked && i % 7 ? [{ ticker: ticker(i), amount: amount(i) }] : [],
      },
    })),
    ...Array.from({ length: people }, (_, i) => ({
      id: `person:invented-${i}`,
      kind: 'person',
      slug: `invented-${i}`,
      name: `Invented Person ${i}`,
      links: [],
    })),
  ];
  const links = [
    ...Array.from({ length: linked }, (_, i) =>
      award(sources[i % 6], `entity:network-${i}`, i),
    ),
    ...Array.from({ length: linked }, (_, i) =>
      award(sources[(i + 1) % 6], `entity:network-${i}`, i + 3),
    ),
    ...['intersect-grants', 'alphagrowth', 'amaru'].map((source) => ({
      kind: 'administered',
      source: 'cardano-treasury',
      from: 'funder:cardano-treasury',
      to: `funder:${source}`,
      awards: 73,
      firstDate: '2025-08-01',
      lastDate: '2026-11-01',
      undated: 0,
    })),
    ...Array.from({ length: 12 }, (_, i) => ({
      kind: 'related',
      from: `entity:network-${i}`,
      to: `entity:network-${i + 20}`,
      relation: relations[i % 4],
      startedOn: null,
      endedOn: null,
      source: evidence,
    })),
    ...Array.from({ length: people }, (_, i) => ({
      kind: 'role',
      from: `person:invented-${i}`,
      to: `entity:network-${(i * 7) % linked}`,
      role: roles[i % 4],
      startedOn: null,
      endedOn: null,
      source: evidence,
    })),
  ];
  return {
    nodes,
    links,
    sources: sources.map((source) => ({
      source,
      availability: 'read',
      readAt: '2026-12-31T08:00:00.000Z',
    })),
  };
}
