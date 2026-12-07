import { startEntityProfileFixture } from './entity-profile-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';
const api = await startEntityProfileFixture();
try {
  await runProductionCypress({
    port: 19461,
    label: 'Action ties',
    backendUrl: api.origin,
    env: { NEXT_PUBLIC_BASE_URL_API: api.origin },
    readyPath: '/en/review/ties',
    specs: ['cypress/e2e/Entities/ties.cy.ts'],
  });
} finally {
  await api.close();
}
