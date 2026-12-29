import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { withNativeChrome } from './native-chrome.mjs';
import { offlineSite } from './offline-site.mjs';

// Proposals and DReps a person chose to keep (#898): real Chrome, a real
// service worker and a fixture API. Build as for `test-saved-pages-browser.mjs`.
const shots = process.env.OFFLINE_SHOTS;
const json = JSON.stringify;
const messages = JSON.parse(readFileSync('messages/en.json', 'utf8'));
const copy = messages.savedItems;
const proposal = JSON.parse(
  readFileSync('cypress/fixtures/proposal-detail.json', 'utf8'),
);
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
const votes = (page) => ({
  data: [],
  totalItems: 12,
  currentPage: page,
  itemsPerPage: 5,
  totalPages: 3,
  history: 'complete',
  updatedAt: new Date().toISOString(),
});
const broken = new Set();
const api = createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url, 'http://localhost');
  response.setHeader(
    'Access-Control-Allow-Origin',
    request.headers.origin ?? '*',
  );
  response.setHeader('Access-Control-Allow-Credentials', 'true');
  response.setHeader('Access-Control-Allow-Headers', 'content-type');
  response.setHeader('Content-Type', 'application/json');
  const answers = {
    '/actions-proposals/20': proposal,
    [`/dreps/${drep}/voter`]: profile,
    [`/dreps/${drep}/gov-actions-votes`]: votes(
      Number(searchParams.get('page') ?? 1),
    ),
    [`/dreps/${drep}/governance-participation`]: {},
    [`/dreps/${drep}/budget-ballot-votes`]: [],
    [`/dreps/${drep}/rationale-rate`]: {
      snapshotEpoch: 600,
      verified: 3,
      votes: 4,
    },
  };
  const answer = answers[pathname];
  response.statusCode = answer ? 200 : 404;
  if (broken.has(pathname)) response.statusCode = 503;
  response.end(json(answer ?? {}));
}).listen(Number(process.env.OFFLINE_API_PORT ?? 0), '127.0.0.1');
await once(api, 'listening');
const { base, start, stop } = await offlineSite({
  NEXT_PUBLIC_BASE_URL_API: `http://127.0.0.1:${api.address().port}`,
});
const pages = {
  proposal: '/en/cardano-governance-proposals/20',
  drep: `/en/dreps/${drep}`,
  list: '/en/saved',
};

