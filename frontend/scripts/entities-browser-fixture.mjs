import {
  createEntityNetwork,
  networkEntityAwards,
} from './entity-network-fixture.mjs';
import { entityProfileData } from './entity-profile-data.mjs';

const kinds = [
  'organisation',
  'company',
  'open_source_project',
  'dao',
  'member_based_organisation',
  'community_group',
  'person',
];
const source = { kind: 'on chain', readAt: '2026-12-02' };
const statuses = ['unclaimed', 'claimed', 'claimed_wallet_linked'];
const figures = [
  { kind: 'not published' },
  { kind: 'zero', amount: '0', source },
  { kind: 'amount', amount: '1840000000000', source },
  { kind: 'on group page', groups: ['intersect'] },
  { kind: 'not attributable', reason: 'shared-between-entities' },
];
const awardSources = [
  'cardano-treasury',
  'intersect-grants',
  'alphagrowth',
  'cardano-builder-dao',
  'amaru',
  'project-catalyst',
];
const tableTotals = [
  [],
  [{ ticker: 'ADA', amount: '364535731.25' }],
  [
    { ticker: 'ADA', amount: '70000' },
    { ticker: 'USDM', amount: '791390.75' },
  ],
];
/** The columns only the table shows; a funding group has none but the counts. */
const tableColumns = (i, group) => ({
  actionsReceivedCount: i % 5,
  actionsAdministeredCount: i % 3,
  ...(group
    ? {}
    : {
        awardedTotals: { totals: tableTotals[i % tableTotals.length] },
        paidTotals: { totals: tableTotals[(i + 1) % tableTotals.length] },
        fundingSources: awardSources.slice(0, i % 4),
        lastAwardDate: i % 4 ? `2026-0${1 + (i % 9)}-11` : null,
      }),
});
export function createEntitiesBrowserFixture() {
  const {
    profile: entityProfile,
    managed,
    described,
    work,
    record,
  } = entityProfileData();
  let count = 512;
  let stale = false;
  let failed = false;
  let catalyst = false;
  return async (request, response, url) => {
    if (request.method === 'GET') {
      const json = (status, body) => {
        response.writeHead(status, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(body));
        return true;
      };
      if (url.pathname === `/entities/${entityProfile.slug}/record`)
        return json(200, record);
      if (url.pathname === `/entities/${entityProfile.slug}/body-of-work`)
        return json(200, work);
      if (url.pathname === `/entities/${entityProfile.slug}`)
        return json(200, entityProfile);
      if (url.pathname === `/entities/${managed.slug}`)
        return json(200, managed);
      if (url.pathname === `/entities/${described.slug}`)
        return json(200, described);
      if (url.pathname === '/entities/old-kijani')
        return json(200, { slug: entityProfile.slug, redirected: true });
      if (url.pathname === '/entities/broken')
        return json(503, { error: 'fixture unavailable' });
      if (url.pathname === '/entities/network')
        return failed
          ? json(503, { error: 'fixture unavailable' })
          : json(200, createEntityNetwork());
      if (/^\/entities\/network-\d+\/awards$/.test(url.pathname))
        return json(200, networkEntityAwards());
      if (/^\/entities\/[^/]+$/.test(url.pathname))
        return json(404, { message: 'Not found' });
    }
    if (!['/entities', '/__entities'].includes(url.pathname)) return false;
    response.setHeader('Access-Control-Allow-Origin', '*');
    if (url.pathname === '/__entities') {
      if (request.method !== 'POST') {
        response.writeHead(405).end();
        return true;
      }
      let body = '';
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 4096) {
          response.writeHead(413).end();
          return true;
        }
      }
      try {
        const input = JSON.parse(body);
        if (
          ![0, 5, 512].includes(input.count) ||
          typeof input.stale !== 'boolean' ||
          typeof input.failed !== 'boolean' ||
          !['undefined', 'boolean'].includes(typeof input.catalyst)
        )
          throw new Error('Invalid fixture');
        ({ count, stale, failed, catalyst = false } = input);
        response.writeHead(204).end();
      } catch {
        response.writeHead(400).end();
      }
      return true;
    }
    if (failed) {
      response.writeHead(503).end();
      return true;
    }
    const rows = Array.from({ length: count }, (_, i) => ({
      slug: `sample-entity-${String(i + 1).padStart(3, '0')}`,
      name: `Sample entity ${String(i + 1).padStart(3, '0')}`,
      kind: kinds[i % kinds.length],
      status: statuses[i % statuses.length],
      logoAllowed: false,
      logo: null,
      governanceActionsCount: i % 13,
      offChainProposalsCount: i % 7,
      awarded: figures[i % figures.length],
      ...(catalyst ? { catalystGroup: 'sample' } : {}),
    }));
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const kind = url.searchParams.get('kind');
    const profile = url.searchParams.get('profile');
    const page = Number(url.searchParams.get('page') || 1);
    const limit = Number(url.searchParams.get('limit') || 24);
    const filtered = rows.filter(
      (row) =>
        row.name.toLowerCase().includes(q) &&
        (!kind || row.kind === kind) &&
        (!profile ||
          (profile === 'unclaimed'
            ? row.status === 'unclaimed'
            : row.status !== 'unclaimed')),
    );
    if (url.searchParams.get('sort') === 'name')
      filtered.sort((a, b) => a.name.localeCompare(b.name));
    if (url.searchParams.get('dir') === 'desc') filtered.reverse();
    // The cards are read as before; only the table asks for a longer page.
    const data = filtered.slice((page - 1) * limit, page * limit);
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(
      JSON.stringify({
        data:
          limit === 24
            ? data
            : data.map((row, i) => ({
                ...row,
                ...tableColumns(i, row.awarded.kind === 'on group page'),
              })),
        totalEntities: count,
        totalItems: filtered.length,
        totalPages: Math.ceil(filtered.length / limit),
        currentPage: page,
        itemsPerPage: limit,
        readAt: '2026-12-02',
        updatedAt: '2026-12-02T00:00:00Z',
        epoch: null,
        chainEpoch: 500,
        stale,
      }),
    );
    return true;
  };
}
