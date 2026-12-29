import 'fake-indexeddb/auto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { offlineStandIn } from '../../../../backend/src/common/offline-allowlist.contract';
import { profileTabs } from '@/lib/profileTabs';
import { workerRules } from '@/lib/offline/rules';
import {
  changeSavedItems,
  deleteSavedPages,
  wipeStored,
  type SavedItem,
} from '@/lib/offline/store';

// The service worker's saved pages (#897), run as the browser runs them.
const source = readFileSync(
  join(process.cwd(), 'public/push-worker.js'),
  'utf8',
);
const site = 'https://www.1694.io';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const release = { releaseVersion: 'v3', buildNumber: '7' };
const envOf = (settings: object) =>
  `window.__1694_PUBLIC_ENV__=${JSON.stringify(settings)};`;
const handlers: Record<string, (event: object) => void> = {};
const network = vi.fn<(request: Request) => Promise<Response>>();
const offline = () => Promise.reject(new TypeError('Failed to fetch'));

class FakeCache {
  files = new Map<string, Response>();
  key = (request: Request | string) =>
    typeof request === 'string' ? request : request.url;
  match = async (request: Request | string) =>
    this.files.get(this.key(request))?.clone();
  put = async (request: Request | string, response: Response) => {
    this.files.delete(this.key(request));
    this.files.set(this.key(request), response);
  };
  keys = async () => [...this.files.keys()].map((url) => new Request(url));
  delete = async (request: Request | string) =>
    this.files.delete(this.key(request));
}
let stores: Map<string, FakeCache>;
const fakeCaches = {
  keys: async () => [...stores.keys()],
  delete: async (name: string) => stores.delete(name),
  open: async (name: string) => {
    if (!stores.has(name)) stores.set(name, new FakeCache());
    return stores.get(name)!;
  },
  match: async (
    request: Request | string,
    { cacheName }: { cacheName: string },
  ) => stores.get(cacheName)?.match(request),
};
let waiting: Promise<unknown>[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 1) });
  stores = new Map();
  waiting = [];
  vi.stubGlobal('caches', fakeCaches);
  const filled = source
    .replace('__WORKER_VERSION__', 'v3')
    .replace('__OFFLINE_PAGE__', 'the offline page <a id="saved" hidden>')
    .replace("'__OFFLINE_RULES__'", () => JSON.stringify(workerRules(release)));
  new Function('self', 'caches', 'fetch', filled)(
    {
      location: new URL(`${site}/push-worker.js`),
      registration: {},
      clients: { claim: vi.fn() },
      addEventListener: (type: string, handler: (event: object) => void) => {
        handlers[type] = handler;
      },
    },
    fakeCaches,
    (request: Request | string, init?: RequestInit) =>
      network(new Request(request, init)),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const chunk = '/_next/static/chunks/app-1.js';
const html = ({
  copy = 'open',
  body = '',
  env = release as object,
  extra = '',
} = {}) =>
  `<!doctype html><html lang="en"><head><script>${envOf(env)}</script><script src="${chunk}"></script></head><body><main><span hidden data-offline-copy="${copy}"${extra}></span><h1 data-offline-text="">Title</h1>${body}</main></body></html>`;
const serve = (page: string | (() => Response)) =>
  network.mockImplementation(async ({ url }) => {
    if (url.includes('/_next/static/')) return new Response(`file ${url}`);
    return typeof page === 'string'
      ? new Response(page, {
          headers: { 'Cache-Control': 'private, no-store' },
        })
      : page();
  });
const send = async (data: object) => {
  handlers.message({
    data,
    waitUntil: (work: Promise<unknown>) => waiting.push(work),
  });
  await Promise.all(waiting);
};
const visit = (url: string, files: string[] = []) =>
  send({ type: 'visited', url, files });
async function open(url: string) {
  network.mockImplementation(offline);
  let answer: Promise<Response> | undefined;
  const request = new Request(site + url);
  Object.defineProperty(request, 'mode', { value: 'navigate' });
  handlers.fetch({
    request,
    respondWith: (response: Promise<Response>) => (answer = response),
    waitUntil: () => {},
  });
  return (await answer)!;
}
const isSaved = async (url: string) => (await open(url)).status === 200;
const proposal = '/en/cardano-governance-proposals/20';
const profile = '/de/dreps/drep1abc';

test.each([
  proposal,
  '/ja/cardano-governance-actions/gov_action1abc',
  profile,
  `${profile}/votes`,
  `${profile}/votes?page=2`,
  '/sw/learn/cip-1694',
  '/en/learn/cardano-governance-constitution?from=a&to=b',
  '/vi/learn/cardano-governance-action-types',
  '/zh/learn/ai-agents',
])('opens %s again without a connection', async (url) => {
  serve(html());
  await visit(url);
  const response = await open(url);
  expect(response.status).toBe(200);
  expect(await response.text()).toContain(
    `<html data-saved-at="${Date.now()}"`,
  );
});

test('refuses every other page of the site, and one nobody has listed', async () => {
  const app = join(process.cwd(), 'src/app');
  const listed = new Set([
    '/cardano-governance-proposals/[id]',
    '/cardano-governance-actions/[id]',
    '/dreps/[drepid]',
    '/dreps/[drepid]/votes',
    '/learn/cip-1694',
    '/learn/cardano-governance-constitution',
    '/learn/cardano-governance-action-types',
    '/learn/ai-agents',
    '/saved',
  ]);
  const routes = readdirSync(app, { recursive: true, encoding: 'utf8' })
    .filter((file) => /(^|\/)page(\.dev)?\.(tsx|jsx)$/.test(file))
    .map((file) =>
      `/${file}`
        .replace(/\/page[^/]*$/, '')
        .replace(/\/\([^)]+\)/g, '')
        .replace('/[locale]', ''),
    );
  expect(routes.length).toBeGreaterThan(40);
  for (const route of listed) expect(routes).toContain(route);
  serve(html());
  for (const route of [...routes, '/made-up/[id]']) {
    if (listed.has(route)) continue;
    const url = `/en${route.replace(/\[+[^\]]+\]+/g, 'x1')}`;
    await visit(url);
    expect(network, url).not.toHaveBeenCalled();
  }
});

