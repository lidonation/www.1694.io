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
const clients = { claim: vi.fn(), matchAll: vi.fn(), openWindow: vi.fn() };

/** Runs the worker file as the browser does, against a stand-in for its global scope. */
beforeEach(() => {
  vi.clearAllMocks();
  const scope = {
    location: new URL('https://www.1694.io/push-worker.js'),
    registration: { showNotification },
    clients,
    skipWaiting: vi.fn(),
    addEventListener: (type: string, handler: Handler) => {
      handlers[type] = handler;
    },
  };
  new Function('self', source)(scope);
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

test('never intercepts page requests', () => {
  expect(handlers.fetch).toBeUndefined();
});
