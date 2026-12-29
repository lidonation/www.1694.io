import { HttpService } from '@nestjs/axios';
import { Inject, Injectable, Optional } from '@nestjs/common';
import axios, {
  AxiosHeaders,
  type AxiosAdapter,
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import {
  cacheDecision,
  forbidsStore,
  type HttpCacheOptions,
  type HttpCacheSettings,
} from './http-cache-policy';
import type { CachedResponse, HttpCacheStore } from './http-cache';

export const HTTP_CACHE_STORE = Symbol('HTTP_CACHE_STORE');
export const HTTP_CACHE_SETTINGS = Symbol('HTTP_CACHE_SETTINGS');

/** Defaults for every outbound call; a call can lower or raise them. */
export const HTTP_DEFAULT_TIMEOUT_MS = 60_000;
export const HTTP_DEFAULT_MAX_REDIRECTS = 5;

const installed = new WeakSet<AxiosInstance>();

const toCached = (
  response: AxiosResponse,
  maxBytes: number,
): CachedResponse | null => {
  const data: unknown = response.data;
  let body: string;
  let binary = false;
  if (typeof data === 'string') body = data;
  else if (Buffer.isBuffer(data)) {
    body = data.toString('base64');
    binary = true;
  } else if (data instanceof ArrayBuffer) {
    body = Buffer.from(data).toString('base64');
    binary = true;
  } else return null;
  const size = binary
    ? Buffer.byteLength(body, 'base64')
    : Buffer.byteLength(body);
  if (size > maxBytes) return null;
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(
    AxiosHeaders.from(response.headers as never).toJSON(),
  ))
    if (
      name.toLowerCase() !== 'set-cookie' &&
      value !== undefined &&
      value !== null
    )
      headers[name.toLowerCase()] = Array.isArray(value)
        ? value.join(', ')
        : String(value);
  return {
    status: response.status,
    statusText: response.statusText,
    headers,
    body,
    binary,
  };
};

const fromCached = (
  cached: CachedResponse,
  config: InternalAxiosRequestConfig,
): AxiosResponse => {
  return {
    data: cached.binary ? Buffer.from(cached.body, 'base64') : cached.body,
    status: cached.status,
    statusText: cached.statusText,
    headers: AxiosHeaders.from({ ...cached.headers, 'x-http-cache': 'hit' }),
    config,
    request: { fromCache: true },
  };
};

/**
 * Puts the shared cache in front of an axios instance's transport. It wraps
 * the adapter, so it sees the raw body before axios parses it and the cached
 * copy goes through the same response transforms as a live one. Idempotent.
 */
export const installHttpCache = (
  ref: HttpService['axiosRef'] | AxiosInstance,
  store: HttpCacheStore,
  settings: HttpCacheSettings,
) => {
  // @nestjs/axios is typed against axios' ESM entry and this file the CJS
  // one; both describe the same runtime instance.
  const instance = ref as unknown as AxiosInstance;
  if (installed.has(instance)) return;
  installed.add(instance);
  const direct: AxiosAdapter = axios.getAdapter(
    instance.defaults.adapter ?? axios.defaults.adapter,
  );
  const { gate } = settings;
  const transport: AxiosAdapter = gate
    ? (config) =>
        gate.run(() =>
          direct({
            ...config,
            // axios reads 0 as no timeout.
            timeout: Math.min(config.timeout || Infinity, gate.timeoutMs),
          }),
        )
    : direct;
  const inflight = new Map<string, Promise<AxiosResponse>>();
  instance.defaults.adapter = async (config) => {
    const decision = cacheDecision(config, instance.getUri(config), settings);
    if (!decision) return transport(config);
    const hit = await store.get(decision.key);
    if (hit) return fromCached(hit, config);
    const load = async () => {
      const response = await transport(config);
      if (
        response.status >= 200 &&
        response.status < 300 &&
        !forbidsStore(AxiosHeaders.from(response.headers).get('cache-control'))
      ) {
        const cached = toCached(response, settings.maxBytes);
        if (cached) await store.set(decision.key, cached, decision.ttl);
      }
      return response;
    };
    // A caller with its own abort signal keeps its own request.
    if (config.signal !== undefined && config.signal !== null) return load();
    const pending = inflight.get(decision.key);
    if (pending !== undefined) {
      const shared = await pending;
      return { ...shared, config };
    }
    const started = load().finally(() => inflight.delete(decision.key));
    inflight.set(decision.key, started);
    return started;
  };
};

export interface HttpFetchInit extends Omit<RequestInit, 'cache'> {
  /** Name for cache keys, TTL defaults and logs. */
  upstream?: string;
  /**
   * Shared-cache rule, or a Fetch `RequestCache` mode. A mode string is
   * handed to fetch() unchanged; any mode other than `default` also skips the
   * shared cache, since the caller asked for a fresh or revalidated answer.
   */
  cache?: HttpCacheOptions | RequestCache;
  /** Aborts the call after this long, on top of any signal passed in. */
  timeoutMs?: number;
}

/** Statuses a Response must be built without a body, or the constructor throws. */
const NULL_BODY_STATUSES = new Set([101, 103, 204, 205, 304]);

const responseFrom = (cached: CachedResponse) =>
  new Response(
    NULL_BODY_STATUSES.has(cached.status)
      ? null
      : cached.binary
        ? Buffer.from(cached.body, 'base64')
        : cached.body,
    {
      status: cached.status,
      statusText: cached.statusText,
      headers: { ...cached.headers, 'x-http-cache': 'hit' },
    },
  );