test.each([
  `${proposal}?token=1`,
  `${profile}/votes?page=1&page=2`,
  '/en/dreps/list',
  '/en/dreps/notes/votes',
  '/xx/learn/cip-1694',
  '/learn/cip-1694',
  'https://evil.example/en/learn/cip-1694',
])('refuses %s', async (url) => {
  serve(html());
  await visit(url);
  expect(network).not.toHaveBeenCalled();
});

test('saves a page made at build time, which carries fewer settings', async () => {
  serve(html({ env: { ...release, adaHandles: 'true' } }));
  await visit(proposal);
  serve(html());
  await visit('/en/learn/cardano-governance-action-types');
  expect(await isSaved(proposal)).toBe(true);
  expect(await isSaved('/en/learn/cardano-governance-action-types')).toBe(true);
});

test('asks for the page without cookies and refuses redirects', async () => {
  serve(html());
  await visit(proposal);
  const [request] = network.mock.calls[0];
  expect(request.credentials).toBe('omit');
  expect(request.redirect).toBe('error');
});

test.each([
  ['a 503', () => new Response(html(), { status: 503 })],
  ['an error that arrived as 200', () => new Response('<html></html>')],
  ['half a page', () => new Response(html().slice(0, -10))],
  [
    'a page of another release',
    () => new Response(html({ env: { ...release, buildNumber: '8' } })),
  ],
])('%s never replaces a good copy', async (_, answer) => {
  serve(html({ body: 'good' }));
  await visit(proposal);
  vi.advanceTimersByTime(HOUR);
  serve(answer);
  await visit(proposal);
  expect(await (await open(proposal)).text()).toContain('good');
});

test('deletes the copy of a page that is gone', async () => {
  serve(html());
  await visit(proposal);
  vi.advanceTimersByTime(HOUR);
  serve(() => new Response('', { status: 404 }));
  await visit(proposal);
  expect(await isSaved(proposal)).toBe(false);
});

