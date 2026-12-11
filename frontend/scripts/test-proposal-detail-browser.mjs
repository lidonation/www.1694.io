import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { runProductionCypress } from './run-production-cypress.mjs';

const fixture = JSON.parse(
  readFileSync('cypress/fixtures/proposal-detail.json', 'utf8'),
);
const api = createServer((request, response) => {
  const path = new URL(request.url, 'http://127.0.0.1').pathname;
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Content-Type', 'application/json');
  let status = 200,
    body = {};
  if (path === '/actions-proposals/20') body = fixture;
  else if (path === '/actions-proposals/records/21')
    body = { record: fixture.record };
  else if (
    path === '/actions-proposals/21' ||
    path === '/actions-proposals/503' ||
    path === '/actions-proposals/records/503'
  )
    status = 503;
  else if (path === '/actions-proposals/freshness')
    body = { final: false, stale: true, readAt: '2026-12-01' };
  else if (path.startsWith('/metrics/'))
    body = { proposals: 4, funded_proposals: 2, completed_proposals: 1 };
  else status = 404;
  response.writeHead(status).end(JSON.stringify(body));
});
api.listen(19583, '127.0.0.1');
await once(api, 'listening');
try {
  await runProductionCypress({
    port: 19584,
    label: 'Off-chain proposal detail',
    backendUrl: 'http://127.0.0.1:19583',
    readyPath: '/en/cardano-governance-proposals/20',
    specs: ['cypress/e2e/ProposalDetail/proposalDetailHonestError.cy.ts'],
    async verify(base) {
      const known = await fetch(`${base}/en/cardano-governance-proposals/20`);
      const html = await known.text();
      const withoutScripts = html.replace(
        /<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi,
        '',
      );
      for (const text of [
        'Libraries for all',
        'Readable benefits',
        'Source record',
        'Mandate action',
        'The on-chain mandate title',
      ])
        if (!withoutScripts.includes(text))
          throw new Error(`Missing server-rendered ${text}`);
      if (!html.includes('<title>Libraries for all'))
        throw new Error('Missing record-specific title');
      const absent = await fetch(`${base}/en/cardano-governance-proposals/404`);
      if (absent.status !== 404)
        throw new Error(`Unknown record returned ${absent.status}`);
      const failed = await fetch(`${base}/en/cardano-governance-proposals/503`);
      if (
        failed.status !== 503 ||
        !failed.headers.get('retry-after') ||
        !(await failed.text()).includes('This proposal could not be loaded')
      )
        throw new Error(
          `Failure returned ${failed.status} instead of a retryable 503`,
        );
      const partial = await fetch(`${base}/en/cardano-governance-proposals/21`);
      if (!(await partial.text()).includes('Libraries for all'))
        throw new Error('Failed external text erased known identity');
      console.log(
        'Anonymous raw HTML: identity, proposer text, provenance, metadata, 404/failure and partial identity passed.',
      );
    },
  });
} finally {
  await new Promise((resolve) => {
    api.close(resolve);
    api.closeAllConnections();
  });
}