/**
 * The one outbound HTTP client. Every backend call goes through it: axios
 * calls through the shared instance behind HttpService (the cache sits in its
 * adapter), and Fetch API calls through `fetch()` below, which applies the
 * same cache policy, store and settings. The only deliberate exception is
 * MetadataFetcher, which pins DNS for user-supplied URLs and keeps its own
 * hardened transport.
 */
@Injectable()
export class HttpClient {
  private readonly store?: HttpCacheStore;
  private readonly settings?: HttpCacheSettings;

  constructor(
    private readonly http: HttpService,
    @Optional() @Inject(HTTP_CACHE_STORE) store?: HttpCacheStore,
    @Optional() @Inject(HTTP_CACHE_SETTINGS) settings?: HttpCacheSettings,
  ) {
    this.store = store;
    this.settings = settings;
    if (store && settings) installHttpCache(http.axiosRef, store, settings);
  }

  /** The shared axios instance, for code that needs axios directly. */
  get axios(): HttpService['axiosRef'] {
    return this.http.axiosRef;
  }

  /**
   * Drop-in for the global fetch(): same arguments, same Response, never
   * throws on an HTTP status. Adds the shared cache, an optional timeout and
   * an upstream name; with none of those it calls fetch exactly as given.
   */
  fetch(input: string | URL, init?: HttpFetchInit): Promise<Response> {
    return cachedFetch(input, init, this.store, this.settings);
  }
}

const buffered = async (response: Response) => {
  const body = await response.arrayBuffer();
  return new Response(NULL_BODY_STATUSES.has(response.status) ? null : body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
};

async function cachedFetch(
  input: string | URL,
  init: HttpFetchInit | undefined,
  store?: HttpCacheStore,
  settings?: HttpCacheSettings,
): Promise<Response> {
  const gate = settings?.gate;
  if (init === undefined) init = {};
  const { upstream, cache: cacheOption, ...options } = init;
  const { timeoutMs: ownTimeoutMs, ...fetchInit } = options;
  const timeoutMs = gate
    ? Math.min(ownTimeoutMs ?? Infinity, gate.timeoutMs)
    : ownTimeoutMs;
  const mode = typeof cacheOption === 'string' ? cacheOption : undefined;
  const cache: HttpCacheOptions | undefined =
    mode === undefined
      ? (cacheOption as HttpCacheOptions | undefined)
      : mode === 'default'
        ? undefined
        : { bypass: true };
  const rest: RequestInit =
    mode === undefined ? fetchInit : { ...fetchInit, cache: mode };
  const url = String(input);
  const decision =
    store && settings
      ? cacheDecision(
          {
            url,
            method: rest.method ?? 'GET',
            headers: Object.fromEntries(new Headers(rest.headers)),
            data: typeof rest.body === 'string' ? rest.body : undefined,
            upstream,
            // A streamed or binary body cannot be keyed; never cache it.
            cache:
              rest.body !== undefined &&
              rest.body !== null &&
              typeof rest.body !== 'string'
                ? { bypass: true }
                : cache,
          },
          url,
          settings,
        )
      : null;
  if (decision) {
    const hit = await store.get(decision.key);
    if (hit) return responseFrom(hit);
  }
  let call: RequestInit | undefined = rest;
  if (timeoutMs !== undefined) {
    const timeout = AbortSignal.timeout(timeoutMs);
    call = {
      ...rest,
      signal: rest.signal ? AbortSignal.any([rest.signal, timeout]) : timeout,
    };
  } else if (Object.keys(init).length === 0) call = undefined;
  const send = () => (call ? fetch(input, call) : fetch(input));
  // The slot is held until the whole body is here, not only the headers.
  const response = gate
    ? await gate.run(async () => buffered(await send()))
    : await send();
  if (
    !decision ||
    response.status < 200 ||
    response.status >= 300 ||
    forbidsStore(response.headers.get('cache-control'))
  )
    return response;
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > settings.maxBytes) return response;
  const buffer = Buffer.from(await response.arrayBuffer());
  const headers: Record<string, string> = {};
  response.headers.forEach((value, name) => {
    if (name !== 'set-cookie') headers[name] = value;
  });
  if (buffer.length <= settings.maxBytes)
    await store.set(
      decision.key,
      {
        status: response.status,
        statusText: response.statusText,
        headers,
        body: buffer.toString('base64'),
        binary: true,
      },
      decision.ttl,
    );
  return new Response(NULL_BODY_STATUSES.has(response.status) ? null : buffer, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

let shared: HttpClient | undefined;

/** Called once at boot so plain functions and hand-built classes share the client. */
export const registerSharedHttpClient = (client: HttpClient | undefined) => {
  shared = client;
};

/**
 * fetch() for code that is not built by Nest (top-level helpers, classes
 * constructed with `new`). Routes through the app's HttpClient once it is
 * registered; before that (unit tests, scripts) it is the plain fetch call.
 */
export const outboundFetch = (
  input: string | URL,
  init?: HttpFetchInit,
): Promise<Response> =>
  shared ? shared.fetch(input, init) : cachedFetch(input, init);

/** A fetch() bound to one upstream name, for clients that take a fetch argument. */
export const upstreamFetch =
  (upstream: string): typeof globalThis.fetch =>
  (input, init) =>
    // A Request carries its own method, headers and body; hand it to fetch
    // whole rather than dropping them for its URL.
    input instanceof Request
      ? fetch(input, init)
      : outboundFetch(input, { ...(init as HttpFetchInit), upstream });
