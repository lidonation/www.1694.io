import { captureOptions } from './weblate/browser-options.mjs';
import assert from 'node:assert/strict';
import { cpSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const { bech32 } = require('bech32');
const acceptance = JSON.parse(
  readFileSync(
    new URL('../cypress/fixtures/directoryAcceptance.json', import.meta.url),
    'utf8',
  ),
);
const knownProfiles = new Map();
const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
// The CIP-105 alias of the CIP-129 fixture ID (header byte dropped), which the
// profile preflight looks up; mirrors profileLookupId in src/lib/profileRoute.ts.
const lookupId = bech32.encode(
  'drep',
  bech32.toWords(bech32.fromWords(bech32.decode(id, 200).words).slice(1)),
  200,
);
const responsiveRows = [
  {
    view: id,
    chainId: '22' + 'ab'.repeat(28),
    given_name:
      '山田 太郎 · Ada Lovelace — a very long name in the original script',
    type: 'scripted',
    active: true,
    retired: false,
    voting_power: 312400000,
    live_stake: 316305000,
    delegation_vote_count: 1234567,
    governance_vote_count: 1234,
  },
  {
    view: 'drep_always_abstain',
    given_name: null,
    type: 'voting_option',
    active: true,
    voting_power: 4380000000,
    live_stake: 4380000000,
    delegation_vote_count: 12345,
    governance_vote_count: 0,
  },
  {
    view: 'drep_always_no_confidence',
    given_name: null,
    type: 'voting_option',
    active: true,
    voting_power: 312400000,
    live_stake: 312400000,
    delegation_vote_count: 1200,
    governance_vote_count: 0,
  },
  {
    view: id + 'unnamed',
    given_name: null,
    type: 'drep',
    active: false,
    retired: false,
    voting_power: 0,
    live_stake: null,
    delegation_vote_count: 0,
    governance_vote_count: 0,
  },
];
for (const row of [
  ...responsiveRows,
  ...acceptance.data,
  ...acceptance.page2.data,
]) {
  if (row.view.startsWith('drep_always_')) continue;
  try {
    const raw = bech32.fromWords(bech32.decode(row.view, 128).words);
    knownProfiles.set(row.view, row);
    knownProfiles.set(
      bech32.encode('drep', bech32.toWords(raw.slice(-28)), 128),
      row,
    );
  } catch {
    // The older missing-name fixture deliberately has a noncanonical ID.
  }
}
const requests = [];
let outage = false;
let slowUnfiltered = false;
const api = createHttpServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Content-Type', 'application/json');
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/dreps') {
    const search = url.searchParams.get('s');
    const state = search?.startsWith('directory-state-')
      ? search.slice(16)
      : '';
    const responsive = search === 'directory-layout-fixture';
    const complete = search === 'directory-acceptance-fixture';
    const failed = outage || state === 'error';
    const empty = state === 'empty';
    const unavailableNames = { names5: 5, names4: 4 }[state] ?? 0;
    const stateRows = ['names5', 'names4', 'stale'].includes(state)
      ? Array.from({ length: 10 }, (_, index) => ({
          ...responsiveRows[0],
          view: `${id}${index}`,
          given_name: 'Ada Lovelace',
          metadataStatus: index < unavailableNames ? 'unavailable' : 'loaded',
        }))
      : undefined;
    requests.push({
      url,
      cookie: req.headers.cookie,
      authorization: req.headers.authorization,
    });
    res.statusCode = failed ? 503 : 200;
    let rows = responsive
      ? responsiveRows
      : [
          {
            view: id,
            given_name: 'Ada Lovelace',
            type: 'scripted',
            active: true,
            retired: false,
            voting_power: 1000,
            live_stake: 1000,
            delegation_vote_count: 2,
            governance_vote_count: 1,
          },
        ];
    let totalItems = responsive ? 1224 : 1;
    let totalPages = responsive ? 51 : 1;
    if (stateRows) {
      rows = stateRows;
      totalItems = rows.length;
    }
    if (empty) {
      rows = [];
      totalItems = 0;
      totalPages = 0;
    }
    if (complete) {
      rows =
        url.searchParams.get('page') === '2'
          ? acceptance.page2.data
          : acceptance.data;
      totalItems = acceptance.totalItems;
      totalPages = acceptance.totalPages;
    }
    const body = {
      data: rows,
      totalItems,
      totalPages,
      currentPage: Number(url.searchParams.get('page') || 1),
      updatedAt: new Date(
        Date.now() - (state === 'stale' ? 25 * 3600000 : 0),
      ).toISOString(),
      epoch: 500,
      chainEpoch: state === 'stale' ? 502 : 500,
    };
    const send = () =>
      res.end(JSON.stringify(failed ? { error: 'unavailable' } : body));
    if (state === 'slow') setTimeout(send, 1500);
    else if (slowUnfiltered && !search) setTimeout(send, 2500);
    else send();
  } else if (
    [id, lookupId].some((alias) => url.pathname === `/api/dreps/${alias}/voter`)
  ) {
    res.end(
      JSON.stringify({
        view: id,
        type: 'scripted',
        active: true,
        retired: false,
        given_name: 'Ada Lovelace',
        metadata: null,
      }),
    );
  } else if (/^\/api\/dreps\/[^/]+\/voter$/.test(url.pathname)) {
    const row = knownProfiles.get(
      decodeURIComponent(url.pathname.split('/')[3]),
    );
    res.statusCode = row ? 200 : 404;
    res.end(
      JSON.stringify(
        row
          ? {
              ...row,
              metadata: {
                json_metadata: {
                  body: { givenName: row.given_name ?? 'Acceptance profile' },
                },
              },
            }
          : {},
      ),
    );
  } else if (url.pathname === '/api/misc/metrics') {
    res.end(
      JSON.stringify({
        totalRegisteredDReps: 1,
        totalActiveDReps: 1,
        totalVotingPower: 1000,
        totalLiveStake: 1000,
        totalRegisteredStakeAddresses: 2,
        totalProposals: 1,
      }),
    );
  } else {
    res.statusCode = url.pathname === '/api/auth/session' ? 401 : 404;
    res.end('{}');
  }
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const listener = createServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const base = `http://127.0.0.1:${port}`;
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_BASE_URL_API: `http://127.0.0.1:${api.address().port}/api`,
  NEXT_PUBLIC_NETWORK_ID: '0',
  NEXT_PUBLIC_NETWORK_MODE: 'preview',
};
const build = spawn('pnpm', ['build'], { stdio: 'inherit', env });
const [buildCode] = await once(build, 'exit');
if (buildCode !== 0) {
  api.close();
  throw new Error('Production build failed');
}
cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
const server = spawn(process.execPath, ['.next/standalone/server.js'], {
  detached: true,
  stdio: 'inherit',
  env: { ...env, PORT: String(port), HOSTNAME: '127.0.0.1' },
});

