import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, expect, test, vi } from 'vitest';

const source = readFileSync(
  join(process.cwd(), 'public/push-worker.js'),
  'utf8',
);
type Handler = (event: object) => void;
const handlers: Record<string, Handler> = {};
const showNotification = vi.fn(() => Promise.resolve());
const skipWaiting = vi.fn(() => Promise.resolve());
const network = vi.fn<(request: Request) => Promise<Response>>();
const clients = { claim: vi.fn(), matchAll: vi.fn(), openWindow: vi.fn() };

/** The part of the browser's cache storage the worker uses, oldest file first. */
class FakeCache {
  files = new Map<string, Response>();
  match = async ({ url }: Request) => this.files.get(url)?.clone();
  put = async ({ url }: Request, response: Response) => {
    this.files.delete(url);
    this.files.set(url, response);
  };
  keys = async () => [...this.files.keys()].map((url) => new Request(url));
  delete = async ({ url }: Request) => this.files.delete(url);
}
let stores: Map<string, FakeCache>;
const caches = {
  keys: async () => [...stores.keys()],
  delete: async (name: string) => stores.delete(name),
  open: async (name: string) => {
    if (!stores.has(name)) stores.set(name, new FakeCache());
    return stores.get(name)!;
  },
  match: async (request: Request, { cacheName }: { cacheName: string }) =>
    stores.get(cacheName)?.match(request),
};

/** Runs the worker file as the browser does, against a stand-in for its global scope. */
beforeEach(() => {
  vi.clearAllMocks();
  stores = new Map();
  const scope = {
    location: new URL('https://www.1694.io/push-worker.js'),
    registration: { showNotification },
    clients,
    skipWaiting,
    addEventListener: (type: string, handler: Handler) => {
      handlers[type] = handler;
    },
  };
  const filled = source
    .replace('__WORKER_VERSION__', 'v2')
    .replace('__OFFLINE_PAGE__', 'the offline page')
    .replace("'__OFFLINE_RULES__'", '{"pages":[],"standIn":"^$"}');
  new Function('self', 'caches', 'fetch', filled)(scope, caches, network);
});

async function dispatch(type: string, event: object) {
  let work: Promise<unknown> | undefined;
  handlers[type]({
    ...event,
    waitUntil: (promise: Promise<unknown>) => (work = promise),
  });
  await work;
}
const push = (json: () => unknown) => dispatch('push', { data: { json } });
const click = async (url?: string) => {
  const close = vi.fn();
  await dispatch('notificationclick', {
    notification: { close, data: { url } },
  });
  expect(close).toHaveBeenCalled();
};

test('shows the title and text it was sent', async () => {
  await push(() => ({ title: 'New action', body: 'Text', url: '/a/1' }));
  expect(showNotification).toHaveBeenCalledWith(
    'New action',
    expect.objectContaining({ body: 'Text', data: { url: '/a/1' } }),
  );
});

test('shows something for a message it cannot read, as browsers require', async () => {
  await push(() => {
    throw new SyntaxError('not JSON');
  });
  expect(showNotification).toHaveBeenCalledWith('1694', expect.anything());
});

test('focuses an open tab on the page, or opens one', async () => {
  const focus = vi.fn();
  clients.matchAll.mockResolvedValue([
    { url: 'https://www.1694.io/other', focus: vi.fn() },
    { url: 'https://www.1694.io/a/1', focus },
  ]);
  await click('/a/1');
  expect(focus).toHaveBeenCalled();
  expect(clients.openWindow).not.toHaveBeenCalled();
  await click('/a/2');
  expect(clients.openWindow).toHaveBeenCalledWith('https://www.1694.io/a/2');
});

test.each([
  ['/voting-center#a%230', 'https://www.1694.io/de/voting-center#a%230'],
  ['/', 'https://www.1694.io/en'],
])('focuses the tab that shows %s in some language', async (url, open) => {
  const focus = vi.fn();
  clients.matchAll.mockResolvedValue([
    { url: 'https://www.1694.io/de/voting-center', focus: vi.fn() },
    { url: open, focus },
  ]);
  await click(url);
  expect(focus).toHaveBeenCalled();
  expect(clients.openWindow).not.toHaveBeenCalled();
});

test.each([
  'https://evil.example/x',
  '//evil.example/x',
  undefined,
  'http://[',
])('opens the home page instead of %s', async (url) => {
  clients.matchAll.mockResolvedValue([]);
  await click(url);
  expect(clients.openWindow).toHaveBeenCalledWith('https://www.1694.io/');
});

const site = 'https://www.1694.io';
const chunk = `${site}/_next/static/chunks/main-abc.js`;
const offline = () => Promise.reject(new TypeError('Failed to fetch'));

