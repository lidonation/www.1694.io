import { startEntityProfileFixture } from './entity-profile-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

const api = await startEntityProfileFixture();
try {
  await runProductionCypress({
    port: 19461,
    label: 'Entity route',
    backendUrl: api.origin,
    env: { NEXT_PUBLIC_BASE_URL_API: api.origin },
    specs: [
      'cypress/e2e/Entities/routes.cy.ts',
      'cypress/e2e/Entities/profile.cy.ts',
      'cypress/e2e/Entities/record.cy.ts',
    ],
  });
} finally {
  await api.close();
}