function stop() {
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  api.closeAllConnections();
  api.close();
}
process.once('exit', stop);
for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
])
  process.once(signal, () => process.exit(code));
async function html(path) {
  const response = await fetch(`${base}${path}`, {
    signal: AbortSignal.timeout(60000),
    headers: { 'User-Agent': 'Google-InspectionTool' },
  });
  assert.equal(response.status, 200);
  const dom = new JSDOM(await response.text());
  dom.window.document
    .querySelectorAll('script')
    .forEach((node) => node.remove());
  return dom;
}
try {
  let ready = false;
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('Next exited before ready');
    try {
      const response = await fetch(`${base}/api/healthz`, {
        signal: AbortSignal.timeout(5000),
      });
      ready = response.ok;
      await response.body?.cancel();
    } catch {}
    if (ready) break;
    await delay(1000);
  }
  assert.ok(ready, 'Next did not become ready');
  const streamed = await fetch(`${base}/en/dreps/list?s=directory-state-slow`);
  const reader = streamed.body.getReader();
  let firstPaint = '';
  while (!(
    firstPaint.includes('>Loading DReps…</p>') &&
    firstPaint.includes('data-directory-frame') &&
    firstPaint.includes('type="search"') &&
    firstPaint.includes('data-directory-loader-row="table"')
  )) {
    const chunk = await reader.read();
    assert.ok(
      !chunk.done,
      'loading HTML arrives before the slow list response',
    );
    firstPaint += new TextDecoder().decode(chunk.value);
  }
  assert.equal(streamed.status, 200);
  const early = new JSDOM(firstPaint);
  const frame = early.window.document.querySelector('[data-directory-frame]');
  assert.deepEqual(
    [...frame.querySelectorAll('h1')].map((node) => node.textContent),
    ['DReps'],
  );
  assert.ok(
    frame
      .querySelector('header p')
      .textContent.includes('Delegated representatives'),
  );
  assert.equal(
    frame.querySelector('input[type="search"]').value,
    'directory-state-slow',
  );
  assert.ok(
    frame.querySelector(
      '[data-directory-slot="directory-results"] [data-directory-loader-row]',
    ),
  );
  assert.ok(!firstPaint.includes('Ada Lovelace'));
  early.window.close();
  while (!(await reader.read()).done) {}
  console.log(
    'PASS streamed first paint: title and usable discovery controls precede slow rows',
  );
  const descriptions = [];
  for (const locale of ['en', 'de']) {
    const dom = await html(`/${locale}/dreps/list`);
    const doc = dom.window.document;
    // Next streams the completed server frame alongside ancestor loading fallbacks.
    const frame = [...doc.querySelectorAll('[data-directory-frame]')].at(-1);
    assert.ok(frame, 'Directory frame is in HTML, not only a script payload');
    assert.equal(frame.querySelectorAll('h1').length, 1);
    assert.equal(frame.querySelector('h1').textContent, 'DReps');
    assert.ok(doc.body.textContent.includes('Ada Lovelace'));
    assert.ok(doc.querySelector(`a[href="/${locale}/dreps/${id}/timeline"]`));
    assert.equal(
      doc.querySelector('link[rel="canonical"]').href,
      `https://www.1694.io/${locale}/dreps/list`,
    );
    assert.ok(doc.title.includes('DReps'));
    descriptions.push(doc.querySelector('meta[name="description"]').content);
    dom.window.close();
  }
  assert.notEqual(...descriptions);
  assert.ok(descriptions[1].includes('Delegierte Vertreter'));
  outage = true;
  const failed = await html('/de/dreps/list');
  assert.ok(
    failed.window.document.body.textContent.includes(
      'Wir konnten die DReps nicht laden',
    ),
  );
  assert.ok(!failed.window.document.body.textContent.includes('Ada Lovelace'));
  failed.window.close();
  outage = false;
  const emptyDocument = await html('/en/dreps/list?s=directory-state-empty');
  assert.ok(
    emptyDocument.window.document.body.textContent.includes('No DReps match'),
  );
  assert.ok(
    !emptyDocument.window.document.body.textContent.includes(
      'We could not load the DReps',
    ),
  );
  emptyDocument.window.close();
  assert.ok(
    requests.every(({ cookie, authorization }) => !cookie && !authorization),
  );
  assert.ok(
    requests.every(
      ({ url }) =>
        url.searchParams.get('page') === '1' &&
        url.searchParams.get('sort') === 'voting_power' &&
        url.searchParams.get('order') === 'desc',
    ),
  );
  for (const [search, canonical, robots] of [
    ['', '', 'index, follow'],
    ['?page=2&utm_source=x', '?page=2', 'index, follow'],
    [
      '?s=lovelace&on_chain=inactive&include_retired=true&page=2&gclid=x',
      '?s=lovelace&on_chain=inactive&include_retired=true&page=2',
      'noindex, follow',
    ],
    // Vote sorting is only a variant when a search is present.
    ['?sort=votes&order=asc', '', 'index, follow'],
    [
      '?s=lovelace&sort=votes&order=asc',
      '?s=lovelace&sort=votes&order=asc',
      'noindex, follow',
    ],
    [
      '?s=lovelace&sort=match&order=asc',
      '?s=lovelace&sort=match&order=asc',
      'noindex, follow',
    ],
  ]) {
    const dom = await html(`/en/dreps/list${search}`);
    const doc = dom.window.document;
    assert.equal(
      doc.querySelector('link[rel="canonical"]').href,
      `https://www.1694.io/en/dreps/list${canonical}`,
    );
    assert.equal(doc.querySelector('meta[name="robots"]').content, robots);
    const frame = [...doc.querySelectorAll('[data-directory-frame]')].at(-1);
    if (search.includes('on_chain')) {
      assert.equal(
        frame.querySelector('input[type="search"]').getAttribute('value'),
        'lovelace',
      );
      assert.ok(frame.textContent.includes('Status: Inactive'));
      assert.ok(frame.textContent.includes('Filters · 2'));
    }
    // Filters and sort are buttons: only paging may add a query to a link.
    for (const link of frame.querySelectorAll('a[href]')) {
      const keys = [...new URL(link.href, base).searchParams.keys()];
      if (!search)
        assert.deepEqual(
          keys.filter((key) => key !== 'page'),
          [],
        );
    }
    dom.window.close();
  }
  const listing = await html('/en/dreps/list?s=directory-layout-fixture');
  const results = listing.window.document.querySelector('.dreps-table-wrapper');
  assert.ok(
    results,
    'completed directory rows are in the streamed server HTML',
  );
  for (const row of responsiveRows) {
    assert.equal(
      results.querySelectorAll(`a[href="/en/dreps/${row.view}/timeline"]`)
        .length,
      2,
      'table and card have stable public anchors in server HTML',
    );
  }
  assert.equal(results.querySelectorAll('a[href*="/dreps/id/"]').length, 0);
  for (const option of results.querySelectorAll(
    '[data-testid*="drep_always_"]',
  )) {
    assert.ok(option.textContent.includes('Automatic option'));
    assert.ok(
      option.textContent.includes('Not a person: a fixed vote on every action'),
    );
    assert.equal(option.querySelectorAll('button').length, 0);
  }
  listing.window.close();
  console.log(
    'PASS script-stripped public GET: English/German names, profile links, metadata, honest outage, and canonical/robots per list variant with its state in the HTML',
  );
  slowUnfiltered = true;
  const result = await require('cypress').run(
    captureOptions(
      'directory',
      {
        configFile: 'cypress.directory.config.ts',
        browser: process.env.CYPRESS_BROWSER || 'electron',
        ...(process.env.DIRECTORY_SPEC
          ? { spec: process.env.DIRECTORY_SPEC }
          : {}),
        config: { baseUrl: base, video: false, retries: 0 },
        expose: { backendUrl: env.NEXT_PUBLIC_BASE_URL_API },
      },
      env.NEXT_PUBLIC_BASE_URL_API,
    ),
  );
  if (
    result.status === 'failed' ||
    result.totalFailed > 0 ||
    result.totalTests === 0
  )
    throw new Error('Directory browser suite failed');
} finally {
  process.removeListener('exit', stop);
  stop();
}