/** What the page receives, or null when the browser handles the request itself. */
async function request(
  url: string,
  {
    mode,
    preloadResponse,
    ...init
  }: RequestInit & {
    preloadResponse?: Promise<Response>;
  } = {},
) {
  let answer: Promise<Response> | undefined;
  const work: Promise<unknown>[] = [];
  const request = new Request(url, init);
  // Only a browser can create a request with this mode.
  if (mode) Object.defineProperty(request, 'mode', { value: mode });
  handlers.fetch({
    request,
    preloadResponse,
    respondWith: (response: Promise<Response>) => (answer = response),
    waitUntil: (promise: Promise<unknown>) => work.push(promise),
  });
  const response = answer ? await answer : null;
  await Promise.all(work);
  return response;
}
const visit = (preloadResponse?: Promise<Response>) =>
  request(`${site}/de/dreps`, { mode: 'navigate', preloadResponse });
const kept = () => [...stores.values()].flatMap((s) => [...s.files.keys()]);

test('answers a page that cannot be reached with the offline page', async () => {
  network.mockImplementation(offline);
  const response = await visit();
  expect(response?.headers.get('Content-Type')).toContain('text/html');
  expect(await response?.text()).toBe('the offline page');
  expect(await (await visit(offline()))?.text()).toBe('the offline page');
});

test.each([200, 404, 503])(
  'passes a page answered with %i through and keeps nothing',
  async (status) => {
    const answer = new Response('page', { status });
    network.mockResolvedValue(answer);
    expect(await visit()).toBe(answer);
    network.mockClear();
    expect(await visit(Promise.resolve(answer))).toBe(answer);
    expect(network).not.toHaveBeenCalled();
    expect(kept()).toEqual([]);
  },
);

test.each([chunk, `${site}/icons/1694-192.png`, `${site}/favicon.ico`])(
  'answers %s from the network, and from its copy without one',
  async (url) => {
    network.mockResolvedValueOnce(new Response('first'));
    await request(url);
    // Settings are filled into files at start-up, so the network still wins.
    network.mockResolvedValueOnce(new Response('second'));
    expect(await (await request(url))?.text()).toBe('second');
    network.mockImplementation(offline);
    expect(await (await request(url))?.text()).toBe('second');
  },
);

test.each([
  ['an API answer', `${site}/api/site-display`, {}],
  ['an RSC response', `${site}/de/dreps?_rsc=1`, { headers: { RSC: '1' } }],
  ['another site', 'https://cdn.example/_next/static/a.js', {}],
  ['a form', chunk, { method: 'POST' }],
])('leaves %s to the browser', async (_, url, init) => {
  expect(await request(url, init)).toBeNull();
  expect(network).not.toHaveBeenCalled();
});

test.each([
  ['private', { headers: { 'Cache-Control': 'private, max-age=60' } }],
  ['no-store', { headers: { 'Cache-Control': 'No-Store' } }],
  ['missing', { status: 404 }],
])('never keeps a %s file', async (_, init) => {
  network.mockResolvedValue(new Response('x', init));
  await request(chunk);
  expect(kept()).toEqual([]);
  network.mockImplementation(offline);
  await expect(request(chunk)).rejects.toThrow('Failed to fetch');
});

// A worker with unfinished work never lets the next version take over.
test('finishes its work for a file that has not changed', async () => {
  const headers = { ETag: '"a"' };
  network.mockImplementation(async () => new Response('x', { headers }));
  await request(chunk);
  await request(chunk);
  expect(kept()).toEqual([chunk]);
});

test('keeps a limited number of files, newest first to stay', async () => {
  network.mockImplementation(async () => new Response('x'));
  for (let file = 0; file < 203; file++)
    await request(`${site}/_next/static/${file}.js`);
  expect(kept()).toHaveLength(200);
  expect(kept()[0]).toBe(`${site}/_next/static/3.js`);
});

test('keeps files still in use when the limit is reached', async () => {
  const headers = { ETag: '"a"' };
  network.mockImplementation(async () => new Response('x', { headers }));
  await request(chunk);
  for (let file = 0; file < 150; file++)
    await request(`${site}/_next/static/${file}.js`);
  await request(chunk);
  for (let file = 150; file < 250; file++)
    await request(`${site}/_next/static/${file}.js`);
  expect(kept()).toHaveLength(200);
  expect(kept()).toContain(chunk);
  expect(kept()).not.toContain(`${site}/_next/static/0.js`);
});

test('waits until told, then removes only this site’s old caches', async () => {
  expect(handlers.install).toBeUndefined();
  await dispatch('message', { data: { type: 'other' } });
  await dispatch('message', { data: null });
  expect(skipWaiting).not.toHaveBeenCalled();
  await dispatch('message', { data: { type: 'activate' } });
  expect(skipWaiting).toHaveBeenCalledOnce();

  for (const name of ['1694-static-v1', '1694-static-v2', 'someone-else'])
    await caches.open(name);
  await dispatch('activate', {});
  expect([...stores.keys()]).toEqual(['1694-static-v2', 'someone-else']);
  expect(clients.claim).toHaveBeenCalled();
});
