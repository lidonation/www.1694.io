import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { withNativeChrome } from './native-chrome.mjs';
import { offlineSite } from './offline-site.mjs';

// Visited pages opened without a connection (#897): real Chrome, a real service
// worker and a fixture API. It runs an existing production build. Pages made at
// build time must name the first release, so build with
// NEXT_PUBLIC_RELEASE_VERSION=v1.0.0 NEXT_PUBLIC_BUILD_NUMBER=1.
const shots = process.env.OFFLINE_SHOTS;
const json = JSON.stringify;
const fixture = (name) =>
  JSON.parse(readFileSync(`cypress/fixtures/${name}.json`, 'utf8'));
const copy = JSON.parse(readFileSync('messages/en.json', 'utf8')).appNotices;
const offlineTitle = JSON.parse(readFileSync('messages/en.json', 'utf8'))
  .offlinePage.title;

const action = fixture('governance-action-route').record;
const proposal = fixture('proposal-detail');
const drep = 'drep1jnmmkfwpta0yuwjchw0gu6csh75vy62088egy9n67d0zc7sn83m';
const profile = {
  view: drep,
  drep_id: 7,
  type: 'drep',
  active: true,
  retired: false,
  chain_id: 'ab'.repeat(28),
  voting_power: '312400000',
  live_stake: '316310000',
  delegation_vote_count: '12481',
  metadata: {
    json_metadata: {
      body: { givenName: 'Ada Lovelace', bio: 'A biography kept as text.' },
    },
  },
};
const answers = {
  [`/governance-actions/${action.id}`]: action,
  '/actions-proposals/20': proposal,
  [`/dreps/${drep}/voter`]: profile,
};

// Whatever a signed-in reader alone may see. It must never reach the device.
const PRIVATE = 'private-to-this-reader';
const withCookie = [];
const api = createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const signedIn = request.headers.cookie?.includes('session=');
  if (signedIn) withCookie.push(pathname);
  response.setHeader(
    'Access-Control-Allow-Origin',
    request.headers.origin ?? '*',
  );
  response.setHeader('Access-Control-Allow-Credentials', 'true');
  response.setHeader('Access-Control-Allow-Headers', 'content-type');
  response.setHeader('Content-Type', 'application/json');
  const answer = answers[pathname];
  response.statusCode = answer ? 200 : 404;
  response.end(json({ ...answer, ...(signedIn && { mine: PRIVATE }) }));
}).listen(Number(process.env.OFFLINE_API_PORT ?? 0), '127.0.0.1');
await once(api, 'listening');
const { base, start, stop } = await offlineSite({
  NEXT_PUBLIC_BASE_URL_API: `http://127.0.0.1:${api.address().port}`,
});

const pages = {
  proposal: '/en/cardano-governance-proposals/20',
  action: `/en/cardano-governance-actions/${action.id}`,
  profile: `/en/dreps/${drep}`,
  learn: '/en/learn/cardano-governance-action-types',
};

