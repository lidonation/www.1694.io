import { HttpService } from '@nestjs/axios';
import axios, { type AxiosAdapter } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryHttpCacheStore } from './http-cache';
import {
  cacheDecision,
  parseUpstreamTtls,
  type HttpCacheSettings,
} from './http-cache-policy';
import {
  HttpClient,
  installHttpCache,
  outboundFetch,
  upstreamFetch,
} from './http-client';

/** A stand-in for an app's upstream table (each app passes its own to forRoot). */
const UPSTREAM_TTLS = { ipfs: 86400, koios: 300, discord: 0 } as const;

const settings: HttpCacheSettings = {
  enabled: true,
  defaultTtl: 300,
  upstreamTtls: { ...UPSTREAM_TTLS },
  maxBytes: 1024,
};

const setup = (overrides: Partial<HttpCacheSettings> = {}) => {
  let calls = 0;
  const adapter: AxiosAdapter = async (config) => {
    calls++;
    return {
      data: JSON.stringify({ n: calls }),
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      config,
    };
  };
  const instance = axios.create({ adapter });
  const store = new MemoryHttpCacheStore();
  installHttpCache(instance, store, { ...settings, ...overrides });
  return { instance, store, calls: () => calls };
};

afterEach(() => vi.unstubAllGlobals());

describe('cacheDecision', () => {
  const url = 'https://api.example.com/x';
  it('caches GET with the default TTL', () => {
    expect(cacheDecision({ url }, url, settings)?.ttl).toBe(300);
  });
  it('uses the upstream default, then the call override', () => {
    expect(cacheDecision({ upstream: 'ipfs' }, url, settings)?.ttl).toBe(86400);
    expect(
      cacheDecision({ upstream: 'ipfs', cache: { ttl: 5 } }, url, settings)
        ?.ttl,
    ).toBe(5);
  });
  it('skips bypass, ttl 0, disabled upstreams and streams', () => {
    expect(
      cacheDecision({ cache: { bypass: true } }, url, settings),
    ).toBeNull();
    expect(cacheDecision({ cache: { ttl: 0 } }, url, settings)).toBeNull();
    expect(cacheDecision({ upstream: 'discord' }, url, settings)).toBeNull();
    expect(cacheDecision({ responseType: 'stream' }, url, settings)).toBeNull();
    expect(cacheDecision({}, url, { ...settings, enabled: false })).toBeNull();
  });
  it('only caches writes and private calls when the caller opts in', () => {
    expect(cacheDecision({ method: 'post' }, url, settings)).toBeNull();
    expect(
      cacheDecision({ headers: { Authorization: 'Bearer a' } }, url, settings),
    ).toBeNull();
    expect(
      cacheDecision({ auth: { username: 'u', password: 'p' } }, url, settings),
    ).toBeNull();
    expect(
      cacheDecision({ method: 'post', cache: { ttl: 30 } }, url, settings)?.ttl,
    ).toBe(30);
  });
  it('keys on body and credentials', () => {
    const key = (c: object) => cacheDecision(c, url, settings)?.key;
    expect(key({ headers: { project_id: 'a' } })).not.toBe(
      key({ headers: { project_id: 'b' } }),
    );
    expect(key({ method: 'post', data: { a: 1 }, cache: { ttl: 1 } })).not.toBe(
      key({ method: 'post', data: { a: 2 }, cache: { ttl: 1 } }),
    );
  });
  it('parses HTTP_CACHE_TTLS over the defaults', () => {
    expect(
      parseUpstreamTtls('koios=0, gateway=30', UPSTREAM_TTLS),
    ).toMatchObject({
      koios: 0,
      gateway: 30,
      ipfs: 86400,
    });
    expect(() => parseUpstreamTtls('koios')).toThrow();
  });
});

describe('installHttpCache', () => {
  it('answers a repeat GET from the cache, parsed the same way', async () => {
    const { instance, calls } = setup();
    const first = await instance.get('https://a.test/x');
    const second = await instance.get('https://a.test/x');
    expect(first.data).toEqual({ n: 1 });
    expect(second.data).toEqual({ n: 1 });
    expect(second.headers['x-http-cache']).toBe('hit');
    expect(calls()).toBe(1);
  });
  it('shares one upstream call between concurrent identical requests', async () => {
    const { instance, calls } = setup();
    await Promise.all([
      instance.get('https://a.test/y'),
      instance.get('https://a.test/y'),
    ]);
    expect(calls()).toBe(1);
  });
  it('goes live on bypass and never stores non-2xx answers', async () => {
    const { instance, calls } = setup();
    await instance.get('https://a.test/z', { cache: { bypass: true } });
    await instance.get('https://a.test/z', { cache: { bypass: true } });
    expect(calls()).toBe(2);
    const failing = axios.create({
      adapter: async (config) => ({
        data: '{}',
        status: 503,
        statusText: 'Unavailable',
        headers: {},
        config,
      }),
      validateStatus: () => true,
    });
    const store = new MemoryHttpCacheStore();
    installHttpCache(failing, store, settings);
    await failing.get('https://a.test/down');
    expect(store.entries.size).toBe(0);
  });
  it('treats a store outage as a miss', async () => {
    const instance = axios.create({
      adapter: async (config) => ({
        data: '"ok"',
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }),
    });
    installHttpCache(
      instance,
      {
        get: async () => null,
        set: async () => {
          /* swallowed like the Redis store */
        },
      },
      settings,
    );
    await expect(instance.get('https://a.test/o')).resolves.toMatchObject({
      data: 'ok',
    });
  });
});

