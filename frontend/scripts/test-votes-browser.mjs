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
  VOTES_DREP,
  voteActionId,
  votesPage,
  votesRow,
} from '../src/tests/fixtures/votes.ts';
import { recoveryPage } from '../src/tests/fixtures/votesRecovery.mjs';
let recovery = 'ready';
const require = createRequire(import.meta.url);
const requests = [];
const rows = Array.from({ length: 11 }, (_, i) => {
  const row = votesRow(i);
  if (i === 7)
    row.proposal.title =
      'A long published governance action title with several kinds of public funding and protocol changes. '.repeat(
        12,
      );
  return row;
});
if (
  process.env.VOTES_BROWSER_RATIONALE === '1' ||
  process.env.WEBLATE_CAPTURE === '1'
)
  rows[3].rationale = null;
function pageFor(params) {
  const page = Number(params.get('page') || 1);
  const filtered = rows.filter(
    (r) =>
      (!params.get('vote') ||
        (params.get('vote') === 'did_not_vote'
          ? r.vote === 'Did not vote'
          : r.vote.toLowerCase() === params.get('vote'))) &&
      (!params.get('actionType') || r.type === params.get('actionType')) &&
      (!params.get('status') || r.status === params.get('status')),
  );
  return {
    ...votesPage(page),
    data: filtered.slice((page - 1) * 5, page * 5),
    totalItems: filtered.length,
    totalPages: Math.ceil(filtered.length / 5),
  };
}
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
    cookie: req.headers.cookie,
    authorization: req.headers.authorization,
    browser: Boolean(req.headers.origin),
  });
  const send = (data) => res.end(JSON.stringify(data));
  if (url.pathname === '/__votes-recovery') {
    recovery = url.searchParams.get('state') || 'ready';
    return send({ state: recovery });
  }
  if (
    /gov-actions-votes/.test(url.pathname) &&
    ['failed', 'lookupFailed', 'refreshFailed'].includes(recovery)
  ) {
    res.statusCode = 503;
    return send({ message: 'Fixture upstream outage' });
  }
  if (
    url.pathname.endsWith('/vote-rationale') &&
    recovery === 'rationaleFailed'
  ) {
    res.statusCode = 503;
    return send({ message: 'Fixture rationale outage' });
  }
  if (url.pathname.endsWith('/voter'))
    return send({
      view: VOTES_DREP,
      drep_id: 7,
      drep_name: 'Ada Lovelace',
      type: 'drep',
      active: true,
      metadata: { json_metadata: { body: { givenName: 'Ada Lovelace' } } },
    });
  if (url.pathname.endsWith('/gov-actions-votes/locate')) {
    const actionId = url.searchParams.get('actionId');
    const index =
      recovery === 'actionMissing'
        ? -1
        : rows.findIndex((r) => r.gov_action_proposal_id === actionId);
    const currentPage = index < 0 ? null : Math.floor(index / 5) + 1;
    return send({
      actionId,
      found: index >= 0,
      currentPage,
      itemsPerPage: 5,
      page: currentPage
        ? pageFor(new URLSearchParams({ page: String(currentPage) }))
        : null,
    });
  }
  if (url.pathname.endsWith('/gov-actions-votes'))
    return send(
      recovery === 'ready'
        ? pageFor(url.searchParams)
        : recoveryPage(recovery, Number(url.searchParams.get('page') || 1)),
    );
  if (url.pathname.startsWith('/api/proposals/')) return send(votesRow(0));
  if (url.pathname.endsWith('/vote-rationale'))
    return send({
      body: { comment: 'Published vote reason — verified by the fixture API.' },
    });
  if (url.pathname.endsWith('/delegators'))
    return send({
      data: [],
      totalItems: 0,
      totalPages: 0,
      currentPage: 1,
      currentEpoch: 600,
    });
  if (url.pathname === '/api/dreps')
    return send({
      data: [],
      total: 0,
      totalItems: 0,
      totalPages: 0,
      currentPage: 1,
      updatedAt: '2026-11-30T10:00:00Z',
      epoch: 600,
      chainEpoch: 600,
    });
  if (url.pathname.endsWith('/epochs/latest/parameters'))
    return send({ epoch: 600 });
  if (url.pathname.endsWith('/misc/epochs/first'))
    return send({ no: 0, start_time: 1506203091 });
  res.statusCode = url.pathname.endsWith('/auth/session') ? 401 : 404;
  return send({});
});
if (
  process.env.VOTES_BROWSER_REUSE_BUILD &&
  !process.env.VOTES_BROWSER_API_PORT
)
  throw new Error('Reuse needs the build-time API port');