try {
  await start('1');
  await withNativeChrome('saved-pages', async ({ call, evaluate, wait }) => {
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
    const go = async (path) => {
      await call('Page.navigate', { url: base + path });
      await wait(
        `document.readyState === 'complete' && location.pathname === ${json(path)}`,
        `${path} did not load`,
      );
    };
    const saved = () =>
      settle(
        `caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('1694-pages-')).map((n) => caches.open(n).then((c) => c.keys())))).then((lists) => lists.flat().map((r) => new URL(r.url).pathname).filter((p) => !p.startsWith('/_next/')))`,
      );
    const visit = async (path) => {
      await go(path);
      for (let attempt = 0; !(await saved()).includes(path); attempt++) {
        assert.ok(attempt < 100, `${path} was not saved`);
        await delay(100);
      }
    };
    const heading = `document.querySelector('h1')?.textContent`;
    const notice = `document.querySelector('[data-saved-copy]')?.textContent ?? ''`;
    const isShown = (selector) =>
      evaluate(
        `Boolean(document.querySelector(${json(selector)})?.getClientRects().length)`,
      );

    await call('Network.enable');
    await size(1280, 900);
    await call('Network.setCookie', {
      name: 'session',
      value: PRIVATE,
      url: base,
    });
    const titles = {};
    for (const [name, path] of Object.entries(pages)) {
      await visit(path);
      await wait(
        `${heading} && !document.querySelector('main [aria-busy="true"] h1')`,
        `${name} has no heading`,
      );
      titles[name] = await evaluate(heading);
      assert.equal(await evaluate(notice), '');
    }
    console.log('PASS saves each visited page');

    const listed = Object.keys(answers);
    assert.deepEqual(
      withCookie.filter((path) => listed.includes(path)),
      [],
      'A listed answer was asked for with a cookie',
    );
    const everything = await settle(`(async () => {
      let text = '';
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          const response = await cache.match(request);
          if (!request.url.includes('/_next/')) text += await response.text();
        }
      }
      for (const { name } of await indexedDB.databases()) {
        const db = await new Promise((resolve, reject) => {
          const opening = indexedDB.open(name);
          opening.onsuccess = () => resolve(opening.result);
          opening.onerror = () => reject(opening.error);
        });
        for (const store of db.objectStoreNames)
          text += JSON.stringify(await new Promise((resolve) => {
            const read = db.transaction(store).objectStore(store).getAll();
            read.onsuccess = () => resolve(read.result);
          }));
        db.close();
      }
      return text;
    })()`);
    assert.ok(everything.includes('A biography kept as text.'));
    assert.ok(!everything.includes(PRIVATE), 'Private data was saved');
    console.log('PASS keeps nothing private after a signed-in visit');

    // An in-app visit asks for page data only, never for the document.
    await stop();
    for (const [name, path] of Object.entries(pages)) {
      await go(path);
      await wait(`${notice}.includes('Saved at')`, `${name}: no label`);
      await wait(`${heading} === ${json(titles[name])}`, `${name}: no title`);
      await shoot(`saved-${name}`);
      await call('Page.reload');
      await wait(
        `document.readyState === 'complete' && ${heading} === ${json(titles[name])}`,
        `${name} did not survive a reload`,
      );
    }
    console.log('PASS opens and reloads each page without a connection');

    await go(pages.profile);
    await wait(`${notice}.includes('Saved at')`, 'No label');
    const delegate = `document.querySelector('[data-profile-delegate]')`;
    await wait(`${delegate}?.disabled`, 'Delegate stayed enabled');
    assert.ok(
      await evaluate(
        `document.body.textContent.includes(${json(copy.needsConnection)})`,
      ),
    );
    // Through a link of the page itself, which Next.js tries to fetch first.
    await go(pages.action);
    await wait(`${notice}.includes('Saved at')`, 'No label');
    await evaluate(
      `document.querySelector('main a[href="${pages.learn}"], main a[href^="${pages.learn}#"]').click()`,
    );
    await wait(
      `location.pathname === ${json(pages.learn)} && ${heading} === ${json(titles.learn)}`,
      'An in-app link did not open the saved page',
    );
    await call('Page.navigate', { url: `${base}${pages.profile}/timeline` });
    await wait(
      `location.pathname === ${json(pages.profile)} && ${heading} === ${json(titles.profile)}`,
      'A tab that is never saved did not open the Profile tab',
    );
    await call('Page.navigate', { url: `${base}/en/dreps/list` });
    await wait(`${heading} === ${json(offlineTitle)}`, 'No offline page');
    console.log('PASS in-app links, DRep tabs and pages never visited');

    // As if saved 25 hours ago.
    await settle(`(async () => {
      const name = (await caches.keys()).find((n) => n.startsWith('1694-pages-'));
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        if (request.url.includes('/_next/')) continue;
        const response = await cache.match(request);
        const headers = new Headers(response.headers);
        const copy = JSON.parse(headers.get('X-1694-Copy'));
        headers.set('X-1694-Copy', JSON.stringify({ ...copy, at: copy.at - 25 * 3600000 }));
        await cache.put(request, new Response(await response.text(), { headers }));
      }
    })()`);
    // Without scripts this is what the first paint shows.
    await call('Emulation.setScriptExecutionDisabled', { value: true });
    await call('Page.navigate', { url: base + pages.action });
    await delay(1500);
    await call('Emulation.setScriptExecutionDisabled', { value: false });
    assert.equal(await evaluate(heading), titles.action);
    assert.equal(await isShown('main h1'), true, 'The title is text');
    assert.equal(
      await isShown('[data-action-badges]'),
      false,
      'An old status was painted',
    );
    assert.equal(
      await isShown('#action-votes-title'),
      false,
      'Old votes were painted',
    );
    for (const name of ['action', 'proposal', 'profile']) {
      await go(pages[name]);
      await wait(
        `${notice}.includes(${json(copy.savedHidden)})`,
        `${name} does not say that its figures are too old`,
      );
      await shoot(`old-${name}`);
    }
    await size(390, 844);
    await shoot('old-mobile');
    await size(1280, 900);
    console.log('PASS never paints figures older than 24 hours');

    await go(pages.profile);
    await wait(`${notice}.includes('Saved at')`, 'No label');
    await start('1');
    await evaluate(
      `[...document.querySelectorAll('[data-saved-copy] button')].at(-1).click()`,
    );
    await wait(`${notice} === ''`, 'The label stayed after a fresh read');
    await wait(`${delegate} && !${delegate}.disabled`, 'Delegate stayed off');
    assert.equal(
      await evaluate(`document.documentElement.hasAttribute('data-saved-old')`),
      false,
    );
    console.log('PASS updates in place once the site can be reached');

    // The site no longer has the page.
    assert.ok((await saved()).includes(pages.proposal));
    delete answers['/actions-proposals/20'];
    await go(pages.proposal);
    for (let attempt = 0; (await saved()).includes(pages.proposal); attempt++) {
      assert.ok(attempt < 100, 'A page that is gone kept its copy');
      await delay(100);
    }
    console.log('PASS deletes the copy of a page that is gone');

    // A new release: its worker waits, and its pages are never mixed in.
    await visit(pages.action);
    await stop();
    await start('2');
    await go(pages.action);
    await wait(
      `document.querySelector('.shell-dock [role="status"]').textContent.includes(${json(copy.updateTitle)})`,
      'No update prompt',
    );
    await delay(2500);
    const release = await settle(
      `caches.keys().then((names) => names.find((n) => n.startsWith('1694-pages-'))).then((n) => caches.open(n)).then((c) => c.match(${json(base + pages.action)})).then((r) => r.text())`,
    );
    assert.ok(release.includes('"buildNumber":"1"'), 'Two releases were mixed');
    await evaluate(
      `[...document.querySelectorAll('.shell-dock button')].find((b) => b.textContent === ${json(copy.reload)}).click()`,
    );
    for (let second = 0; ; second++) {
      const { result } = await call('Runtime.evaluate', {
        expression: `navigator.serviceWorker.getRegistration().then((r) => Boolean(r.waiting))`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (result.value === false) break;
      assert.ok(second < 90, 'The new version never took over');
      await delay(1000);
    }
    assert.ok(!(await saved()).includes(pages.action), 'An old page survived');
    console.log('PASS a new release discards the pages of the last one');
  });
} finally {
  await stop();
  api.closeAllConnections();
  api.close();
}
