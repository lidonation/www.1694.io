import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { startArchiveFixture } from '../../ci/browser-archive.mjs';

const require = createRequire(import.meta.url);
const base = 'http://127.0.0.1:19461';
let api;
let server;
try {
  const probe = createServer().listen(19461, '127.0.0.1');
  await once(probe, 'listening');
  await new Promise((resolve) => probe.close(resolve));
  api = await startArchiveFixture('http://127.0.0.1:19460');
  cpSync('public', '.next/standalone/public', { recursive: true });
  cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
  server = spawn(process.execPath, ['.next/standalone/server.js'], {
    env: {
      ...process.env,
      HOSTNAME: '127.0.0.1',
      PORT: '19461',
      NEXT_PUBLIC_BASE_URL_API: api.origin,
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  let startupError;
  server.on('error', (error) => {
    startupError = error;
  });
  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (startupError) throw startupError;
    if (server.exitCode !== null)
      throw new Error('Production server exited before readiness');
    try {
      const response = await fetch(`${base}/en/cardano-governance-actions`);
      await response.body?.cancel();
      ready = response.ok;
    } catch {
      /* Wait for the production listener, not a remote service. */
    }
    if (ready) break;
    await delay(250);
  }
  if (!ready) throw new Error('Production server did not become ready');
  const result = await require('cypress').run({
    browser: process.env.CYPRESS_BROWSER ?? 'electron',
    config: {
      baseUrl: base,
      retries: 0,
      video: false,
      specPattern: [
        'cypress/e2e/GovernanceActions/routes.cy.ts',
        'cypress/e2e/Proposals/routes.cy.ts',
      ],
    },
    expose: { backendUrl: api.origin },
  });
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Governance action route production checks failed');
  console.log(
    `Governance action production checks passed: ${result.totalPassed} tests.`,
  );
} finally {
  if (server?.exitCode === null) {
    const exited = once(server, 'exit');
    server.kill('SIGTERM');
    await Promise.race([exited, delay(3000)]);
    if (server.exitCode === null) server.kill('SIGKILL');
  }
  if (api) await api.close();
}
