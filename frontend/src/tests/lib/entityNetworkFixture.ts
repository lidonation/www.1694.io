import type {
  NetworkLink,
  NetworkNode,
  NetworkView,
} from '@/lib/entityNetwork';

export const evidence = (url = 'https://example.org/source') => ({
  basis: 'published',
  recordedOn: '2026-12-31',
  urls: [url],
});

export const funder = (
  source: Extract<NetworkNode, { kind: 'funder' }>['source'],
  entity: { slug: string; name: string } | null = null,
): NetworkNode => ({
  id: `funder:${source}`,
  kind: 'funder',
  source,
  entity,
  awards: 3,
  totals: [{ meaning: 'withdrawn', currency: 'ADA', value: '12070000' }],
  notPublished: 0,
  undated: source === 'alphagrowth' ? 3 : source === 'amaru' ? 1 : 0,
});

export const entity = (
  slug: string,
  totals: Record<string, string> = {},
  more: Partial<Extract<NetworkNode, { kind: 'entity' }>> = {},
): NetworkNode => ({
  id: `entity:${slug}`,
  kind: 'entity',
  slug,
  name: slug.replace(/^./, (letter) => letter.toUpperCase()),
  entityKind: 'company',
  status: 'unclaimed',
  awardedTotals: {
    totals: Object.entries(totals).map(([ticker, amount]) => ({
      ticker,
      amount,
    })),
  },
  ...more,
});

export const received = (
  source: Extract<NetworkNode, { kind: 'funder' }>['source'],
  slug: string,
  totals: Record<string, string> = {},
  more: Partial<Extract<NetworkLink, { kind: 'received' }>> = {},
): NetworkLink => ({
  kind: 'received',
  source,
  from: `funder:${source}`,
  to: `entity:${slug}`,
  awards: 2,
  firstDate: '2026-01-02',
  lastDate: '2026-03-04',
  undated: 0,
  notPublished: 0,
  totals: Object.entries(totals).map(([currency, value]) => ({
    meaning: 'withdrawn',
    currency,
    value,
  })),
  ...more,
});

/** Every kind of node and link once, with an entity that has no link. */
export const networkFixture = (): NetworkView => ({
  nodes: [
    funder('cardano-treasury'),
    funder('intersect-grants', { slug: 'intersect', name: 'Intersect' }),
    funder('alphagrowth', { slug: 'alphagrowth', name: 'AlphaGrowth' }),
    funder('cardano-builder-dao', { slug: 'builder', name: 'Builder DAO' }),
    funder('amaru', { slug: 'amaru', name: 'Amaru' }),
    funder('project-catalyst'),
    entity('acme', { ADA: '12000000' }),
    entity(
      'sundae',
      { ADA: '70000', USDM: '791390.75' },
      { status: 'claimed' },
    ),
    entity('beacon', {}, { entityKind: 'dao' }),
    entity('quiet'),
    {
      id: 'person:ada-sample',
      kind: 'person',
      slug: 'ada-sample',
      name: 'Ada Sample',
      links: [],
    },
  ],
  links: [
    received('cardano-treasury', 'acme', { ADA: '12000000' }),
    received('cardano-treasury', 'sundae', { ADA: '70000' }),
    received('intersect-grants', 'sundae', { USDM: '791390.75' }),
    received(
      'project-catalyst',
      'beacon',
      {},
      { awards: 1, notPublished: 1, shared: { awards: 1, inTotals: true } },
    ),
    {
      ...received('cardano-treasury', 'acme'),
      to: 'funder:intersect-grants',
      awards: 1,
      totals: [{ meaning: 'withdrawn', currency: 'ADA', value: '5' }],
    } as NetworkLink,
    {
      kind: 'administered',
      source: 'cardano-treasury',
      from: 'funder:cardano-treasury',
      to: 'funder:intersect-grants',
      awards: 73,
      firstDate: '2025-08-01',
      lastDate: '2026-11-01',
      undated: 0,
    },
    {
      kind: 'related',
      from: 'entity:acme',
      to: 'entity:beacon',
      relation: 'investor',
      startedOn: null,
      endedOn: null,
      source: evidence('https://example.org/investor'),
    },
    {
      kind: 'role',
      from: 'person:ada-sample',
      to: 'entity:acme',
      role: 'founder',
      startedOn: null,
      endedOn: null,
      source: evidence('https://example.org/founder'),
    },
  ],
  sources: [
    'cardano-treasury',
    'intersect-grants',
    'alphagrowth',
    'cardano-builder-dao',
    'amaru',
    'project-catalyst',
  ].map((source) => ({
    source: source as NetworkView['sources'][number]['source'],
    availability: 'read' as const,
    readAt: '2026-12-31T08:00:00.000Z',
  })),
});
