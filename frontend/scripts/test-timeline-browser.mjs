import { captureOptions } from './weblate/browser-options.mjs';
import assert from 'node:assert/strict';
import { cpSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import {
  TIMELINE_TEST_ID,
  timelineFixturePage,
  timelineFiguresFixture,
} from '../src/tests/fixtures/timeline.ts';
const require = createRequire(import.meta.url);
// Weblate capture driver only; the timeline browser specs were retired.
if (process.env.WEBLATE_CAPTURE !== '1')
  throw new Error('Run through pnpm capture:weblate (WEBLATE_CAPTURE=1)');

const requests = [];
const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') return res.end();
  const url = new URL(req.url, 'http://localhost');
  requests.push({
    path: url.pathname,
    params: url.search,
    authorization: req.headers.authorization,
    cookie: req.headers.cookie,
  });
  if (url.pathname.endsWith('/epochs/latest/parameters'))
    return res.end(JSON.stringify({ epoch: 594 }));
  if (url.pathname.endsWith('/misc/epochs/first'))
    return res.end(JSON.stringify({ no: 0, start_time: 1506203091 }));
  if (url.pathname.endsWith('/voter') && url.pathname.includes('drep_always_'))
    return res.end(
      JSON.stringify({
        view: url.pathname.split('/').at(-2),
        type: 'voting_option',
        active: true,
      }),
    );
  if (url.pathname.endsWith('/voter'))
    return res.end(
      JSON.stringify({
        view: TIMELINE_TEST_ID,
        drep_id: 7,
        drep_name: 'Ada Lovelace',
        type: 'drep',
        active: true,
      }),
    );
  if (url.pathname.endsWith('/activity/figures'))
    return res.end(JSON.stringify(timelineFiguresFixture));
  if (url.pathname.endsWith('/activity')) {
    const result = timelineFixturePage(
      url.searchParams.get('cursor') ?? undefined,
      url.searchParams.get('loadDirection') ?? 'older',
    );
    const filters = url.searchParams.getAll('filterValues');
    const kinds = new Map([
      ['voting_activity', 'voting_activity'],
      ['note', 'note'],
      ...[
        'delegation',
        'undelegation',
        'stake_change',
        'bundled_delegations',
      ].map((type) => [type, 'delegation']),
    ]);
    if (filters.length)
      result.epochs = result.epochs.map((epoch) => ({
        ...epoch,
        items: epoch.items.filter((item) =>
          filters.includes(kinds.get(item.type) ?? 'profile'),
        ),
      }));
    return res.end(JSON.stringify(result));
  }
  res.statusCode = 404;
  if (url.pathname.endsWith('/auth/session')) res.statusCode = 401;
  res.end('{}');
});
if (
  process.env.TIMELINE_BROWSER_REUSE_BUILD &&
  !process.env.TIMELINE_BROWSER_API_PORT
)
  throw new Error('Production browser checks need their build-time API port');
api.listen(Number(process.env.TIMELINE_BROWSER_API_PORT ?? 0), '127.0.0.1');
await once(api, 'listening');
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_BASE_URL_API: `http://127.0.0.1:${api.address().port}/api`,
  NEXT_PUBLIC_NETWORK_ID: '0',
  NEXT_PUBLIC_NETWORK_MODE: 'preview',
};
const listener = createTcpServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const production = Boolean(process.env.TIMELINE_BROWSER_REUSE_BUILD);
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
    env: { ...env, PORT: String(port), HOSTNAME: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  },
);
const base = `http://localhost:${port}`;
server.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
});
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
  if (!ready) throw new Error('Next failed to start');
  const route = `/en/dreps/${TIMELINE_TEST_ID}/timeline?cursor=588`;
  const response = await fetch(base + route, {
    signal: AbortSignal.timeout(120000),
  });
  assert.equal(response.status, 200);
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM(await response.text());
  dom.window.document
    .querySelectorAll('script')
    .forEach((node) => node.remove());
  assert.match(
    dom.window.document.body.textContent,
    /Public note in epoch 588/,
  );
  assert.ok(dom.window.document.querySelector('#timeline-epoch-588'));
  dom.window.close();
  assert.ok(
    requests
      .filter((req) => req.path.endsWith('/activity'))
      .every(
        (req) =>
          !req.cookie && !req.authorization && !/stakeKey/.test(req.params),
      ),
  );
  const result = await require('cypress').run(
    captureOptions(
      'timeline',
      {
        browser: process.env.CYPRESS_BROWSER ?? 'electron',
        configFile: 'cypress.dev.config.ts',
        config: {
          baseUrl: base,
          specPattern: 'cypress/weblate/timeline.cy.ts',
        },
        env: { timelineId: TIMELINE_TEST_ID },
      },
      env.NEXT_PUBLIC_BASE_URL_API,
    ),
  );
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Timeline browser verification failed');
  console.log('Timeline script-stripped SSR and browser checks passed.');
} finally {
  process.removeListener('exit', stop);
  stop();
}
