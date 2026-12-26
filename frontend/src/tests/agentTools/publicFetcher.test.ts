// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { createPublicFetcher } from '../../../../packages/agent-tools/src/public-fetcher';

const list = z.object({ data: z.array(z.object({ id: z.string() })) });
type Handler = Parameters<typeof createServer>[1];

let server: Server;
let handler: Handler;
let apiUrl: string;

beforeEach(async () => {
  server = createServer((req, res) => handler(req, res));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
});

const answer =
  (status: number, body: string, headers = {}): Handler =>
  (_req, res) =>
    void res.writeHead(status, headers).end(body);

test('sends an anonymous GET under the API base and returns only the declared fields', async () => {
  let seen: { method?: string; url?: string; headers: object };
  handler = (req, res) => {
    seen = { method: req.method, url: req.url, headers: req.headers };
    res.setHeader('set-cookie', 'session=1');
    res.end('{"data":[{"id":"a","secret":"x"}],"extra":1}');
  };
  const fetcher = createPublicFetcher({ apiUrl: `${apiUrl}/` });
  const query = { s: 'a&b', page: 2, type: undefined };
  expect(await fetcher.get(['dreps', 'a/b?c'], list, query)).toEqual({
    data: [{ id: 'a' }],
  });
  // A second call proves that a cookie set by the API is not sent back.
  await fetcher.get(['dreps', 'a/b?c'], list, query);
  expect(seen.method).toBe('GET');
  expect(seen.url).toBe('/api/dreps/a%2Fb%3Fc?s=a%26b&page=2');
  expect(seen.headers).not.toHaveProperty('cookie');
  expect(seen.headers).not.toHaveProperty('authorization');
});

test('tells the browser to leave out credentials and refuse redirects', async () => {
  const fetch = vi.fn(async (..._args: Parameters<typeof globalThis.fetch>) =>
    Response.json({ data: [] }),
  );
  await createPublicFetcher({ apiUrl, fetch }).get(['dreps'], list);
  expect(fetch.mock.calls[0][1]).toMatchObject({
    credentials: 'omit',
    redirect: 'error',
  });
});

test.each(['..', '.', '', '\uD800'])(
  'refuses the path segment %j before sending anything',
  async (segment) => {
    const fetch = vi.fn();
    await expect(
      createPublicFetcher({ apiUrl, fetch }).get(['dreps', segment], list),
    ).rejects.toMatchObject({ code: 'invalid_input' });
    expect(fetch).not.toHaveBeenCalled();
  },
);

test('an empty list is a success', async () => {
  handler = answer(200, '{"data":[]}');
  const fetcher = createPublicFetcher({ apiUrl });
  expect(await fetcher.get(['dreps'], list)).toEqual({ data: [] });
});

test.each([
  ['404', 404, '{}', 'not_found'],
  ['400', 400, '{}', 'invalid_input'],
  ['403', 403, '{}', 'unavailable'],
  ['500', 500, '{}', 'unavailable'],
  ['503', 503, '{"data":[]}', 'unavailable'],
  ['a redirect', 302, '', 'unavailable'],
  ['HTML', 200, '<html>', 'malformed_response'],
  ['an empty body', 200, '', 'malformed_response'],
  ['a missing list', 200, '{}', 'malformed_response'],
  ['a wrong type', 200, '{"data":[{"id":1}]}', 'malformed_response'],
])('%s fails the read', async (_name, status, body, code) => {
  handler = answer(status, body, status === 302 ? { location: '/x' } : {});
  await expect(
    createPublicFetcher({ apiUrl }).get(['dreps'], list),
  ).rejects.toMatchObject({ name: 'ToolError', code });
});

test('an unreachable API is unavailable', async () => {
  const fetch = async () => Promise.reject(new TypeError('Failed to fetch'));
  await expect(
    createPublicFetcher({ apiUrl, fetch }).get(['dreps'], list),
  ).rejects.toMatchObject({ code: 'unavailable' });
});

test.each([
  ['120', 120],
  [new Date(Date.now() + 60_000).toUTCString(), expect.closeTo(60, -1)],
  [new Date(Date.now() - 60_000).toUTCString(), undefined],
  ['soon', undefined],
])('reads the retry time "%s"', async (header, seconds) => {
  handler = answer(503, '', { 'retry-after': header });
  await expect(
    createPublicFetcher({ apiUrl }).get(['dreps'], list),
  ).rejects.toMatchObject({ retryAfterSeconds: seconds });
});

test.each([
  ['no answer', () => undefined],
  ['a stalled body', (_req, res) => void res.write('{"data":')],
] satisfies [string, Handler][])('%s is a timeout', async (_name, stall) => {
  handler = stall;
  await expect(
    createPublicFetcher({ apiUrl, timeoutMs: 100 }).get(['dreps'], list),
  ).rejects.toMatchObject({ code: 'timeout' });
});

test('aborting the call aborts its request and rejects with the reason', async () => {
  const call = new AbortController();
  const closed = new Promise<void>((done) => {
    handler = (_req, res) => {
      res.on('close', done);
      call.abort(new Error('stopped by the agent'));
    };
  });
  await expect(
    createPublicFetcher({ apiUrl, signal: call.signal }).get(['dreps'], list),
  ).rejects.toThrow('stopped by the agent');
  await closed;
});
