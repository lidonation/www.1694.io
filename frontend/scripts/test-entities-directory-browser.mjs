import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { verifyEntitiesKeyboard } from './entities-keyboard.mjs';
import { startEntityProfileFixture } from './entity-profile-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';
const api = await startEntityProfileFixture({
  port: 19560,
  archivePort: 19562,
  directoryPassthrough: true,
});
const capture = process.env.WEBLATE_CAPTURE === '1';
try {
  if (capture) {
    const build = spawn('pnpm', ['build'], {
      env: {
        ...process.env,
        NEXT_PUBLIC_BASE_URL_API: api.origin,
        NEXT_PUBLIC_ENTITY_CLAIMS_ENABLED: 'true',
      },
      stdio: 'inherit',
    });
    const [code] = await once(build, 'exit');
    if (code !== 0) throw new Error(`Entities capture build failed (${code})`);
  }
  await runProductionCypress({
    port: 19561,
    label: 'Entities directory',
    backendUrl: api.origin,
    env: { NEXT_PUBLIC_BASE_URL_API: api.origin },
    verify: capture ? undefined : verifyEntitiesKeyboard,
    ...(capture ? { captureSuite: 'entities' } : {}),
    readyPath: '/en/cardano-treasury-funded-entities',
    specs: [
      'cypress/e2e/Entities/directory.cy.ts',
      'cypress/e2e/Entities/routes.cy.ts',
      'cypress/e2e/Entities/localization.cy.ts',
    ],
  });
} finally {
  await api.close();
}
