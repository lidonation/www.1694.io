import { startActionPageStatesFixture } from './action-page-states-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

const api = await startActionPageStatesFixture();
try {
  await runProductionCypress({
    port: Number(process.env.GOVERNANCE_ACTION_BROWSER_PORT ?? 19461),
    label: 'Governance action',
    backendUrl: api.origin,
    env: { NEXT_PUBLIC_BASE_URL_API: api.origin },
    specs: process.env.GOVERNANCE_ACTION_BROWSER_SPECS?.split(',') ?? [
      'cypress/e2e/GovernanceActions/routes.cy.ts',
      'cypress/e2e/GovernanceActions/action.cy.ts',
      'cypress/e2e/GovernanceActions/whoVoted.cy.ts',
      'cypress/e2e/Proposals/routes.cy.ts',
    ],
  });
} finally {
  await api.close();
}
