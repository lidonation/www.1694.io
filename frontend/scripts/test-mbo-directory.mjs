import { createServer } from 'node:http';
import { once } from 'node:events';
import { createMboDirectoryFixture } from './mbo-directory-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

const fixture = createMboDirectoryFixture(true);
const api = createServer(async (request, response) => {
  if (
    await fixture(request, response, new URL(request.url, 'http://127.0.0.1'))
  )
    return;
  response.writeHead(404, { 'Content-Type': 'application/json' }).end('{}');
});
api.listen(19478, '127.0.0.1');
await once(api, 'listening');
try {
  await runProductionCypress({
    port: 19479,
    label: 'MBO directory',
    backendUrl: 'http://127.0.0.1:19478',
    env: { NEXT_PUBLIC_BASE_URL_API: 'http://127.0.0.1:19478' },
    readyPath: '/en/cardano-mbos-groups',
    specs: [
      'cypress/e2e/Groups/directory.cy.ts',
      'cypress/e2e/Groups/detail.cy.ts',
    ],
  });
} finally {
  await new Promise((resolve) => {
    api.close(resolve);
    api.closeAllConnections();
  });
}
