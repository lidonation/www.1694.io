import assert from 'node:assert/strict';
import { verifyPulseKeyboard } from './pulse-keyboard.mjs';
import { createServer } from 'node:http';
import { createServer as tcpServer } from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import {
  pulseFixtureCursor,
  pulseFixtureFigures,
  pulseFixtureIndex,
  pulseFixtureItem,
  pulseFixturePage,
} from '../src/tests/fixtures/pulse.ts';
const require = createRequire(import.meta.url);
process.env.DEV_BROWSER_WIDTH ??= '1800';
const requests = [];
let live = 0;
let fail = '';
let groupCount = 0;
let figuresError = false;
let figuresDelay = 0;
let epoch = 594;
const api = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') return res.end();
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__pulse') {
    if (req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const state = JSON.parse(body || '{}');
      if (state.browserError)
        console.error('BROWSER ERROR', JSON.stringify(state.browserError));
      live = state.live ?? live;
      fail = state.fail ?? '';
      groupCount = state.groupCount ?? groupCount;
      figuresError = state.figuresError ?? figuresError;
      figuresDelay = state.figuresDelay ?? figuresDelay;
      epoch = state.epoch ?? epoch;
      if (state.reset) {
        live = 0;
        figuresError = false;
        figuresDelay = 0;
        epoch = 594;
        groupCount = 0;
        requests.length = 0;
      }
    }
    return res.end(JSON.stringify({ requests, live }));
  }
  requests.push({
    path: url.pathname,
    query: Object.fromEntries(url.searchParams),
    cookie: req.headers.cookie,
    authorization: req.headers.authorization,
  });
  const query =
    url.searchParams.get('s') ?? url.searchParams.get('query') ?? '';
  if (url.pathname.endsWith('/dreps'))
    return res.end(
      JSON.stringify({
        data: /alice|ada|drep1alice/i.test(query)
          ? [
              {
                view: 'drep1alice',
                given_name:
                  'Ada Lovelace with a deliberately long representative name',
              },
            ]
          : [],
      }),
    );
  if (url.pathname.endsWith('/proposals'))
    return res.end(
      JSON.stringify(
        [
          { id: 'action1', title: 'Improve the constitution' },
          { id: 'emptyaction', title: 'Action without activity' },
        ].filter(
          (x) =>
            x.id === query ||
            x.title.toLowerCase().includes(query.toLowerCase()),
        ),
      ),
    );
  const scoped = (page) => {
    if (url.searchParams.get('action') === 'emptyaction')
      return {
        ...page,
        items: [],
        epochs: [],
        nextCursor: null,
        prevCursor: null,
        count: 0,
      };
    if (url.searchParams.has('type') || url.searchParams.has('action'))
      return {
        ...page,
        items: page.items.map((x) => ({
          ...x,
          kind: 'vote',
          vote: 'yes',
          action: {
            id: 'action1',
            title: 'Improve the constitution',
            type: 'info_action',
          },
        })),
      };
    if (url.searchParams.get('category') === 'va')
      return {
        ...page,
        items: [],
        nextCursor: null,
        prevCursor: null,
        count: 0,
      };
    return page;
  };
  const group = {
    ...pulseFixtureItem(0),
    kind: 'delegation_group',
    id: '2026-07-07',
    day: '2026-07-07',
    count: url.searchParams.has('drep') ? 5 : groupCount,
    drepCount: url.searchParams.has('drep') ? 1 : 9,
    amountAda: '4200.25',
    drep: null,
  };
  if (url.pathname.endsWith('/misc/activity/groups/2026-07-07')) {
    if (fail === 'group') {
      fail = '';
      res.statusCode = 503;
      return res.end('{}');
    }
    const offset = Number(url.searchParams.get('cursor') ?? 0);
    const total = url.searchParams.has('drep') ? 5 : groupCount;
    const to = Math.min(offset + 10, total);
    return res.end(
      JSON.stringify({
        items: Array.from({ length: to - offset }, (_, i) => ({
          ...pulseFixtureItem(i),
          kind: 'delegation',
          id: String(offset + i),
          stakeAddress: `stake_test_${offset + i}`,
          amountAda: '123.5',
          drep: {
            id: url.searchParams.get('drep') ?? (i % 2 ? 'bob' : 'alice'),
            name: i % 2 ? null : 'Alice',
          },
        })),
        nextCursor: to < total ? String(to) : null,
      }),
    );
  }
  if (url.pathname.endsWith('/misc/activity/figures')) {
    if (figuresDelay) await delay(figuresDelay);
    if (figuresError) {
      res.statusCode = 503;
      return res.end('{}');
    }
    return res.end(JSON.stringify(pulseFixtureFigures(epoch, live)));
  }
  if (url.pathname.endsWith('/misc/activity/head')) {
    if (fail === 'head') {
      res.statusCode = 503;
      return res.end('{}');
    }
    const previous = Number(
      url.searchParams.get('cursor')?.split(':')[1] ?? live,
    );
    const items = Array.from({ length: Math.max(0, live - previous) }, (_, i) =>
      pulseFixtureItem(-live + i),
    );
    return res.end(
      JSON.stringify(
        scoped({
          ...pulseFixturePage(0, 'older', false, live),
          figures: pulseFixtureFigures(epoch, live),
          items,
          count: items.length,
          updatedGroups: groupCount ? [group] : [],
          headCursor: `head:${live}`,
          nextCursor: null,
          prevCursor: null,
        }),
      ),
    );
  }
  if (url.pathname.endsWith('/misc/activity')) {
    if (groupCount)
      return res.end(
        JSON.stringify({
          ...pulseFixturePage(),
          items: [group],
          nextCursor: null,
          prevCursor: null,
          count: 1,
        }),
      );

    const direction = url.searchParams.get('loadDirection') ?? 'older';
    if (fail === direction) {
      fail = '';
      res.statusCode = 503;
      return res.end('{}');
    }
    const cursor = url.searchParams.get('cursor');
    const at = url.searchParams.get('at');
    return res.end(
      JSON.stringify(
        scoped(
          pulseFixturePage(
            cursor || at ? pulseFixtureIndex(cursor || at) : -live,
            direction,
            !!cursor,
            live,
          ),
        ),
      ),
    );
  }
  if (url.pathname.endsWith('/epochs/latest/parameters'))
    return res.end(JSON.stringify({ epoch: 594 }));
  if (url.pathname.endsWith('/misc/epochs/first'))
    return res.end(JSON.stringify({ no: 0, start_time: 1506203091 }));
  res.statusCode = url.pathname.endsWith('/auth/session') ? 401 : 404;
  res.end('{}');
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const apiUrl = `http://127.0.0.1:${api.address().port}/api`;
const listener = tcpServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((r) => listener.close(r));
const server = spawn(
  process.execPath,
  [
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
      NEXT_TELEMETRY_DISABLED: '1',
      NEXT_PUBLIC_BASE_URL_API: apiUrl,
      NEXT_PUBLIC_NETWORK_ID: '0',
      NEXT_PUBLIC_NETWORK_MODE: 'preview',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
server.stdout.on('data', (chunk) => process.stdout.write(chunk));
server.stderr.on('data', (chunk) => process.stderr.write(chunk));
const stop = () => {
  server.kill('SIGTERM');
  api.closeAllConnections();
  api.close();
};
process.once('exit', stop);
try {
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 240; i++) {
    try {
      const r = await fetch(base + '/api/healthz', {
        signal: AbortSignal.timeout(2000),
      });
      if (r.ok) break;
    } catch {}
    await delay(500);
    if (i === 239) throw new Error('Next did not start');
  }
  const response = await fetch(
    base + `/en/cardano-governance-pulse?at=${pulseFixtureCursor(240)}`,
    { signal: AbortSignal.timeout(120000) },
  );
  assert.equal(response.status, 200);
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM(await response.text());
  dom.window.document.querySelectorAll('script').forEach((el) => el.remove());
  assert.ok(dom.window.document.querySelector('[data-entry-id="note:240"]'));
  dom.window.close();
  assert.ok(
    requests
      .filter((r) => r.path.endsWith('/misc/activity'))
      .every((r) => !r.cookie && !r.authorization),
  );
  if (
    !process.env.PULSE_BROWSER_SPEC ||
    process.env.PULSE_BROWSER_SPEC.includes('pulseDelegations')
  ) {
    groupCount = 14;
    await verifyPulseKeyboard(base);
    groupCount = 0;
  }
  const result = await require('cypress').run({
    browser: process.env.CYPRESS_BROWSER ?? 'electron',
    configFile: 'cypress.dev.config.ts',
    config: {
      baseUrl: base,
      specPattern: process.env.PULSE_BROWSER_SPEC
        ? [process.env.PULSE_BROWSER_SPEC]
        : [
            'cypress/dev/pulse.cy.ts',
            'cypress/dev/pulseFilters.cy.ts',
            'cypress/dev/pulseDelegations.cy.ts',
          ],
      screenshotsFolder: 'cypress/screenshots/pulse',
    },
    expose: {
      pulseFixtureUrl: apiUrl.replace(/\/api$/, '') + '/__pulse',
      pulseAnchor: pulseFixtureCursor(240),
    },
  });
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Pulse browser verification failed');
  console.log('Pulse script-stripped SSR and browser checks passed.');
} finally {
  process.removeListener('exit', stop);
  stop();
}
