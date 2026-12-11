import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  cpSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
  readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const root = mkdtempSync(join(tmpdir(), 'metadata-browser-'));
const origin = (process.env.SITE_ORIGIN ?? 'https://www.1694.io').replace(
  /\/$/,
  '',
);
const base = 'http://127.0.0.1:19451';
const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  if (new URL(req.url, base).pathname === '/api/dreps') {
    const fixture = JSON.parse(
      readFileSync('cypress/fixtures/directoryAcceptance.json', 'utf8'),
    );
    res.end(
      JSON.stringify({
        ...fixture,
        currentPage: 3,
        totalPages: 6,
        updatedAt: new Date().toISOString(),
        epoch: 594,
        chainEpoch: 594,
      }),
    );
  } else {
    res.statusCode = req.url.includes('/auth/session') ? 401 : 503;
    res.end('{}');
  }
});
const children = [];
let socket;
try {
  api.listen(19450, '127.0.0.1');
  await once(api, 'listening');
  writeFileSync(
    join(root, 'last-good.json'),
    JSON.stringify({
      markdown:
        '# Abstract\n\nOriginal English governance document.\n\n## Specification\n\nGovernance roles.',
      title: 'A First Step Towards On-Chain Decentralized Governance',
      status: 'Active',
      created: '2022-11-18',
      commit: 'a'.repeat(40),
      changedAt: '2026-01-01T00:00:00Z',
      fetchedAt: new Date().toISOString(),
    }),
  );
  cpSync('public', '.next/standalone/public', { recursive: true });
  cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
  children.push(
    spawn(process.execPath, ['.next/standalone/server.js'], {
      env: {
        ...process.env,
        HOSTNAME: '127.0.0.1',
        PORT: '19451',
        NEXT_PUBLIC_BASE_URL_API: 'http://127.0.0.1:19450/api',
        CIP1694_CACHE_DIR: root,
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    }),
  );
  children.push(
    spawn(
      process.env.CHROME_BIN ?? 'chromium',
      [
        '--headless',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--remote-debugging-port=19452',
        `--user-data-dir=${join(root, 'chrome')}`,
        'about:blank',
      ],
      { stdio: 'ignore' },
    ),
  );
  // A missing binary emits 'error' asynchronously; reject here so `finally`
  // still stops the other child and removes the temporary cache.
  const spawnFailure = new Promise((_, reject) => {
    for (const child of children) child.once('error', reject);
  });
  spawnFailure.catch(() => {});
  async function ready(url) {
    for (let i = 0; i < 120; i++) {
      try {
        const r = await fetch(url);
        if (r.ok) return;
      } catch {}
      await delay(250);
    }
    throw new Error(`Not ready: ${url}`);
  }
  await Promise.race([ready(`${base}/api/healthz`), spawnFailure]);
  await Promise.race([
    ready('http://127.0.0.1:19452/json/version'),
    spawnFailure,
  ]);
  const target = await (
    await fetch('http://127.0.0.1:19452/json/new?about:blank', {
      method: 'PUT',
    })
  ).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await once(socket, 'open');
  let id = 0;
  const pending = new Map();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
    else entry.resolve(message.result);
  });
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  await call('Page.enable');
  await call('Runtime.enable');
  function readMetadata(document) {
    return {
      title: [...document.querySelectorAll('title')]
        .filter((n) => !n.closest('svg'))
        .map((n) => n.textContent),
      description: [
        ...document.querySelectorAll('meta[name="description"]'),
      ].map((n) => n.content),
      canonical: [...document.querySelectorAll('link[rel="canonical"]')].map(
        (n) => n.href,
      ),
      languages: [
        ...document.querySelectorAll('link[rel="alternate"][hreflang]'),
      ]
        .map((n) => [n.hreflang, n.href])
        .sort(),
      ready:
        document.readyState === 'complete' && !!document.querySelector('main'),
    };
  }
  const snapshot = `(${readMetadata.toString()})(document)`;
  const records = [];
  for (const locale of ['en', 'de']) {
    for (const path of [
      '',
      '/dreps',
      '/learn/cip-1694',
      '/dreps/list?page=3&utm_source=test',
    ]) {
      const address = `/${locale}${path}`;
      const response = await fetch(base + address);
      assert.equal(response.status, 200, address);
      const dom = new JSDOM(await response.text(), {
        url: base + address,
      });
      dom.window.document.querySelectorAll('script').forEach((n) => n.remove());
      const raw = readMetadata(dom.window.document);
      const canonical = `${origin}/${locale}${path.replace('&utm_source=test', '')}`;
      assert.deepEqual([...raw.canonical], [canonical], address);
      assert.equal(raw.title.length, 1, address);
      assert.equal(raw.description.length, 1, address);
      assert.ok(raw.title[0].endsWith(' | 1694.io'), address);
      assert.ok(raw.description[0].length > 20, address);
      assert.equal(
        raw.languages.length,
        path === '/learn/cip-1694' ? 0 : 6,
        address,
      );
      const httpAlternates = [
        ...(response.headers.get('link') ?? '').matchAll(
          /<([^>]+)>; rel="alternate"; hreflang="([^"]+)"/g,
        ),
      ]
        .map((m) => [m[2], m[1]])
        .sort();
      assert.equal(
        JSON.stringify(httpAlternates),
        JSON.stringify(raw.languages),
        address,
      );
      await call('Page.navigate', { url: base + address });
      let hydrated;
      for (let i = 0; i < 120; i++) {
        hydrated = (
          await call('Runtime.evaluate', {
            expression: snapshot,
            returnByValue: true,
          })
        ).result.value;
        if (hydrated?.ready && hydrated.canonical[0] === canonical) break;
        await delay(250);
      }
      assert.ok(hydrated?.ready, address);
      const themeLabel = JSON.parse(
        readFileSync(`messages/${locale}.json`, 'utf8'),
      ).shell.theme;
      for (let i = 0; i < 80; i++) {
        await call('Runtime.evaluate', {
          expression: `document.querySelector(${JSON.stringify(`[aria-label^="${themeLabel}:"]`)})?.click()`,
        });
        const menu = await call('Runtime.evaluate', {
          expression: `!!document.querySelector('[role="menu"] [role="menuitemradio"]')`,
          returnByValue: true,
        });
        if (menu.result.value) break;
        await delay(250);
      }
      assert.equal(
        (
          await call('Runtime.evaluate', {
            expression: `!!document.querySelector('[role="menu"] [role="menuitemradio"]')`,
            returnByValue: true,
          })
        ).result.value,
        true,
        `${address}: React menu handler hydrated`,
      );
      await call('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key: 'Escape',
        code: 'Escape',
        windowsVirtualKeyCode: 27,
      });
      hydrated = (
        await call('Runtime.evaluate', {
          expression: snapshot,
          returnByValue: true,
        })
      ).result.value;

      for (const key of ['title', 'description', 'canonical', 'languages']) {
        assert.equal(
          JSON.stringify(hydrated[key]),
          JSON.stringify(raw[key]),
          `${address}: raw/hydrated ${key}`,
        );
      }
      records.push({ address, ...hydrated });
      dom.window.close();
      console.log(`PASS raw/hydrated and HTTP alternates ${address}`);
    }
  }
  for (const address of [
    '/en/analytics',
    '/de/learn/cardano-governance-constitution',
    '/en/not-a-route',
    '/en/dreps/invalid',
  ]) {
    const response = await fetch(base + address);
    assert.ok(
      !(response.headers.get('link') ?? '').includes('hreflang'),
      address,
    );
    await response.body?.cancel();
    console.log(`PASS excluded HTTP alternates ${address}`);
  }
  console.log(
    `Verified ${records.length} production raw/hydrated pages and 4 excluded routes.`,
  );
} finally {
  socket?.close();
  for (const child of children) child.kill('SIGTERM');
  api.closeAllConnections();
  api.close();
  await Promise.all(
    children.map((child) =>
      // A child that never spawned has no pid and never emits 'exit'.
      child.pid === undefined || child.exitCode !== null
        ? Promise.resolve()
        : once(child, 'exit'),
    ),
  );
  rmSync(root, { recursive: true, force: true });
}