api.listen(Number(process.env.VOTES_BROWSER_API_PORT || 0), '127.0.0.1');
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
await new Promise((r) => listener.close(r));
let server;
try {
  if (!process.env.VOTES_BROWSER_REUSE_BUILD) {
    const build = spawn('pnpm', ['build'], { env, stdio: 'inherit' });
    const [code] = await once(build, 'exit');
    assert.equal(code, 0, 'Production build failed');
  }
  cpSync('public', '.next/standalone/public', { recursive: true });
  cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
  server = spawn(process.execPath, ['.next/standalone/server.js'], {
    env: { ...env, PORT: String(port), HOSTNAME: '127.0.0.1' },
    stdio: 'inherit',
  });
  const base = `http://localhost:${port}`;
  const deadline = Date.now() + 120000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      if (server.exitCode !== null) throw new Error('Production server exited');
      const r = await fetch(base + '/api/healthz', {
        signal: AbortSignal.timeout(5000),
      });
      await r.body?.cancel();
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await delay(250);
  }
  assert.ok(ready, 'Server did not start');
  const { JSDOM } = require('jsdom');
  for (const query of [
    '?page=2',
    `?action=${voteActionId(5)}&vote=no&page=99`,
  ]) {
    const response = await fetch(
      `${base}/en/dreps/${VOTES_DREP}/votes${query}`,
    );
    assert.equal(response.status, 200);
    const dom = new JSDOM(await response.text());
    dom.window.document.querySelectorAll('script').forEach((n) => n.remove());
    const text = dom.window.document.body.textContent;
    assert.match(text, /41 votes on 46 closed governance actions/);
    assert.match(text, /Governance action/);
    assert.match(text, /Published vote reason/);
    const canonical = dom.window.document
      .querySelector('link[rel="canonical"]')
      .getAttribute('href');
    assert.ok(canonical.endsWith(`/en/dreps/${VOTES_DREP}/votes`));
    dom.window.close();
  }
  for (const [scenario, query, expected] of [
    ['empty', '', /No eligible governance actions/],
    ['matches', '?vote=yes', /No actions match these filters/],
    ['failed', '', /Could not load governance actions/],
    ['stale', '', /This voting record may be out of date/],
    ['reference', '', /Some action references are unavailable/],
    ['pageEnd', '?page=99&vote=yes', /Page unavailable/],
    ['tally', '', /Tally unavailable/],
    ['summary', '', /Voting record unavailable/],
    ['zero', '', /0 votes on 0 closed governance actions/],
    ['unknown', '', /No vote recorded/],
    ['rationaleMissing', '', /No rationale published/],
    ['actionMissing', `?action=${voteActionId(5)}`, /Action unavailable/],
    [
      'lookupFailed',
      `?action=${voteActionId(5)}`,
      /Could not find the linked action/,
    ],
  ]) {
    recovery = scenario;
    const response = await fetch(
      `${base}/en/dreps/${VOTES_DREP}/votes${query}`,
    );
    const dom = new JSDOM(await response.text());
    dom.window.document.querySelectorAll('script').forEach((n) => n.remove());
    assert.match(dom.window.document.body.textContent, expected, scenario);
    assert.ok(
      dom.window.document
        .querySelector('link[rel="canonical"]')
        .href.endsWith(`/en/dreps/${VOTES_DREP}/votes`),
    );
    dom.window.close();
  }
  recovery = 'ready';
  const result = await require('cypress').run(
    captureOptions(
      'votes',
      {
        browser: process.env.CYPRESS_BROWSER || 'electron',
        configFile: 'cypress.dev.config.ts',
        config: {
          baseUrl: base,
          specPattern: process.env.VOTES_BROWSER_SPEC
            ? [process.env.VOTES_BROWSER_SPEC]
            : ['cypress/dev/votes.cy.ts', 'cypress/dev/votesRecovery.cy.ts'],
        },
        expose: {
          backendUrl: env.NEXT_PUBLIC_BASE_URL_API,
          votesId: VOTES_DREP,
          votesAction: voteActionId(5),
          votesApi: `http://127.0.0.1:${api.address().port}`,
        },
      },
      env.NEXT_PUBLIC_BASE_URL_API,
    ),
  );
  assert.ok(
    result.totalTests > 0 && !result.totalFailed && result.status !== 'failed',
    'Votes browser checks failed',
  );
  const lists = requests.filter((r) => r.path.endsWith('/gov-actions-votes'));
  assert.ok(
    lists.every((r) => new URLSearchParams(r.params).get('perPage') === '5'),
  );
  assert.ok(
    requests
      .filter((r) => r.path.endsWith('/locate'))
      .every((r) => !/(vote=|status=|actionType=|page=)/.test(r.params)),
  );
  assert.ok(
    requests
      .filter(
        (r) => !r.browser && /gov-actions-votes|vote-rationale/.test(r.path),
      )
      .every((r) => !r.cookie && !r.authorization),
  );
  console.log(
    `Votes: script-stripped SSR, anonymous reads and ${result.totalPassed} production browser tests passed.`,
  );
} finally {
  server?.kill('SIGTERM');
  api.closeAllConnections();
  api.close();
}
