import { startEntityProfileFixture } from './entity-profile-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

const api = await startEntityProfileFixture({
  port: 19650,
  archivePort: 19653,
});
try {
  await runProductionCypress({
    port: 19651,
    label: 'Entity dispute',
    backendUrl: api.origin,
    env: { NEXT_PUBLIC_BASE_URL_API: api.origin },
    readyPath: '/en/cardano-treasury-funded-entities/kijani-labs/dispute',
    specs: [
      'cypress/e2e/Entities/dispute.cy.ts',
      'cypress/e2e/Entities/routes.cy.ts',
    ],
  });
} finally {
  await api.close();
}