/** An address opened while the site answers with `status`. */
async function navigate(url: string, status: number, saved = status) {
  network.mockImplementation(
    async (request) =>
      new Response(request.mode === 'navigate' ? '' : html(), {
        status: request.credentials === 'omit' ? saved : status,
      }),
  );
  const request = new Request(site + url);
  Object.defineProperty(request, 'mode', { value: 'navigate' });
  handlers.fetch({
    request,
    respondWith: (response: Promise<Response>) => waiting.push(response),
    waitUntil: (work: Promise<unknown>) => waiting.push(work),
  });
  for (let done = 0; done < waiting.length; done++) await waiting[done];
}

test.each([404, 410])(
  'an address that answers %i loses its saved copy',
  async (status) => {
    serve(html());
    await visit(proposal);
    await navigate(proposal, status);
    expect(await isSaved(proposal)).toBe(false);
  },
);

test('a page that only fails keeps its saved copy', async () => {
  serve(html());
  await visit(proposal);
  await navigate(proposal, 503);
  expect(await isSaved(proposal)).toBe(true);
});

test('a DRep tab that is gone deletes Profile only when Profile is gone too', async () => {
  serve(html());
  await visit(profile);
  vi.advanceTimersByTime(HOUR);
  await navigate(`${profile}/timeline`, 404, 200);
  expect(await isSaved(profile)).toBe(true);
  vi.advanceTimersByTime(HOUR);
  await navigate(`${profile}/timeline`, 404);
  expect(await isSaved(profile)).toBe(false);
});

test('a copy that does not fit never costs the earlier one', async () => {
  serve(html({ body: 'good' }));
  await visit(proposal);
  vi.advanceTimersByTime(HOUR);
  serve(html({ body: 'newer' }));
  const pages = stores.get('1694-pages-v3')!;
  const { put } = pages;
  pages.put = async () => {
    throw new DOMException('', 'QuotaExceededError');
  };
  await visit(proposal);
  pages.put = put;
  expect(await (await open(proposal)).text()).toContain('good');
});

test('every other DRep tab has Profile to stand in for it', () => {
  expect(['profile', ...offlineStandIn.tabs].sort()).toEqual(
    [...profileTabs].sort(),
  );
});

test('saves a page with every file it needs, or not at all', async () => {
  serve(html());
  const lazy = `${site}/_next/static/chunks/lazy-2.js`;
  await visit(proposal, [lazy, 'https://cdn.example/_next/static/x.js']);
  expect([...stores.get('1694-pages-v3')!.files.keys()].sort()).toEqual([
    site + chunk,
    lazy,
    site + proposal,
  ]);
  network.mockImplementation(async ({ url }) =>
    url.includes('/_next/static/')
      ? new Response('', { status: 404 })
      : new Response(html().replace(chunk, '/_next/static/chunks/gone-3.js')),
  );
  await visit(profile);
  expect(await isSaved(profile)).toBe(false);
});

test('knows the files of a route group, whose folder has brackets', async () => {
  const file =
    '/_next/static/chunks/app/(public-actions)/%5Blocale%5D/page-1.js';
  serve(html({ body: `<script src="${file}"></script>` }));
  await visit(proposal);
  expect([...stores.get('1694-pages-v3')!.files.keys()]).toContain(site + file);
});

test('hands a saved page its own files after a release removed them', async () => {
  serve(html());
  await visit(proposal);
  network.mockResolvedValue(new Response('', { status: 404 }));
  let answer!: Promise<Response>;
  handlers.fetch({
    request: new Request(site + chunk),
    respondWith: (response: Promise<Response>) => (answer = response),
    waitUntil: () => {},
  });
  expect(await (await answer).text()).toContain('file');
});

test('a new release drops every saved page', async () => {
  stores.set('1694-pages-v2', new FakeCache());
  let done!: Promise<unknown>;
  handlers.activate({ waitUntil: (work: Promise<unknown>) => (done = work) });
  await done;
  expect(stores.has('1694-pages-v2')).toBe(false);
});

