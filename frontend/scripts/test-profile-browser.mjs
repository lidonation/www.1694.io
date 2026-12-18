import { captureOptions } from './weblate/browser-options.mjs';
import assert from 'node:assert/strict';
import { verifyProfileKeyboard } from './profile-keyboard.mjs';
import { cpSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const down = 'drep1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqua9udh';
const mismatch = 'drep1qszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgvg8kth';
const option = 'drep_always_abstain';
// The API is asked by the CIP-105 form of an ID.
const records = {
  drep1jnmmkfwpta0yuwjchw0gu6csh75vy62088egy9n67d0zc7sn83m: {
    view: id,
    drep_id: 7,
    drep_name: 'Ada Lovelace',
    type: 'drep',
    active: true,
    retired: false,
    chain_id: 'ab'.repeat(28),
    voting_power: '312400000',
    live_stake: '316310000',
    delegation_vote_count: '12481',
    profile_metrics: {
      current_epoch: 600,
      total_voting_power: 10000000000,
      total_delegators: 1000000,
      previous_epoch: { epoch: 599, voting_power: 311090000 },
      treasury: {
        totals: {
          yes: { amount_lovelace: '7000000', count: 2 },
          no: { amount_lovelace: '2000000', count: 1 },
          abstained_or_not_voted: { amount_lovelace: '1000000', count: 1 },
        },
        reason: null,
      },
    },
    metadata_url: 'https://example.org/metadata.json',
    metadata: {
      json_metadata: {
        body: {
          givenName: 'Ada Lovelace',
          bio: 'Published biography visible without JavaScript.',
          objectives: 'Open governance',
          references: [{ label: 'Website', uri: 'https://example.org/ada' }],
        },
      },
    },
  },
  [option]: { view: option, type: 'voting_option', active: true },
};
const requests = [];
let notesState = 'normal';
const api = createHttpServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Content-Type', 'application/json');
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.statusCode = 204;
    return res.end();
  }
  if (pathname === '/api/dreps') {
    const data = [
      { view: id, given_name: 'Ada Lovelace', type: 'drep', active: true },
      {
        view: 'drep1ygpsxqcrqvpsxqcrqvpsxqcrqvpsxqcrqvpsxqcrqvpsxqcdzrvzl',
        given_name: null,
        type: 'drep',
        active: true,
      },
    ];
    return res.end(
      JSON.stringify({
        data,
        totalItems: data.length,
        totalPages: 1,
        currentPage: 1,
        epoch: 600,
        updatedAt: new Date().toISOString(),
      }),
    );
  }
  requests.push({
    pathname,
    cookie: req.headers.cookie,
    authorization: req.headers.authorization,
    browser: Boolean(req.headers.origin),
  });
  const voter = pathname.match(/^\/api\/dreps\/([^/]+)\/voter$/)?.[1];
  if (voter === mismatch) return res.end(JSON.stringify({ view: id }));
  if (voter && records[voter]) {
    let record = records[voter];
    if (notesState === 'long' && record.metadata)
      record = {
        ...record,
        metadata: {
          json_metadata: {
            body: {
              ...record.metadata.json_metadata.body,
              givenName:
                'Ada Lovelace and the international governance research group '.repeat(
                  5,
                ),
            },
          },
        },
      };
    return res.end(JSON.stringify(record));
  }
  if (pathname === '/api/__notes-state') {
    notesState = searchParams.get('state') || 'normal';
    return res.end('{}');
  }
  if (pathname === '/api/notes/drep/7') {
    if (notesState === 'failed') {
      res.statusCode = 503;
      return res.end('{}');
    }
    const delegated = req.headers.cookie?.includes('notesFixture=delegator');
    let total = delegated ? 24 : 23;
    if (notesState === 'empty') total = 0;
    if (notesState === 'long') total = 1284;
    const cursor = Number(searchParams.get('cursor') ?? total + 1);
    const reactions = { like: 1, thumbsup: 2, thumbsdown: 0, rocket: 3 };
    const date = '2026-11-05T00:00:00.000Z';
    const notes = Array.from(
      { length: Math.min(10, cursor - 1) },
      (_, index) => {
        const noteId = cursor - index - 1;
        let title = `Public note ${noteId}`;
        if (noteId === 24) title = 'Delegator-only fixture title';
        if (notesState === 'long')
          title = 'A long governance title '.repeat(30);
        return {
          id: noteId,
          title,
          excerpt: 'This excerpt is published and readable without JavaScript.',
          createdAt: date,
          editedAt: null,
          sharing: noteId === 24 ? 'delegators' : 'everyone',
          tags: ['governance'],
          fileCount: 0,
          linkCount: 0,
          reactions,
          responseCount: 0,
        };
      },
    );
    const last = notes.at(-1)?.id;
    return res.end(
      JSON.stringify({
        notes,
        nextCursor: last > 1 ? String(last) : null,
        reader: delegated ? 'delegator' : 'anonymous',
        filteredTotal: total,
        numbers:
          notesState === 'figures-failed'
            ? null
            : {
                total,
                months: ['06', '07', '08', '09', '10', '11'].map((month) => ({
                  month: `2026-${month}`,
                  count: month === '11' ? total : 0,
                })),
                reactions: {
                  like: notesState === 'long' ? 123456 : total,
                  thumbsup: 2 * total,
                  thumbsdown: 0,
                  rocket: 3 * total,
                },
                reactionCount:
                  notesState === 'long' ? 123456 + 5 * total : 6 * total,
                responseCount: notesState === 'long' ? 1539 : 0,
                averageResponses: notesState === 'long' ? 1.2 : 0,
                notesWithResponses: notesState === 'long' ? 1197 : 0,
                tags: [
                  {
                    tag:
                      notesState === 'long'
                        ? 'governance'.repeat(30)
                        : 'governance',
                    count: total,
                  },
                ],
              },
      }),
    );
  }
  const participation = pathname.match(
    /^\/api\/dreps\/([^/]+)\/governance-participation$/,
  )?.[1];
  if (participation && records[participation] && participation !== option)
    return res.end(
      JSON.stringify({
        participation: 41,
        total_actions: 46,
        non_participation: 5,
        rate: 89.1304347826,
        reason: null,
        window: { kind: 'since_registration', registration_epoch: 500 },
      }),
    );
  res.statusCode = 404;
  if (voter === down) res.statusCode = 503;
  if (pathname === '/api/auth/session') res.statusCode = 401;
  res.end('{}');
});
// A reused build has the fixture API address baked in, so it needs a fixed port.
if (
  process.env.PROFILE_BROWSER_REUSE_BUILD &&
  !process.env.PROFILE_BROWSER_API_PORT
)
  throw new Error(
    'PROFILE_BROWSER_REUSE_BUILD needs the PROFILE_BROWSER_API_PORT the build used',
  );
