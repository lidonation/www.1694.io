import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createServer as tcpServer } from 'node:net';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
const require = createRequire(import.meta.url);
const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const publicId = 'c7ecb0d1-1b14-4fc2-b1c0-411f0deafdb1';
const requests = [];
const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') return res.end();
  const { pathname } = new URL(req.url, 'http://localhost');
  requests.push({ pathname, cookie: req.headers.cookie });
  if (pathname.endsWith('/voter'))
    return res.end(
      JSON.stringify({
        view: id,
        drep_id: 7,
        drep_name: 'Ada Lovelace',
        type: 'drep',
        active: true,
      }),
    );
  if (pathname.endsWith('/epochs/latest/parameters'))
    return res.end(JSON.stringify({ epoch: 594 }));
  if (pathname.endsWith('/misc/epochs/first'))
    return res.end(JSON.stringify({ no: 0, start_time: 1506203091 }));
  const note = pathname.match(/\/notes\/(\d+)\/single$/)?.[1];
  if (note === '2')
    return res.end(
      JSON.stringify({
        status: 'for_delegators',
        author: { drepId: 7, voterId: id },
        title: 'RESTRICTED_TITLE_SENTINEL',
        content: 'RESTRICTED_BODY_SENTINEL',
      }),
    );
  if (note === '4') {
    res.statusCode = 503;
    return res.end('{}');
  }
  if (note && ['1', '5'].includes(note))
    return res.end(
      JSON.stringify({
        id: Number(note),
        author: { drepId: 7, voterId: id },
        title:
          note === '5'
            ? 'A long title that takes several lines on a phone and stays entirely readable without clipping any of the author’s words'
            : 'A public note',
        content: `## First heading\n\nOriginal text.\n\n${'x'.repeat(200)}\n\n#### Second heading\n\n- one\n  - two`,
        createdAt: '2026-11-20T00:00:00.000Z',
        editedAt: '2026-11-21T00:00:00.000Z',
        visibility: 'everyone',
        tag: ['Governance'],
        links: [{ text: 'Source document', url: 'https://example.org/report' }],
        uploads: [
          {
            id: 1,
            publicId,
            url: `/attachments/files/${publicId}`,
            mediaType: 'application/pdf',
            name: 'A very long attachment filename that needs middle truncation and its complete accessible name.pdf',
            sizeBytes: 1200000,
          },
        ],
      }),
    );
  if (pathname.includes('/attachments/files/')) {
    res.setHeader('Content-Type', 'application/pdf');
    return res.end('%PDF-1.0\n');
  }
  res.statusCode = pathname.endsWith('/auth/session') ? 401 : 404;
  res.end('{}');
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const listener = tcpServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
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
      NEXT_PUBLIC_BASE_URL_API: `http://127.0.0.1:${api.address().port}/api`,
      NEXT_PUBLIC_NETWORK_ID: '0',
      NEXT_PUBLIC_NETWORK_MODE: 'preview',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  },
);
server.stdout.on('data', (data) => process.stdout.write(data));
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
  for (const note of ['1', '2', '3', '6']) {
    const response = await fetch(`${base}/en/dreps/${id}/notes/${note}`, {
      signal: AbortSignal.timeout(120000),
    });
    assert.equal(response.status, 200);
    const raw = await response.text();
    if (note !== '1')
      assert.doesNotMatch(
        raw,
        /RESTRICTED_TITLE_SENTINEL|RESTRICTED_BODY_SENTINEL/,
      );
    const dom = new JSDOM(raw);
    const doc = dom.window.document;
    doc.querySelectorAll('script').forEach((node) => node.remove());
    assert.equal(
      doc.querySelectorAll('[data-note-detail] h1').length,
      1,
      'detail must not inherit the profile h1',
    );
    assert.equal(doc.querySelectorAll('[data-profile-frame]').length, 0);
    if (note === '1')
      assert.match(doc.body.textContent, /A public note.*Original text/s);
    else assert.equal(doc.title, 'Note | 1694.io');
    dom.window.close();
  }
  assert.ok(
    requests
      .filter(({ pathname }) => /\/single$/.test(pathname))
      .every(({ cookie }) => !cookie),
  );
  const result = await require('cypress').run({
    browser: process.env.CYPRESS_BROWSER ?? 'electron',
    configFile: 'cypress.dev.config.ts',
    config: {
      baseUrl: base,
      specPattern: [
        'cypress/e2e/Notes/note.cy.ts',
        'cypress/e2e/Notes/userMarkdown.cy.ts',
      ],
    },
    expose: { backendUrl: `http://127.0.0.1:${api.address().port}/api` },
  });
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Note browser checks failed');
  console.log('Note raw-HTML metadata/SSR and browser checks passed.');
} finally {
  process.removeListener('exit', stop);
  stop();
}
