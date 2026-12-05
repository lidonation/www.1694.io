import { verifyEntitiesKeyboard } from './entities-keyboard.mjs';
import { startArchiveFixture } from '../../ci/browser-archive.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';
const api = await startArchiveFixture('http://127.0.0.1:19560');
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