api.listen(Number(process.env.PROFILE_BROWSER_API_PORT || 0), '127.0.0.1');
await once(api, 'listening');
const listener = createServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
// Next names a loopback host `localhost` in a rewrite, so the app is asked by
// that name: a different host would make the rewrite an external one.
const base = `http://localhost:${port}`;
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_BASE_URL_API: `http://127.0.0.1:${api.address().port}/api`,
  NEXT_PUBLIC_NETWORK_ID: '0',
  NEXT_PUBLIC_NETWORK_MODE: 'preview',
  NEXT_PUBLIC_IPFS_GATEWAY:
    process.env.NEXT_PUBLIC_IPFS_GATEWAY || 'https://ipfs.example.invalid',
};
if (!process.env.PROFILE_BROWSER_REUSE_BUILD) {
  const build = spawn('pnpm', ['build'], { stdio: 'inherit', env });
  const [buildCode] = await once(build, 'exit');
  if (buildCode !== 0) {
    api.close();
    throw new Error('Production build failed');
  }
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

// A crawler's GET: no scripts run, so only the server's HTML is read.
async function page(path, agent = 'Google-InspectionTool', cookie) {
  const response = await fetch(`${base}${path}`, {
    signal: AbortSignal.timeout(60000),
    headers: { 'User-Agent': agent, ...(cookie ? { Cookie: cookie } : {}) },
    redirect: 'manual',
  });
  const html = await response.text();
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  doc.querySelectorAll('script').forEach((node) => node.remove());
  return {
    status: response.status,
    location: response.headers.get('location'),
    cacheControl: response.headers.get('cache-control'),
    doc,
    html,
    title: doc.title,
    canonical: doc.querySelector('link[rel="canonical"]')?.href,
    robots: doc.querySelector('meta[name="robots"]')?.content ?? '',
    links: [...doc.querySelectorAll('nav[data-profile-nav] a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
      a.getAttribute('aria-current'),
    ]),
    close: () => dom.window.close(),
  };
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

  const tabs = [
    ['', 'Profile'],
    ['/timeline', 'Timeline'],
    ['/votes', 'Votes'],
    ['/delegators', 'Delegators'],
    ['/notes', 'Notes'],
  ];
  for (const [segment, name] of tabs) {
    const path = `/en/dreps/${id}${segment}`;
    const result = await page(path);
    assert.equal(result.status, 200, path);
    assert.equal(result.title, `Ada Lovelace – ${name} | 1694.io`);
    assert.equal(result.canonical, `https://www.1694.io${path}`);
    assert.ok(!result.robots.includes('noindex'), path);
    // The route's streaming fallback has its own h1 until the frame replaces it.
    const headings = [...result.doc.querySelectorAll('h1')].filter(
      (h1) =>
        !h1.closest('[data-system-page="loading"], [data-route-skeleton]'),
    );
    assert.deepEqual(
      headings.map((h1) => h1.textContent),
      ['Ada Lovelace'],
      `${path} has the name as its only h1 in the server HTML`,
    );
    const section = result.doc.querySelector('h2#profile-section-title');
    assert.equal(section?.textContent, name);
    assert.ok(section.classList.contains('sr-only'));
    assert.deepEqual(
      result.links,
      tabs.map(([tab, label]) => [
        label,
        `/en/dreps/${id}${tab}`,
        label === name ? 'page' : null,
      ]),
    );
    assert.equal(
      result.doc.querySelector(
        '[data-ownership-state="owner-unclaimed"],[data-ownership-state="owner-claimed"]',
      ),
      null,
      'no asserted ownership in public server HTML',
    );
    assert.equal(
      result.doc.querySelector('a[href*="/workflow/profile/update"]'),
      null,
      'no owner edit action in public server HTML',
    );
    if (!segment) {
      assert.ok(
        result.doc.body.textContent.includes(
          'Published biography visible without JavaScript.',
        ),
      );
      assert.ok(
        result.doc.body.textContent.includes(
          'IDs, status and figures come from the chain.',
        ),
      );
      assert.ok(
        result.doc
          .querySelector('meta[name="description"]')
          .content.includes('Published biography'),
      );
      assert.equal(
        result.doc.querySelector('[data-profile-kind] input'),
        null,
        'no editor in public HTML',
      );
    }
    result.close();
  }

  const german = await page(`/de/dreps/${id}/votes`);
  assert.equal(german.title, 'Ada Lovelace – Abstimmungen | 1694.io');
  assert.equal(german.links[4][1], `/de/dreps/${id}/notes`);
  german.close();

  const sorted = await page(`/en/dreps/${id}/delegators?page=2&sort=power`);
  assert.equal(
    sorted.canonical,
    `https://www.1694.io/en/dreps/${id}/delegators`,
  );
  sorted.close();

  for (const agent of ['Google-InspectionTool', 'Mozilla/5.0 Chrome/140']) {
    for (const [segment] of tabs) {
      const unknown = await page(`/en/dreps/drep1unknown${segment}`, agent);
      assert.equal(unknown.status, 404, `unknown DRep${segment} for ${agent}`);
      assert.equal(unknown.cacheControl, 'private, no-store');
      assert.ok(unknown.robots.includes('noindex'));
      // The static 404 shell is filled in by the browser; Cypress reads the page.
      assert.equal(unknown.title, 'No DRep with this ID | 1694.io');
      assert.equal(unknown.doc.querySelector('[data-profile-frame]'), null);
      unknown.close();
    }
  }

  // An upstream outage allows client recovery; a different credential must not.
  const retryable = await page(`/en/dreps/${down}`);
  assert.equal(retryable.status, 200);
  assert.ok(!retryable.doc.body.textContent.includes('No DRep with this ID'));
  retryable.close();

  const failed = await page(`/en/dreps/${mismatch}`);
  assert.equal(failed.status, 503, 'a failed lookup is not a 404');
  assert.ok(failed.robots.includes('noindex'));
  assert.ok(!failed.doc.body.textContent.includes('No DRep with this ID'));
  failed.close();

  for (const tab of ['votes', 'notes']) {
    const moved = await page(`/en/dreps/${option}/${tab}`);
    assert.equal(moved.status, 307);
    assert.equal(new URL(moved.location, base).pathname, `/en/dreps/${option}`);
    moved.close();
  }
  const automatic = await page(`/en/dreps/${option}/timeline`);
  assert.equal(automatic.status, 200);
  assert.equal(
    automatic.doc.querySelector('[data-profile-frame] h1').textContent,
    'Always Abstain',
  );
  assert.deepEqual(
    automatic.links.map(([label, href]) => [label, href]),
    [
      ['Profile', `/en/dreps/${option}`],
      ['Timeline', `/en/dreps/${option}/timeline`],
      ['Delegators', `/en/dreps/${option}/delegators`],
    ],
  );
  automatic.close();

  const notesPath = `/en/dreps/${id}/notes`;
  for (const cookie of [undefined, 'notesFixture=delegator']) {
    const notes = await page(
      `${notesPath}?page=2`,
      'Google-InspectionTool',
      cookie,
    );
    assert.equal(notes.canonical, `https://www.1694.io${notesPath}`);
    assert.equal(
      notes.doc.querySelectorAll('article[id^="note-card-"]').length,
      20,
    );
    assert.equal(
      notes.doc.querySelector('a[href$="notes?page=3"]')?.textContent.trim(),
      'Show older notes',
    );
    assert.ok(
      notes.doc.body.textContent.includes(
        'This excerpt is published and readable without JavaScript.',
      ),
    );
    assert.ok(!notes.html.includes('Delegator-only fixture title'));
    assert.ok(!notes.doc.body.textContent.includes('of 24'));
    notes.close();
  }
  assert.ok(
    requests
      .filter(({ browser }) => !browser)
      .every(({ cookie, authorization }) => !cookie && !authorization),
    'the server reads the public record without credentials',
  );
  console.log(
    'PASS direct GET of every profile tab: status, title, canonical, robots, one h1, the links, the automatic option and the unknown DRep',
  );
  const result = await require('cypress').run(
    captureOptions(
      'profile',
      {
        configFile: 'cypress.profile.config.ts',
        ...(process.env.PROFILE_BROWSER_SPEC
          ? { spec: process.env.PROFILE_BROWSER_SPEC }
          : {}),
        browser: process.env.CYPRESS_BROWSER || 'electron',
        expose: { backendUrl: env.NEXT_PUBLIC_BASE_URL_API },
        config: { baseUrl: base, video: false, retries: 0 },
      },
      env.NEXT_PUBLIC_BASE_URL_API,
    ),
  );
  if (
    result.status === 'failed' ||
    result.totalFailed > 0 ||
    result.totalTests === 0
  )
    throw new Error('Profile browser suite failed');
  await verifyProfileKeyboard(base, id);
} finally {
  process.removeListener('exit', stop);
  stop();
}
