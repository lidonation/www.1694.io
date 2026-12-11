import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { runProductionCypress } from './run-production-cypress.mjs';
const fixture = JSON.parse(
  readFileSync('cypress/fixtures/proposal-detail.json', 'utf8'),
);
const api = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  let status = 200,
    body = {};
  if (path === '/actions-proposals/20') body = fixture;
  else if (path === '/actions-proposals/records/20')
    body = { record: fixture.record };
  else if (path === '/actions-proposals/freshness') body = { stale: false };
  else if (path.startsWith('/metrics/'))
    body = { proposals: 4, funded_proposals: 2, completed_proposals: 1 };
  else status = 404;
  res.writeHead(status).end(JSON.stringify(body));
});
api.listen(19683, '127.0.0.1');
await once(api, 'listening');
try {
  await runProductionCypress({
    port: 19684,
    label: 'Poll response',
    backendUrl: 'http://127.0.0.1:19683',
    readyPath: '/en/cardano-governance-proposals/20',
    specs: ['cypress/e2e/Proposals/pollResponse.cy.ts'],
  });
} finally {
  await new Promise((resolve) => {
    api.close(resolve);
    api.closeAllConnections();
  });
}
