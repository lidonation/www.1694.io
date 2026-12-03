import { startActionStatesFixture } from './action-states-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

const api = await startActionStatesFixture();
try {
  await runProductionCypress({
    port: 19472,
    label: 'On chain list states',
    backendUrl: api.origin,
    env: { NEXT_PUBLIC_BASE_URL_API: api.origin },
    specs: ['cypress/e2e/GovernanceActions/states.cy.ts'],
  });
} finally {
  await api.close();
}