test('hides figures after 24 hours, and deletes the page after 30 days', async () => {
  serve(html());
  await visit(proposal);
  vi.advanceTimersByTime(DAY - 60_000);
  expect(await (await open(proposal)).text()).not.toContain('data-saved-old');
  vi.advanceTimersByTime(120_000);
  expect(await (await open(proposal)).text()).toContain('data-saved-old=""');
  vi.advanceTimersByTime(29 * DAY - 120_000);
  expect(await isSaved(proposal)).toBe(true);
  vi.advanceTimersByTime(120_000);
  expect(await isSaved(proposal)).toBe(false);
  await send({ type: 'tidy' });
  expect(stores.get('1694-pages-v3')!.files.size).toBe(0);
});

test('a learn page keeps for 90 days, and a final action keeps its result', async () => {
  serve(html());
  await visit('/en/learn/cip-1694');
  serve(html({ copy: 'final' }));
  await visit('/en/cardano-governance-actions/gov_action1abc');
  vi.advanceTimersByTime(29 * DAY);
  for (const url of [
    '/en/learn/cip-1694',
    '/en/cardano-governance-actions/gov_action1abc',
  ])
    expect(await (await open(url)).text()).not.toContain('data-saved-old');
  vi.advanceTimersByTime(60 * DAY);
  expect(await isSaved('/en/learn/cip-1694')).toBe(true);
  vi.advanceTimersByTime(2 * DAY);
  expect(await isSaved('/en/learn/cip-1694')).toBe(false);
});

test('hides figures when the vote closes, or when the clock was changed', async () => {
  const deadline = new Date(Date.now() + 2 * HOUR).toISOString();
  serve(html({ extra: ` data-offline-deadline="${deadline}"` }));
  await visit(proposal);
  vi.advanceTimersByTime(HOUR);
  expect(await (await open(proposal)).text()).not.toContain('data-saved-old');
  vi.advanceTimersByTime(HOUR);
  expect(await (await open(proposal)).text()).toContain('data-saved-old');
  vi.setSystemTime(Date.UTC(2020, 0, 1));
  expect(await (await open(proposal)).text()).toContain('data-saved-old');
});

test('an old page that cannot hide its figures is not opened', async () => {
  serve(html().replaceAll('data-offline-text=""', ''));
  await visit(proposal);
  expect(await isSaved(proposal)).toBe(true);
  vi.advanceTimersByTime(DAY);
  expect(await (await open(proposal)).text()).toMatch(/^the offline page/);
});

test('keeps the 50 pages opened most recently', async () => {
  serve(html());
  for (let id = 0; id < 52; id++) {
    await visit(`/en/cardano-governance-proposals/${id}`);
    vi.advanceTimersByTime(1000);
  }
  expect(stores.get('1694-pages-v3')!.files.size).toBe(51);
  expect(await isSaved('/en/cardano-governance-proposals/1')).toBe(false);
  expect(await isSaved('/en/cardano-governance-proposals/2')).toBe(true);
});

test('opens the Profile tab in place of a DRep tab that is never saved', async () => {
  serve(html());
  await visit(profile);
  const response = await open(`${profile}/timeline`);
  expect(response.status).toBe(302);
  expect(response.headers.get('Location')).toBe(site + profile);
  expect(await isSaved('/de/dreps/drep1other/timeline')).toBe(false);
});

test('nothing saved before a wipe opens, even when deleting it fails', async () => {
  serve(html());
  await visit(proposal);
  await wipeStored();
  expect(await isSaved(proposal)).toBe(false);
  await send({ type: 'tidy' });
  expect(stores.get('1694-pages-v3')!.files.size).toBe(0);
  serve(html());
  await visit(proposal);
  expect(await isSaved(proposal)).toBe(true);
  await deleteSavedPages();
  expect(await isSaved(proposal)).toBe(false);
});

test('a page that arrives after the wipe is not saved', async () => {
  serve(html());
  let arrive!: (response: Response) => void;
  network.mockImplementationOnce(
    () => new Promise((resolve) => (arrive = resolve)),
  );
  const visiting = visit(proposal);
  await vi.waitFor(() => expect(network).toHaveBeenCalled());
  await wipeStored();
  arrive(new Response(html()));
  await visiting;
  expect(await isSaved(proposal)).toBe(false);
});

