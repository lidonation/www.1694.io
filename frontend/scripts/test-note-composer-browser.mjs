import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cipSourceSnapshot } from '../../ci/browser-archive.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createServer as tcpServer } from 'node:net';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
const require = createRequire(import.meta.url);
const { bech32 } = require('bech32');
const id = bech32.encode('drep', bech32.toWords(new Uint8Array(28).fill(1)));
const sourceCache = await mkdtemp(join(tmpdir(), 'note-composer-'));
await writeFile(
  join(sourceCache, 'last-good.json'),
  JSON.stringify(
    cipSourceSnapshot(
      await readFile(
        new URL('../src/tests/fixtures/cip1694.md', import.meta.url),
        'utf8',
      ),
    ),
  ),
);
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
  if (note === '7')
    return res.end(
      JSON.stringify({
        id: Number(note),
        author: { drepId: 7, voterId: id },
        title: 'Sample title',
        content: 'This is a new note.',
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
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: '1',
  CIP1694_CACHE_DIR: sourceCache,
  NEXT_PUBLIC_BASE_URL_API: `http://127.0.0.1:${api.address().port}/api`,
  CYPRESS_BACKEND_URL: `http://127.0.0.1:${api.address().port}/api`,
  NEXT_PUBLIC_NETWORK_ID: '0',
  NEXT_PUBLIC_NETWORK_MODE: 'preview',
};
const build = spawn('pnpm', ['build'], { env, stdio: 'inherit' });
const [buildCode] = await once(build, 'exit');
if (buildCode !== 0) {
  api.close();
  await rm(sourceCache, { recursive: true, force: true });
  throw new Error('Production build failed');
}
const server = spawn(
  process.execPath,
  [
    require.resolve('next/dist/bin/next'),
    'start',
    '--hostname',
    '127.0.0.1',
    '--port',
    String(port),
  ],
  {
    env,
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
  const result = await require('cypress').run({
    browser: process.env.CYPRESS_BROWSER ?? 'electron',
    configFile: 'cypress.config.ts',
    expose: { backendUrl: env.CYPRESS_BACKEND_URL },
    config: {
      baseUrl: base,
      specPattern: 'cypress/e2e/NewNote/newNote.cy.ts',
      retries: 0,
      video: false,
    },
  });
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Note browser checks failed');
  console.log(
    'Write-note production fixture/browser checks passed; no deployed API or real wallet was used.',
  );
} finally {
  process.removeListener('exit', stop);
  stop();
  await rm(sourceCache, { recursive: true, force: true });
}
