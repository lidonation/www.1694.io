// Isolated production verification. Build with NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:23770.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { runProductionCypress } from './run-production-cypress.mjs';
const fixture = JSON.parse(
  readFileSync('cypress/fixtures/cycle-proposal-list.json', 'utf8'),
);
const catalogue = JSON.parse(
  readFileSync('../backend/src/funding-groups/data/catalogue.json', 'utf8'),
);
const groups = catalogue.groups.map((g) => ({
  ...g,
  cycles: catalogue.cycles
    .filter((c) => c.groupSlug === g.slug)
    .map((c) => ({ ...c, hasRecords: true })),
  defaultCycle:
    catalogue.cycles.filter((c) => c.groupSlug === g.slug).at(-1)?.slug ?? null,
}));
groups[0].filters = [
  {
    key: 'track',
    label: 'Track',
    values: [
      { value: 'Core', label: 'Core' },
      { value: 'Tools', label: 'Tools' },
    ],
  },
];
const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:23771');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Accept');
  const url = new URL(req.url, 'http://127.0.0.1:23770');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') {
    res.end();
    return;
  }
  if (url.pathname === '/funding-groups') {
    res.end(JSON.stringify(groups));
    return;
  }
  if (url.pathname.endsWith('/summary')) {
    res.end(
      readFileSync(
        'src/tests/fixtures/cycleSummary.preview-intersect.json',
        'utf8',
      ),
    );
    return;
  }
  if (url.pathname.includes('/cycles/')) {
    res.end(JSON.stringify({ group: groups[0], cycle: catalogue.cycles[0] }));
    return;
  }
  if (url.pathname === '/actions-proposals/freshness') {
    res.end(
      JSON.stringify({ final: true, stale: false, readAt: '2026-11-19' }),
    );
    return;
  }
  if (url.pathname === '/actions-proposals') {
    const search = url.searchParams.get('search');
    let total = 39;
    if (search) total = 30;
    if (search === 'unmatched') total = 0;
    const last = Math.max(1, Math.ceil(total / 12));
    const page = Math.min(
      last,
      Math.max(1, Number(url.searchParams.get('page')) || 1),
    );
    const data = Array.from(
      { length: Math.min(12, Math.max(0, total - (page - 1) * 12)) },
      (_, i) => ({
        ...fixture.data[i % 2],
        id: `fixture-${(page - 1) * 12 + i + 1}`,
        title: `Core proposal ${(page - 1) * 12 + i + 1}`,
      }),
    );
    res.end(
      JSON.stringify({
        ...fixture,
        data,
        total,
        last_page: last,
        current_page: page,
      }),
    );
    return;
  }
  res.statusCode = url.pathname === '/auth/session' ? 401 : 503;
  res.end('{}');
});
api.listen(23770, '127.0.0.1');
await once(api, 'listening');
try {
  await runProductionCypress({
    port: 23771,
    specs: [
      'cypress/e2e/Proposals/toolbar.cy.ts',
      'cypress/e2e/Proposals/states.cy.ts',
      'cypress/fixturesBrowser/proposalToolbar.cy.ts',
    ],
    label: 'Proposal toolbar',
    backendUrl: 'http://127.0.0.1:23770',
    readyPath: '/api/healthz',
    verify: async (base) => {
      for (const page of [1, 2, 4]) {
        const html = await (
          await fetch(`${base}/en/cardano-governance-proposals?page=${page}`)
        ).text();
        assert.equal(
          (html.match(/data-proposal-card=/g) || []).length,
          page === 4 ? 3 : 12,
        );
        assert(html.includes('Proposal pages'));
        assert(html.includes('Core proposal'));
        assert(html.includes('href="?page='));
      }
      const empty = await (
        await fetch(`${base}/en/cardano-governance-proposals?search=unmatched`)
      ).text();
      assert(empty.includes('No proposals match'));
      assert(empty.includes('Clear filters'));
      assert(!empty.includes('aria-label="Proposal pages"'));
      console.log('4 raw HTTP list pages verified.');
    },
  });
} finally {
  api.closeAllConnections();
  api.close();
}
