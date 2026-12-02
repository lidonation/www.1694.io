import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const base = 'http://127.0.0.1:19451';
cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
const server = spawn(process.execPath, ['.next/standalone/server.js'], {
  env: { ...process.env, HOSTNAME: '127.0.0.1', PORT: '19451' },
  stdio: ['ignore', 'ignore', 'inherit'],
});
let startupError;
server.on('error', (error) => {
  startupError = error;
});
try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (startupError) throw startupError;
    if (server.exitCode !== null)
      throw new Error('Production server exited before readiness');
    try {
      ready = (await fetch(`${base}/en/cardano-governance-actions`)).ok;
    } catch {
      /* server starting */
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
        'cypress/e2e/Proposals/routes.cy.ts',
        'cypress/e2e/Proposals/cycle-list.cy.ts',
        'cypress/e2e/ProposalDetail/proposalDetailHonestError.cy.ts',
      ],
    },
    expose: { backendUrl: 'http://127.0.0.1:19450' },
  });
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Proposal route production checks failed');
  console.log(
    `Proposal route production checks passed: ${result.totalPassed} tests.`,
  );
} finally {
  if (server.exitCode === null) {
    const exited = once(server, 'exit');
    server.kill('SIGTERM');
    await Promise.race([exited, delay(3000)]);
    if (server.exitCode === null) server.kill('SIGKILL');
  }
}
