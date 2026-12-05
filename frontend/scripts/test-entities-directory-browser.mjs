import { verifyEntitiesKeyboard } from './entities-keyboard.mjs';
import { startEntityProfileFixture } from './entity-profile-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';
const api = await startEntityProfileFixture({
  port: 19560,
  archivePort: 19562,
  directoryPassthrough: true,
});
try {
  await runProductionCypress({
    port: 19561,
    label: 'Entities directory',
    backendUrl: api.origin,
    env: { NEXT_PUBLIC_BASE_URL_API: api.origin },
    verify: verifyEntitiesKeyboard,
    readyPath: '/en/cardano-treasury-funded-entities',
    specs: [
      'cypress/e2e/Entities/directory.cy.ts',
      'cypress/e2e/Entities/routes.cy.ts',
    ],
  });
} finally {
  await api.close();
}
