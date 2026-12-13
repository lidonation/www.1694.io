import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cipSourceSnapshot } from '../../ci/browser-archive.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createServer as tcpServer } from 'node:net';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
const require = createRequire(import.meta.url);
console.log(
  JSON.stringify({
    buildSha: execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
    }).trim(),
    sourceDirty: !!execFileSync('git', ['status', '--porcelain'], {
      encoding: 'utf8',
    }).trim(),
    deploymentSha: null,
    method: 'local production fixture',
  }),
);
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
let deleted = false;
let failures = 0;
let deletes = 0;
const reactions = { like: 1, thumbsup: 2, thumbsdown: 0, rocket: 3 };
const cards = [7, 6, 5].map((id) => ({
  id,
  title: id === 7 ? 'Treasury' : `Note ${id}`,
  excerpt: 'A governance note.',
  sharing: { 7: 'everyone', 6: 'delegators', 5: 'myself' }[id],
  createdAt: '2026-11-20T00:00:00.000Z',
  editedAt: null,
  tags: [],
  fileCount: 0,
  linkCount: 0,
  reactions,
  responseCount: id === 7 ? 8 : 0,
}));
const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') return res.end();
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  if (pathname.endsWith('/__note-delete-reset')) {
    deleted = false;
    deletes = 0;
    failures = Number(searchParams.get('failures') || 0);
    return res.end('{}');
  }
  if (pathname.endsWith('/__note-delete-state'))
    return res.end(JSON.stringify({ deleted, deletes }));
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
  if (pathname.endsWith('/notes/drep/7')) {
    const owner = req.headers['x-note-delete-reader'] === 'owner';
    const available = cards.filter(
      (n) => !(deleted && n.id === 7) && (owner || n.sharing === 'everyone'),
    );
    const total = available.length;
    const sharing = searchParams.getAll('sharing');
    const notes =
      owner && sharing.length
        ? available.filter((n) => sharing.includes(n.sharing))
        : available;
    return res.end(
      JSON.stringify({
        notes,
        total,
        filteredTotal: notes.length,
        nextCursor: null,
        reader: owner ? 'owner' : 'anonymous',
        sharingCounts: owner
          ? { everyone: Number(!deleted), delegators: 1, myself: 1 }
          : null,
        numbers: {
          total,
          months: ['06', '07', '08', '09', '10', '11'].map((m) => ({
            month: `2026-${m}`,
            count: m === '11' ? total : 0,
          })),
          reactions,
          reactionCount: deleted ? 12 : 18,
          responseCount: deleted ? 0 : 8,
          notesWithResponses: deleted ? 0 : 1,
          averageResponses: deleted ? 0 : 8 / 3,
          tags: [],
        },
      }),
    );
  }
  if (pathname.endsWith('/notes/7') && req.method === 'DELETE') {
    deletes++;
    if (failures-- > 0) {
      res.statusCode = 503;
      return res.end('{}');
    }
    deleted = true;
    res.statusCode = 204;
    return res.end();
  }
  if (pathname.endsWith('/notes/7/single') && !deleted)
    return res.end(
      JSON.stringify({
        id: 7,
        author: { drepId: 7, voterId: id },
        title: 'Treasury',
        content: 'A governance note with responses.',
        createdAt: '2026-11-20T00:00:00.000Z',
        editedAt: null,
        visibility: 'everyone',
        tag: [],
        links: [],
        uploads: [],
        version: 3,
        publishedAt: '2026-11-20T00:00:00.000Z',
        comments: Array.from({ length: 8 }, (_, id) => ({
          id: id + 1,
          comments: [],
        })),
      }),
    );
  if (pathname.endsWith('/comments/7/note'))
    return res.end(
      JSON.stringify({
        comments: [],
        total: deleted ? 0 : 8,
        nextOffset: null,
      }),
    );
  if (pathname.endsWith('/reactions/7/note')) return res.end('[]');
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
const stopBuild = () => build.kill('SIGTERM');
process.once('SIGTERM', stopBuild);
const [buildCode] = await once(build, 'exit');
process.removeListener('SIGTERM', stopBuild);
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
      specPattern: 'cypress/e2e/Notes/deleteNote.cy.ts',
      retries: 0,
      video: false,
    },
  });
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Note browser checks failed');
  console.log(
    'Delete-note production fixture/browser checks passed; no deployed API or real wallet was used.',
  );
} finally {
  process.removeListener('exit', stop);
  stop();
  await rm(sourceCache, { recursive: true, force: true });
}
