import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createMboDirectoryFixture } from './mbo-directory-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

delete process.env.WEBLATE_TOKEN;
const backendUrl = 'http://127.0.0.1:19478';
// Weblate capture needs its own instrumented build; normal runs reuse one.
const capture = process.env.WEBLATE_CAPTURE === '1';
if (capture) {
  const build = spawn('pnpm', ['build'], {
    env: {
      ...process.env,
      NEXT_PUBLIC_BASE_URL_API: backendUrl,
      NEXT_TELEMETRY_DISABLED: '1',
    },
    stdio: 'inherit',
  });
  const [code] = await once(build, 'exit');
  if (code !== 0) throw new Error(`MBO capture build failed (${code})`);
}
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
    backendUrl,
    env: { NEXT_PUBLIC_BASE_URL_API: backendUrl },
    readyPath: '/en/cardano-mbos-groups',
    specs: [
      'cypress/e2e/Groups/directory.cy.ts',
      'cypress/e2e/Groups/detail.cy.ts',
      'cypress/e2e/Locales/mbos.cy.ts',
    ],
    ...(capture ? { captureSuite: 'mbos' } : {}),
  });
} finally {
  await new Promise((resolve) => {
    api.close(resolve);
    api.closeAllConnections();
  });
}