describe('HttpClient.fetch', () => {
  it('calls fetch exactly as given when nothing is cached', async () => {
    const fetch = vi.fn(async () => new Response('x'));
    vi.stubGlobal('fetch', fetch);
    const init = { method: 'POST', body: 'b', upstream: 'discord' };
    await outboundFetch('https://d.test/m', init);
    expect(fetch).toHaveBeenCalledWith('https://d.test/m', {
      method: 'POST',
      body: 'b',
    });
  });
  it('caches a GET through the shared store', async () => {
    const fetch = vi.fn(async () => Response.json({ ok: 1 }));
    vi.stubGlobal('fetch', fetch);
    const client = new HttpClient(
      new HttpService(axios.create() as never),
      new MemoryHttpCacheStore(),
      settings,
    );
    const a = await client.fetch('https://c.test/a');
    const b = await client.fetch('https://c.test/a');
    expect(await a.json()).toEqual({ ok: 1 });
    expect(await b.json()).toEqual({ ok: 1 });
    expect(b.headers.get('x-http-cache')).toBe('hit');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('hands a Fetch cache mode to fetch and skips the shared cache for it', async () => {
    const fetch = vi.fn(async () => Response.json({ ok: 1 }));
    vi.stubGlobal('fetch', fetch);
    const client = new HttpClient(
      new HttpService(axios.create() as never),
      new MemoryHttpCacheStore(),
      settings,
    );
    const init = {
      cache: 'no-cache' as const,
      headers: { 'If-None-Match': '"e"' },
    };
    await client.fetch('https://c.test/etag', init);
    await client.fetch('https://c.test/etag', init);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenLastCalledWith('https://c.test/etag', init);
  });
  it('builds a cached 205 answer without a body', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 205 }));
    vi.stubGlobal('fetch', fetch);
    const client = new HttpClient(
      new HttpService(axios.create() as never),
      new MemoryHttpCacheStore(),
      settings,
    );
    await expect(client.fetch('https://c.test/reset')).resolves.toMatchObject({
      status: 205,
    });
    await expect(client.fetch('https://c.test/reset')).resolves.toMatchObject({
      status: 205,
    });
  });
  it('upstreamFetch keeps a Request whole and passes the cache mode through', async () => {
    const fetch = vi.fn(async () => new Response('x'));
    vi.stubGlobal('fetch', fetch);
    const bound = upstreamFetch('ekklesia');
    const request = new Request('https://e.test/r', {
      method: 'POST',
      body: 'b',
    });
    await bound(request);
    expect(fetch).toHaveBeenLastCalledWith(request, undefined);
    await bound('https://e.test/p', { cache: 'no-cache' });
    expect(fetch).toHaveBeenLastCalledWith('https://e.test/p', {
      cache: 'no-cache',
    });
  });
});

describe('MemoryHttpCacheStore with a size limit', () => {
  const answer = (body: string) => ({
    status: 200,
    statusText: 'OK',
    headers: {},
    body,
    binary: false,
  });

  it('drops the least recently used answers and never grows past the limit', async () => {
    const store = new MemoryHttpCacheStore(Date.now, 5000);
    const body = 'x'.repeat(900);
    await store.set('a', answer(body), 60);
    await store.set('b', answer(body), 60);
    await store.get('a');
    await store.set('c', answer(body), 60);
    expect([...store.entries.keys()]).toEqual(['a', 'c']);
    expect(store.bytes).toBeLessThanOrEqual(5000);

    await store.set('a', answer('short'), 60);
    await store.set('huge', answer('x'.repeat(5000)), 60);
    expect([...store.entries.keys()]).toEqual(['c', 'a']);
  });

  it('frees the space of an expired answer', async () => {
    let now = 0;
    const store = new MemoryHttpCacheStore(() => now, 5000);
    await store.set('a', answer('x'), 1);
    now = 2000;
    expect(await store.get('a')).toBeNull();
    expect(store.bytes).toBe(0);
  });
});
