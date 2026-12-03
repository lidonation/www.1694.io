import { startArchiveFixture } from '../../ci/browser-archive.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

const api = await startArchiveFixture('http://127.0.0.1:19460');
try {
  await runProductionCypress({
    port: 19461,
    label: 'On chain list',
    backendUrl: api.origin,
    env: { NEXT_PUBLIC_BASE_URL_API: api.origin },
    specs: ['cypress/e2e/GovernanceActions/list.cy.ts'],
  });
} finally {
  await api.close();
}
