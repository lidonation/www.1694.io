import { createServer } from 'node:http';
import { cpSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { proposalFrameFixtureResponse } from './proposal-frame-fixture.mjs';
const require = createRequire(import.meta.url);
const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  const url = new URL(req.url, 'http://127.0.0.1:19450');
  const frame = proposalFrameFixtureResponse(url);
  let body = frame?.body ?? {};
  if (frame) res.statusCode = frame.status;
  else if (url.pathname === '/auth/session') {
    res.statusCode = 401;
  } else if (url.pathname === '/epochs/latest/parameters')
    body = { epoch: 594 };
  else if (url.pathname === '/misc/epochs/first')
    body = { no: 0, start_time: 1506203091 };
  res.end(JSON.stringify(body));
});
api.listen(19450, '127.0.0.1');
await once(api, 'listening');
cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
const server = spawn(process.execPath, ['.next/standalone/server.js'], {
  env: { ...process.env, PORT: '19451', HOSTNAME: '127.0.0.1' },
  stdio: ['ignore', 'ignore', 'inherit'],
});
try {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch('http://127.0.0.1:19451/api/healthz')).ok) break;
    } catch {}
    await delay(200);
  }
  const result = await require('cypress').run({
    browser: process.env.CYPRESS_BROWSER ?? 'electron',
    config: {
      baseUrl: 'http://127.0.0.1:19451',
      retries: 0,
      video: false,
      specPattern: [
        'cypress/e2e/Proposals/groupAndCycle.cy.ts',
        'cypress/e2e/Proposals/cycle-list.cy.ts',
      ],
    },
    expose: { backendUrl: 'http://127.0.0.1:19450' },
  });
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Proposal frame browser checks failed');
  console.log(`Proposal frame browser checks passed: ${result.totalPassed}`);
} finally {
  server.kill('SIGTERM');
  api.closeAllConnections();
  api.close();
}