/** What the page hears back after asking to keep an address (#898). */
async function keep(url: string) {
  const postMessage = vi.fn();
  handlers.message({
    data: { type: 'keep', url, files: [] },
    ports: [{ postMessage }],
    waitUntil: (work: Promise<unknown>) => waiting.push(work),
  });
  await Promise.all(waiting);
  return postMessage.mock.calls[0][0] as { state: string; missing?: boolean };
}
const choose = (...urls: string[]) =>
  changeSavedItems(
    () =>
      [
        { pages: urls.map((url) => site + url), list: `${site}/en/saved` },
      ] as SavedItem[],
  );

test('tells whether a chosen page was saved', async () => {
  serve(html());
  expect(await keep(proposal)).toEqual({ state: 'saved', missing: false });
  serve(html({ extra: ' data-offline-missing=""' }));
  expect(await keep(proposal)).toEqual({ state: 'saved', missing: true });
  serve(() => new Response('', { status: 503 }));
  expect((await keep(proposal)).state).toBe('failed');
  serve(html({ env: { ...release, buildNumber: '8' } }));
  expect((await keep(proposal)).state).toBe('release');
  network.mockImplementation(offline);
  expect((await keep(proposal)).state).toBe('failed');
  expect((await keep('/en/dreps/list')).state).toBe('failed');
  expect(await isSaved(proposal)).toBe(true);
});

test('says when the device is full', async () => {
  serve(html());
  await visit(proposal);
  const pages = stores.get('1694-pages-v3')!;
  vi.spyOn(pages, 'put').mockRejectedValue(
    new DOMException('', 'QuotaExceededError'),
  );
  expect((await keep(proposal)).state).toBe('full');
});

test('reads a chosen page anew, also right after a visit', async () => {
  serve(html());
  await visit(proposal);
  vi.advanceTimersByTime(1000);
  await keep(proposal);
  expect(await (await open(proposal)).text()).toContain(
    `data-saved-at="${Date.now()}"`,
  );
});

test('chosen pages stay beside the 50 visited ones, but not past their age', async () => {
  const action = (n: number) => `/en/cardano-governance-actions/a${n}`;
  serve(html());
  await keep(proposal);
  await choose(proposal);
  for (let n = 0; n < 52; n++) {
    vi.advanceTimersByTime(1000);
    await visit(action(n));
  }
  const saved = [...stores.get('1694-pages-v3')!.files.keys()].filter(
    (url) => !url.includes('/_next/'),
  );
  expect(saved).toHaveLength(51);
  expect(saved).toContain(site + proposal);
  expect(saved).not.toContain(site + action(1));
  vi.advanceTimersByTime(30 * DAY);
  await send({ type: 'tidy' });
  expect(stores.get('1694-pages-v3')!.files.size).toBe(0);
});

test('pages kept for an item that is not listed yet stay beside the 50', async () => {
  const votes = (n: number) => `/en/dreps/drep1abc/votes?page=${n}`;
  serve(html());
  await visit(proposal);
  for (let n = 1; n <= 60; n++) {
    vi.advanceTimersByTime(1000);
    await keep(votes(n));
  }
  await send({ type: 'tidy' });
  for (const path of [proposal, votes(1), votes(60)])
    expect(await isSaved(path)).toBe(true);
  // The item was never listed, so they count like any other page.
  vi.advanceTimersByTime(HOUR);
  await send({ type: 'tidy' });
  expect(await isSaved(votes(1))).toBe(false);
  expect(await isSaved(votes(60))).toBe(true);
});

test('the list opens offline in a language it was not saved in', async () => {
  serve(html());
  await keep('/en/saved');
  await choose(proposal);
  const answer = await open('/de/saved');
  expect(answer.status).toBe(302);
  expect(answer.headers.get('Location')).toBe(`${site}/en/saved`);
});

test('the offline page links to the list only when something was chosen', async () => {
  const link = 'id="saved" hidden';
  await changeSavedItems(() => []);
  expect(await (await open('/en')).text()).toContain(link);
  await choose(proposal);
  const page = await (await open('/en')).text();
  expect(page).not.toContain(link);
  expect(page).toContain('id="saved"');
});
