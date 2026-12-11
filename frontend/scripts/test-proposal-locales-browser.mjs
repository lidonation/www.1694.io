import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { runProductionCypress } from './run-production-cypress.mjs';

delete process.env.WEBLATE_TOKEN;
const capture = process.env.WEBLATE_CAPTURE === '1';
const listener = createServer().listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const env = {
  ...process.env,
  WEBLATE_CAPTURE: '1',
  NEXT_PUBLIC_BASE_URL_API: '/api',
  NEXT_TELEMETRY_DISABLED: '1',
};
// The capture-only fixture is served from an immutable production build, not HMR.
const build = spawn('pnpm', ['build'], { env, stdio: 'inherit' });
const [code] = await once(build, 'exit');
if (code !== 0) throw new Error(`Proposal fixture build failed (${code})`);
await runProductionCypress({
  port,
  label: 'Proposal locales',
  backendUrl: `http://127.0.0.1:${port}/api`,
  env,
  readyPath: '/en/dev/weblate/proposals',
  specs: ['cypress/dev/proposalLocales.cy.ts'],
  ...(capture ? { captureSuite: 'proposals' } : {}),
});
