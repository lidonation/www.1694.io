import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { withNativeChrome } from './native-chrome.mjs';

// Runs an existing production build (`pnpm build`) with real service workers:
// the offline page, the offline banner, and an update between two releases (#895).
const shots = process.env.OFFLINE_SHOTS;
const copyOf = (locale) =>
  JSON.parse(readFileSync(`messages/${locale}.json`, 'utf8'));
const json = JSON.stringify;

const probe = createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const { port } = probe.address();
await new Promise((resolve) => probe.close(resolve));
const base = `http://127.0.0.1:${port}`;
cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });

let server;
async function start(build) {
  server = spawn(process.execPath, ['.next/standalone/server.js'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOSTNAME: '127.0.0.1',
      PORT: String(port),
      NEXT_PUBLIC_RELEASE_VERSION: 'v1.0.0',
      NEXT_PUBLIC_BUILD_NUMBER: build,
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let attempt = 0; attempt < 240; attempt++) {
    assert.equal(server.exitCode, null, 'Production server exited');
    const response = await fetch(`${base}/en/sitemap`).catch(() => null);
    await response?.body?.cancel();
    if (response?.ok) return;
    await delay(250);
  }
  assert.fail('Production server did not become ready');
}
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode) return;
  const exited = once(server, 'exit');
  server.kill('SIGKILL');
  await exited;
}

try {
  await start('1');
  const worker = await fetch(`${base}/push-worker.js`);
  assert.equal(worker.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(await worker.text(), /__OFFLINE_PAGE__/);

  await withNativeChrome('offline', async ({ call, evaluate, wait }) => {
    const settle = async (expression) => {
      const { result, exceptionDetails } = await call('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      assert.ok(!exceptionDetails, json(exceptionDetails));
      return result.value;
    };
    const shoot = async (name) => {
      if (!shots) return;
      mkdirSync(shots, { recursive: true });
      await delay(400);
      const { data } = await call('Page.captureScreenshot');
      writeFileSync(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
    };
    const size = (width, height) =>
      call('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 600,
      });
    const visit = async (path) => {
      await call('Page.navigate', { url: base + path });
      await wait(
        `document.readyState === 'complete' && location.pathname === ${json(path)}`,
        `${path} did not load`,
      );
    };
    const heading = (text) =>
      wait(`document.querySelector('h1')?.textContent === ${json(text)}`, text);
    const notice = `document.querySelector('.shell-dock [role="status"]')`;
    const shows = (text) =>
      wait(`${notice}?.textContent.includes(${json(text)})`, text);
    // Marks the document too, so a later reload can be told apart.
    const press = (label) =>
      wait(
        `(() => { const button = [...document.querySelectorAll('.shell-dock button')].find((b) => b.textContent === ${json(label)}); button?.click(); return button && (window.sameDocument = true); })()`,
        `No button ${label}`,
      );
    await call('Network.enable');
    await size(1280, 800);

    await visit('/de/sitemap');
    await wait(`navigator.serviceWorker.controller`, 'No worker took control');
    assert.equal(await evaluate('Notification.permission'), 'default');
    assert.equal(
      await settle(
        `navigator.serviceWorker.getRegistration('/push-worker.js').then((r) => r.pushManager.getSubscription()).then(String)`,
      ),
      'null',
    );
    console.log('PASS registers on load, asks for no permission');

    await visit('/de/does-not-exist');
    assert.equal(
      await settle(`fetch(location.href).then((r) => r.status)`),
      404,
    );
    assert.notEqual(
      await evaluate(`document.querySelector('h1')?.textContent`),
      copyOf('de').offlinePage.title,
    );
    console.log('PASS a missing page passes through');

    await visit('/de/sitemap');
    await delay(500);
    const kept = await settle(
      `caches.keys().then((names) => Promise.all(names.map((n) => caches.open(n).then((c) => c.keys())))).then((lists) => lists.flat().map((r) => new URL(r.url).pathname))`,
    );
    assert.ok(kept.length > 0, 'No build file was kept');
    assert.deepEqual(
      kept.filter((path) => !/^\/(_next\/static\/|icons\/|favicon)/.test(path)),
      [],
    );
    const bytes = await settle(
      `caches.keys().then((names) => caches.open(names[0])).then(async (c) => { let total = 0; for (const r of await c.keys()) total += (await (await c.match(r)).blob()).size; return total; })`,
    );
    console.log(`PASS keeps only static files: ${kept.length}, ${bytes} bytes`);

    const offline = (value) =>
      call('Network.emulateNetworkConditions', {
        offline: value,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: -1,
      });
    await offline(true);
    await shows(copyOf('de').appNotices.offlineTitle);
    await shoot('banner-desktop');
    await size(390, 844);
    await shoot('banner-mobile');
    await size(1280, 800);
    await offline(false);
    await wait(`${notice}.textContent === ''`, 'Banner stayed after reconnect');
    console.log('PASS banner follows the connection');

    await stop();
    for (const locale of ['de', 'en', 'ja', 'sw', 'zh', 'vi']) {
      await call('Page.navigate', { url: `${base}/${locale}/dreps/list` });
      await heading(copyOf(locale).offlinePage.title);
      assert.equal(
        await evaluate('document.documentElement.lang'),
        locale,
        'Wrong page language',
      );
    }
    await evaluate(
      `localStorage.setItem('1694.preferences', '{"v":1,"language":"sw","theme":"dark"}')`,
    );
    await call('Page.navigate', { url: `${base}/` });
    await heading(copyOf('sw').offlinePage.title);
    await shoot('offline-dark');
    await evaluate(`localStorage.clear()`);
    await call('Page.navigate', { url: `${base}/de/sitemap` });
    await heading(copyOf('de').offlinePage.title);
    await shoot('offline-desktop');
    await size(390, 844);
    await shoot('offline-mobile');
    await size(1280, 800);
    console.log('PASS offline page in every language');

    await start('2');
    await evaluate(`document.getElementById('retry').click()`);
    await wait(`document.querySelector('[data-site-header]')`, 'No retry');
    const update = copyOf('de').appNotices;
    await shows(update.updateTitle);
    const caches = `caches.keys().then((names) => names.join())`;
    const before = await settle(caches);
    await shoot('update-desktop');
    await size(390, 844);
    await shoot('update-mobile');
    await size(1280, 800);
    await press(update.later);
    await wait(`${notice}.textContent === ''`, 'Later did not hide the prompt');
    assert.equal(
      await settle(
        `navigator.serviceWorker.getRegistration().then((r) => r.waiting?.state)`,
      ),
      'installed',
    );
    await visit('/de/sitemap');
    await shows(update.updateTitle);
    await press(update.reload);
    await wait(
      `!window.sameDocument && document.querySelector('[data-site-header]')`,
      'The page did not reload',
    );
    // Chrome can take a minute to change workers; the prompt stays away meanwhile.
    for (let second = 0; ; second++) {
      assert.equal(await evaluate(`${notice}?.textContent ?? ''`), '');
      const waiting = await settle(
        `navigator.serviceWorker.getRegistration().then((r) => Boolean(r.waiting))`,
      );
      if (!waiting && (await settle(caches)).includes(before) === false) break;
      assert.ok(second < 90, 'The new version never took over');
      await delay(1000);
    }
    console.log('PASS a new release waits, then takes over on request');
  });
} finally {
  await stop();
}
