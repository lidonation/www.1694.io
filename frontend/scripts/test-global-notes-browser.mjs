import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as tcpServer } from 'node:net';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
const require = createRequire(import.meta.url);
const release = process.env.GLOBAL_NOTES_RELEASE === '1';
function git(...args) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}
const status = git('status', '--porcelain', '--untracked-files=normal');
console.log(
  JSON.stringify({
    kind: 'global-notes-source',
    revision: git('rev-parse', 'HEAD'),
    sourceDirty: status === null ? null : Boolean(status),
    mode: release ? 'production' : 'development',
    node: process.version,
    deployed: false,
  }),
);
const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const requests = [];
let mode = 'public';
const notes = Array.from({ length: 10 }, (_, index) => ({
  id: 30 - index,
  title: index === 0 ? 'Public governance note' : `Public note ${30 - index}`,
  excerpt:
    index === 0
      ? 'A public excerpt for readers without a wallet.'
      : `${'Long content '.repeat(30)}${'x'.repeat(150)}`,
  createdAt: '2026-10-03T00:00:00.000Z',
  publishedAt: '2026-10-03T00:00:00.000Z',
  updatedAt: '2026-10-03T00:00:00.000Z',
  editedAt: null,
  sharing: 'everyone',
  tags: index === 0 ? [] : ['governance'.repeat(12), 'Budget'],
  fileCount: index === 0 ? 0 : 1,
  linkCount: 0,
  reactions: { like: 1, thumbsup: 2, thumbsdown: 0, rocket: 0 },
  responseCount: index,
  author: {
    drepId: 7,
    voterId: id,
    displayName:
      ['Ada Lovelace', ''][index] ??
      'A very long author name that wraps rather than overflowing the card',
    imageUrl: null,
  },
  viewerReactions: [],
}));
function data(page = 1) {
  if (mode === 'empty')
    return {
      notes: [],
      total: 0,
      page,
      pageSize: 10,
      totalPages: 0,
      hasMore: false,
      nextCursor: null,
      delegationCheckFailed: false,
      readerScope: 'a'.repeat(64),
    };
  const unsafe = mode === 'unsafe';
  const summaries = unsafe
    ? notes.map((note, index) =>
        index === 0
          ? { ...note, title: 'RESTRICTED_TITLE_SENTINEL', sharing: 'myself' }
          : note,
      )
    : notes.map((note) => ({
        ...note,
        id: note.id - (page - 1) * 10,
        title:
          page === 1 ? note.title : `Older note ${note.id - (page - 1) * 10}`,
      }));
  return {
    notes: summaries,
    total: unsafe ? 9876543 : 20,
    page,
    pageSize: 10,
    totalPages: unsafe ? 987655 : 2,
    hasMore: page < 2,
    nextCursor: page < 2 ? '21' : null,
    delegationCheckFailed: false,
    readerScope: 'a'.repeat(64),
  };
}
const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') return res.end();
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__global-notes-fixture') {
    mode = url.searchParams.get('mode') || 'public';
    return res.end('{}');
  }
  requests.push({
    path: url.pathname,
    query: url.search,
    cookie: req.headers.cookie,
  });
  if (url.pathname === '/api/notes/all') {
    const page = Number(url.searchParams.get('page'));
    assert.ok([1, 2].includes(page));
    if (mode === 'error') {
      res.statusCode = 503;
      return res.end('{}');
    }
    return res.end(JSON.stringify(data(page)));
  }
  if (url.pathname === '/api/notes/drep/7')
    return res.end(
      JSON.stringify({
        notes,
        total: 20,
        filteredTotal: 20,
        nextCursor: '21',
        reader: 'anonymous',
        numbers: null,
      }),
    );
  if (url.pathname.endsWith('/voter'))
    return res.end(
      JSON.stringify({
        view: id,
        drep_id: 7,
        drep_name: 'Ada Lovelace',
        type: 'drep',
        active: true,
      }),
    );
  if (/\/notes\/\d+\/single$/.test(url.pathname))
    return res.end(
      JSON.stringify({
        id: Number(url.pathname.split('/').at(-2)),
        author: { drepId: 7, voterId: id },
        title: 'Public governance note',
        content: 'Full readable note body.',
        createdAt: notes[0].createdAt,
        editedAt: null,
        visibility: 'everyone',
        tag: [],
        links: [],
        uploads: [],
      }),
    );
  if (url.pathname.endsWith('/epochs/latest/parameters'))
    return res.end(JSON.stringify({ epoch: 594 }));
  if (url.pathname.endsWith('/misc/epochs/first'))
    return res.end(JSON.stringify({ no: 0, start_time: 1506203091 }));
  res.statusCode = url.pathname.endsWith('/auth/session') ? 401 : 404;
  res.end('{}');
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const listener = tcpServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const appEnv = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_BASE_URL_API: `http://127.0.0.1:${api.address().port}/api`,
  NEXT_PUBLIC_NETWORK_ID: '0',
  NEXT_PUBLIC_NETWORK_MODE: 'preview',
};
if (release) {
  try {
    const build = spawn(
      process.execPath,
      [require.resolve('next/dist/bin/next'), 'build', '--webpack'],
      { env: appEnv, stdio: 'inherit' },
    );
    const [code] = await once(build, 'exit');
    assert.equal(
      code,
      0,
      'Release checks require a successful production build',
    );
    cpSync('public', '.next/standalone/public', { recursive: true });
    cpSync('.next/static', '.next/standalone/.next/static', {
      recursive: true,
    });
  } catch (error) {
    api.closeAllConnections();
    api.close();
    throw error;
  }
}
const server = spawn(
  process.execPath,
  release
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
    env: { ...appEnv, HOSTNAME: '127.0.0.1', PORT: String(port) },
    stdio: ['ignore', 'inherit', 'inherit'],
  },
);
const base = `http://localhost:${port}`;
const stop = () => {
  server.kill('SIGTERM');
  api.closeAllConnections();
  api.close();
};
process.once('exit', stop);
try {
  let ready = false;
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('Next exited');
    try {
      const r = await fetch(`${base}/api/healthz`, {
        signal: AbortSignal.timeout(3000),
      });
      await r.body?.cancel();
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await delay(500);
  }
  assert.ok(ready, 'Next must become ready');
  const { JSDOM } = require('jsdom');
  for (const locale of ['en', 'de', 'ja', 'sw', 'vi', 'zh']) {
    const response = await fetch(`${base}/${locale}/dreps/notes`, {
      headers: { Cookie: 'private-test=must-not-be-forwarded' },
      signal: AbortSignal.timeout(120000),
    });
    assert.equal(response.status, 200);
    const raw = await response.text();
    const dom = new JSDOM(raw);
    const doc = dom.window.document;
    const messages = require(`../messages/${locale}.json`).globalNotes;
    assert.equal(doc.documentElement.lang, locale);
    assert.ok(doc.title.startsWith(messages.title));
    assert.equal(
      doc.querySelector('meta[name="description"]')?.getAttribute('content'),
      messages.lead,
    );
    assert.equal(doc.querySelectorAll('[data-global-notes] h1').length, 1);
    const cards = doc.querySelectorAll('[data-global-notes] article').length;
    assert.equal(cards, 10);
    assert.match(doc.body.textContent, /Public governance note/);
    assert.match(doc.body.textContent, /A public excerpt/);
    assert.match(doc.body.textContent, /Ada Lovelace/);
    assert.equal(
      doc.querySelector('[data-global-notes] time')?.getAttribute('datetime'),
      notes[0].publishedAt,
    );
    assert.equal(
      doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      `https://www.1694.io/${locale}/dreps/notes`,
    );
    assert.equal(doc.querySelectorAll('[data-profile-frame]').length, 0);
    assert.equal(
      doc.querySelector('[data-global-notes] article a')?.getAttribute('href'),
      `/${locale}/dreps/${id}/notes`,
    );
    console.log(
      JSON.stringify({
        kind: 'global-notes-raw-html',
        locale,
        status: response.status,
        cards,
        robots:
          doc.querySelector('meta[name="robots"]')?.getAttribute('content') ??
          null,
      }),
    );
    dom.window.close();
  }
  for (const page of ['2', '99999999999999999999']) {
    const html = await (
      await fetch(`${base}/en/dreps/notes?page=${page}`)
    ).text();
    const dom = new JSDOM(html);
    assert.equal(
      dom.window.document.querySelectorAll('[data-global-notes] article')
        .length,
      20,
    );
    assert.equal(
      dom.window.document
        .querySelector('link[rel="canonical"]')
        ?.getAttribute('href'),
      'https://www.1694.io/en/dreps/notes',
    );
    dom.window.close();
  }
  mode = 'unsafe';
  const unsafe = await (await fetch(`${base}/en/dreps/notes`)).text();
  assert.doesNotMatch(unsafe, /RESTRICTED_TITLE_SENTINEL|9876543/);
  assert.ok(
    requests
      .filter(({ path }) => path === '/api/notes/all')
      .every(({ cookie }) => !cookie),
  );
  assert.ok(!requests.some(({ path }) => /\/figures$|\/stats$/.test(path)));
  mode = 'public';
  const result = await require('cypress').run({
    browser: process.env.CYPRESS_BROWSER ?? 'electron',
    configFile: release
      ? 'cypress.global-notes-release.config.ts'
      : 'cypress.dev.config.ts',
    config: {
      baseUrl: base,
      specPattern:
        process.env.GLOBAL_NOTES_BROWSER_SPEC ||
        (release
          ? [
              'cypress/fixturesBrowser/globalNotes.cy.ts',
              'cypress/e2e/Notes/globalNotes.cy.ts',
              'cypress/fixturesBrowser/globalNotesRelease.cy.ts',
            ]
          : [
              'cypress/fixturesBrowser/globalNotes.cy.ts',
              'cypress/e2e/Notes/globalNotes.cy.ts',
            ]),
    },
    expose: { globalNotesApi: `http://127.0.0.1:${api.address().port}` },
  });
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Global Notes browser checks failed');
  console.log(
    `Global Notes mode: ${release ? 'production build' : 'development'}`,
  );
  console.log(
    'Global Notes public HTML, metadata, six locales and browser checks passed.',
  );
} finally {
  process.removeListener('exit', stop);
  stop();
}