try {
  await start('1');
  await withNativeChrome('saved-items', async ({ call, evaluate, wait }) => {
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
      await delay(500);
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
        `document.readyState === 'complete' && location.pathname + location.search === ${json(path)}`,
        `${path} did not load`,
      );
    };
    const main = `document.querySelector('main').textContent`;
    const shows = (text) =>
      wait(`${main}.includes(${json(text)})`, `Not shown: ${text}`, 40).catch(
        async (error) => {
          await shoot('error');
          throw error;
        },
      );
    // A button that React has not taken over yet ignores a press.
    const press = async (name) => {
      const button = `[...document.querySelectorAll('[data-save-offline] button, [data-saved-items] button, dialog button')].filter((b) => !b.disabled && Object.keys(b).some((k) => k.startsWith('__reactProps')) && (b.ariaLabel ?? b.textContent) === ${json(name)}).at(-1)`;
      await wait(`Boolean(${button})`, `No button: ${name}`);
      await evaluate(`${button}.click()`);
    };
    const since = copy.savedAt.split('{')[0];
    const saved = () =>
      settle(
        `caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('1694-pages-')).map((n) => caches.open(n).then((c) => c.keys())))).then((lists) => lists.flat().map((r) => r.url.replace(location.origin, '')))`,
      );
    const answersKept = () =>
      settle(`new Promise((resolve) => {
        const opening = indexedDB.open('1694-offline');
        opening.onsuccess = () => {
          const read = opening.result.transaction('answers').objectStore('answers').getAllKeys();
          read.onsuccess = () => { opening.result.close(); resolve(read.result); };
        };
      })`);

    await size(1280, 900);
    // A part that fails leaves the item unsaved.
    await go(pages.proposal);
    broken.add('/actions-proposals/20');
    await press(copy.save);
    await shows(copy.failed);
    assert.ok(!(await evaluate(main)).includes(since));
    await shoot('failed');
    broken.clear();
    await press(copy.tryAgain);
    await shows(since);
    await shoot('proposal-saved');
    console.log('PASS a failed part is reported, and trying again saves');

    await go(pages.drep);
    await press(copy.save);
    await shows(since);
    await shoot('drep-saved');
    const kept = await saved();
    for (const path of [
      pages.drep,
      `${pages.drep}/votes`,
      ...[1, 2, 3].map((page) => `${pages.drep}/votes?page=${page}`),
    ])
      assert.ok(kept.includes(path), `${path} was not saved`);
    console.log('PASS saves DRep tabs and pages nobody opened');

    await go(pages.list);
    await shows('Ada Lovelace');
    await shoot('list');
    await size(390, 844);
    await shoot('list-mobile');
    await size(1280, 900);

    await stop();
    await go('/en/analytics');
    await wait(
      `document.querySelector('#saved')?.getClientRects().length > 0`,
      'The offline page does not link to the list',
    );
    await shoot('offline-page');
    await evaluate(`document.querySelector('#saved').click()`);
    await wait(
      `location.pathname === ${json(pages.list)} && document.querySelectorAll('[data-saved-item]').length === 2`,
      'The list did not open offline',
    );
    await shoot('list-offline');
    const open = (path) =>
      evaluate(
        `document.querySelector(${json(`main a[href="${base}${path}"]`)}).click()`,
      );
    await open(pages.proposal);
    await wait(
      `location.pathname === ${json(pages.proposal)} && document.querySelector('[data-saved-copy]')`,
      'The proposal did not open offline',
    );
    await shows(since);
    await shoot('proposal-offline');
    await go(pages.list);
    await wait(
      `Boolean(document.querySelector('[data-saved-item]'))`,
      'No list',
    );
    await open(pages.drep);
    await wait(
      `location.pathname === ${json(pages.drep)} && document.querySelector('[data-saved-copy]')`,
      'The DRep did not open offline',
    );
    await shows('3');
    await go(`${pages.drep}/votes?page=2`);
    await shows('Ada Lovelace');
    console.log('PASS opens a chosen page from the list without a connection');

    await start('1');
    // More visited pages than the limit never push a chosen one out.
    await go(pages.list);
    const time = `document.querySelector('[data-saved-item] [role="status"]').textContent`;
    await wait(`document.querySelector('[data-saved-item]')`, 'No list');
    // As if saved two hours ago.
    await settle(`(async () => {
      const name = (await caches.keys()).find((n) => n.startsWith('1694-pages-'));
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        if (request.url.includes('/_next/')) continue;
        const response = await cache.match(request);
        const headers = new Headers(response.headers);
        const copy = JSON.parse(headers.get('X-1694-Copy'));
        headers.set('X-1694-Copy', JSON.stringify({ ...copy, at: copy.at - 2 * 3600000 }));
        await cache.put(request, new Response(await response.text(), { headers }));
      }
    })()`);
    await go(pages.list);
    await wait(`document.querySelector('[data-saved-item]')`, 'No list');
    const before = await evaluate(time);
    await press('Update Ada Lovelace');
    await wait(`${time} !== ${json(before)}`, 'The time did not change', 40);
    console.log('PASS updating renews the copy and its time');

    await press('Remove Ada Lovelace');
    await wait(
      `document.querySelectorAll('[data-saved-item]').length === 1`,
      'Still listed',
    );
    for (let attempt = 0; ; attempt++) {
      const left = await saved();
      const parts = (await answersKept()).filter((key) => key.includes(drep));
      if (!left.some((path) => path.includes(drep)) && !parts.length) break;
      assert.ok(attempt < 50, json({ left, parts }));
      await delay(100);
    }
    console.log('PASS removing deletes every part');

    // The browser deletes the pages, then everything it keeps by quota.
    await settle(
      `caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('1694-pages-')).map((n) => caches.delete(n))))`,
    );
    await go(pages.list);
    await shows(copy.gone);
    assert.ok(!(await evaluate(main)).includes(since));
    await shoot('gone');
    // Chosen items come back by themselves.
    await shows(since);
    console.log('PASS a copy that is gone is not shown as saved, and returns');

    await call('Storage.clearDataForOrigin', {
      origin: base,
      storageTypes: 'indexeddb,cache_storage',
    });
    await go(pages.list);
    await shows(copy.clearedTitle);
    await shoot('cleared');

    await go(pages.proposal);
    await call('Storage.overrideQuotaForOrigin', {
      origin: base,
      quotaSize: 200_000,
    });
    await press(copy.save);
    await shows(copy.full);
    await shoot('full');
    await call('Storage.overrideQuotaForOrigin', { origin: base });
    await press(copy.tryAgain);
    await shows(since);
    console.log('PASS says when storage was cleared or is full');

    await go(pages.list);
    await press(copy.removeAll);
    await delay(400);
    await shoot('remove-all');
    await press(copy.removeAll);
    await shows(copy.emptyTitle);
    await shoot('empty');
    // The list itself is an open page, so it may be kept again as a visited one.
    assert.deepEqual(
      (await saved()).filter(
        (path) => path !== pages.list && !path.startsWith('/_next/'),
      ),
      [],
    );
    console.log('PASS removes everything');
  });
} finally {
  await stop();
  api.closeAllConnections();
  api.close();
}
