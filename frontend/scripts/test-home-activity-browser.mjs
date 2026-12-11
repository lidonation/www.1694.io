import assert from 'node:assert/strict';
import { cpSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { homeActivityFixture } from '../src/tests/fixtures/homeActivity.ts';
const require = createRequire(import.meta.url);
const apiPort = Number(process.env.HOME_BROWSER_API_PORT ?? 19450);
const port = Number(process.env.HOME_BROWSER_PORT ?? 19451);
const base = `http://localhost:${port}`;
let mode = 'ready';
const requests = [];
const metrics = JSON.parse(
  readFileSync('cypress/fixtures/governance-outlook.json', 'utf8'),
);
const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') return res.end();
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__state') {
    mode = url.searchParams.get('mode') ?? 'ready';
    return res.end(JSON.stringify({ mode }));
  }
  requests.push({
    path: url.pathname,
    params: url.search,
    cookie: req.headers.cookie,
    authorization: req.headers.authorization,
  });
  if (url.pathname.endsWith('/misc/activity')) {
    if (mode === 'failed') {
      res.statusCode = 503;
      return res.end('{}');
    }
    const page = { ...homeActivityFixture };
    if (mode === 'empty') page.items = [];
    if (mode === 'stale') page.chainEpoch = null;
    if (mode === 'loading')
      return setTimeout(() => res.end(JSON.stringify(page)), 8000);
    return res.end(JSON.stringify(page));
  }
  if (url.pathname.endsWith('/misc/metrics'))
    return res.end(
      JSON.stringify({
        ...metrics,
        updatedAt: new Date(Date.now() - 1000).toISOString(),
      }),
    );
  if (url.pathname.endsWith('/dreps/vote-rationale'))
    return res.end(
      JSON.stringify({
        body: {
          comment: 'Published rationale, verified by the rationale endpoint.',
        },
      }),
    );
  if (url.pathname.endsWith('/epochs/latest/parameters'))
    return res.end('{"epoch":594}');
  if (url.pathname.endsWith('/misc/epochs/first'))
    return res.end('{"no":0,"start_time":1506203091}');
  res.statusCode = url.pathname.endsWith('/auth/session') ? 401 : 404;
  res.end('{}');
});
api.listen(apiPort, '127.0.0.1');
await once(api, 'listening');
const production = Boolean(process.env.HOME_BROWSER_REUSE_BUILD);
if (production) {
  cpSync('public', '.next/standalone/public', { recursive: true });
  cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
}
const server = spawn(
  process.execPath,
  production
    ? ['.next/standalone/server.js']
    : [
        require.resolve('next/dist/bin/next'),
        'dev',
        '--webpack',
        '--hostname',
        '127.0.0.1',
        '--port',
        String(port),
      ],
  {
    env: {
      ...process.env,
      PORT: String(port),
      HOSTNAME: '127.0.0.1',
      NEXT_TELEMETRY_DISABLED: '1',
      NEXT_PUBLIC_BASE_URL_API: `http://127.0.0.1:${apiPort}/api`,
      NEXT_PUBLIC_NETWORK_ID: '0',
      NEXT_PUBLIC_NETWORK_MODE: 'preview',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  },
);
server.stdout.on('data', (chunk) => process.stdout.write(chunk));
const stop = () => {
  server.kill('SIGTERM');
  api.closeAllConnections();
  api.close();
};
process.once('exit', stop);
try {
  const deadline = Date.now() + 120000;
  let ready = false;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('Next exited');
    try {
      const r = await fetch(base + '/api/healthz', {
        signal: AbortSignal.timeout(5000),
      });
      await r.body?.cancel();
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await delay(500);
  }
  assert.ok(ready, 'Next ready');
  const response = await fetch(base + '/en', {
    signal: AbortSignal.timeout(120000),
  });
  assert.equal(response.status, 200);
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM(await response.text());
  dom.window.document.querySelectorAll('script').forEach((n) => n.remove());
  const section = dom.window.document.querySelector('[data-home-activity]');
  assert.equal(section.querySelectorAll('[data-entry-id]').length, 7);
  assert.equal(
    section.querySelectorAll('a[aria-label^="View "][aria-label*="(drep"]')
      .length,
    7,
  );
  assert.match(section.textContent, /Fund the community node/);
  dom.window.close();
  assert.ok(
    requests
      .filter((r) => r.path.endsWith('/misc/activity'))
      .every(
        (r) =>
          !r.cookie &&
          !r.authorization &&
          r.params === '?limit=7&minDelegationAda=500',
      ),
  );
  const result = await require('cypress').run({
    browser: process.env.CYPRESS_BROWSER ?? 'electron',
    configFile: 'cypress.dev.config.ts',
    config: { baseUrl: base, specPattern: 'cypress/dev/homeActivity.cy.ts' },
    expose: { homeApi: `http://127.0.0.1:${apiPort}` },
  });
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Home activity browser verification failed');
  console.log('Home script-stripped SSR and browser checks passed.');
} finally {
  process.removeListener('exit', stop);
  stop();
}
