import { createServer } from 'node:http';
import { once } from 'node:events';
import { decisionFixtureResponse } from './decision-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';
const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  const decision = decisionFixtureResponse(path);
  const fallback =
    path === '/actions-proposals/freshness'
      ? { stale: false }
      : path.startsWith('/metrics/')
        ? { proposals: 0, funded_proposals: 0, completed_proposals: 0 }
        : undefined;
  const code = decision?.status ?? (fallback ? 200 : 404);
  const body = decision?.body ?? fallback ?? {};
  res.writeHead(code).end(JSON.stringify(body));
});
api.listen(19583, '127.0.0.1');
await once(api, 'listening');
try {
  await runProductionCypress({
    port: 19584,
    label: 'Group decision widgets',
    backendUrl: 'http://127.0.0.1:19583',
    env: { NEXT_PUBLIC_BASE_URL_API: 'http://127.0.0.1:19583' },
    readyPath: '/en/cardano-governance-proposals/201',
    specs: ['cypress/e2e/ProposalDetail/decisionWidget.cy.ts'],
  });
} finally {
  await new Promise((resolve) => {
    api.close(resolve);
    api.closeAllConnections();
  });
}
