import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { runProductionCypress } from './run-production-cypress.mjs';
import { serveMboDetail } from './mbo-detail-fixture.mjs';

const groups = readFileSync(
  new URL('../cypress/fixtures/mbo-groups.json', import.meta.url),
);
const api = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (serveMboDetail(request, response, url)) return;
  const path = url.pathname;
  response.writeHead(path === '/funding-groups' ? 200 : 404, {
    'Content-Type': 'application/json',
  });
  response.end(path === '/funding-groups' ? groups : '{}');
});
api.listen(19468, '127.0.0.1');
await once(api, 'listening');
try {
  await runProductionCypress({
    port: 19469,
    label: 'MBO routes',
    backendUrl: 'http://127.0.0.1:19468',
    env: { NEXT_PUBLIC_BASE_URL_API: 'http://127.0.0.1:19468' },
    readyPath: '/en/cardano-mbos-groups',
    specs: ['cypress/dev/mboRoutes.cy.ts'],
  });
} finally {
  await new Promise((resolve) => {
    api.close(resolve);
    api.closeAllConnections();
  });
}
