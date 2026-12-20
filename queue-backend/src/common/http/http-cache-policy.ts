import { createHash } from 'node:crypto';
import type { AxiosRequestConfig } from 'axios';

/** Per-request cache controls, read from `config.cache` on any outbound call. */
export interface HttpCacheOptions {
  /** Seconds to keep a 2xx answer. 0 skips the cache. Setting it also opts a non-GET call in. */
  ttl?: number;
  /** Always go to the upstream and leave the cached copy alone. */
  bypass?: boolean;
}

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Name used for cache keys, per-upstream TTL defaults and logs. Defaults to the hostname. */
    upstream?: string;
    cache?: HttpCacheOptions;
  }
}

export interface HttpCacheSettings {
  enabled: boolean;
  /** Seconds used when neither the call nor its upstream names a TTL. */
  defaultTtl: number;
  /** Upstream name or hostname -> seconds; 0 turns caching off for that upstream. */
  upstreamTtls: Readonly<Record<string, number>>;
  /** Bodies larger than this are passed through and not stored. */
  maxBytes: number;
}

export const DEFAULT_HTTP_CACHE_TTL_SECONDS = 5 * 60;
export const DEFAULT_HTTP_CACHE_MAX_BYTES = 1024 * 1024;

/**
 * Upstream defaults. Content-addressed or slow-moving sources keep answers
 * longer; anything that sends messages or acts for a user never caches.
 */
export const DEFAULT_UPSTREAM_TTLS: Readonly<Record<string, number>> = {
  // Workers record snapshots and sync state: those reads must be live, and
  // UpstreamHttp already keeps its own conditional-request cache.
  gateway: 0,
  ekklesia: 0,
  'intersect-proposal-module': 0,
  slack: 0,
  // Content-addressed, so a copy never goes stale.
  ipfs: 24 * 60 * 60,
};

/** Headers that change who is asking; with no explicit TTL they skip the cache. */
const PRIVATE_HEADERS = ['authorization', 'cookie', 'proxy-authorization'];
/** Credentials that pick an account or project without making the answer private. */
const KEYED_HEADERS = ['project_id', 'x-api-key', 'api-key', 'apikey'];

const header = (
  config: AxiosRequestConfig,
  name: string,
): string | undefined => {
  const headers = config.headers as
    { get?: (n: string) => unknown; [k: string]: unknown } | undefined;
  if (!headers) return undefined;
  const direct =
    typeof headers.get === 'function'
      ? headers.get(name)
      : Object.entries(headers).find(([k]) => k.toLowerCase() === name)?.[1];
  if (typeof direct === 'string') return direct;
  if (typeof direct === 'number' || direct === true) return String(direct);
  return Array.isArray(direct) ? direct.join(', ') : undefined;
};

const bodyDigest = (data: unknown): string => {
  if (data === undefined || data === null) return '';
  const raw =
    typeof data === 'string' || Buffer.isBuffer(data)
      ? data
      : data instanceof URLSearchParams
        ? data.toString()
        : JSON.stringify(data);
  return createHash('sha256').update(raw).digest('hex');
};

export interface CacheDecision {
  key: string;
  ttl: number;
  upstream: string;
}

export const upstreamOf = (config: AxiosRequestConfig, uri: string): string => {
  if (config.upstream) return config.upstream;
  try {
    return new URL(uri).hostname || 'unknown';
  } catch {
    return 'unknown';
  }
};

/**
 * Whether this request may be answered from, or stored in, the cache.
 * GET and HEAD cache by default; anything else, or anything carrying a
 * user's credentials, caches only when the caller sets `cache.ttl`.
 */
export const cacheDecision = (
  config: AxiosRequestConfig,
  uri: string,
  settings: HttpCacheSettings,
): CacheDecision | null => {
  if (!settings.enabled) return null;
  const options = config.cache ?? {};
  if (options.bypass) return null;
  if (config.responseType === 'stream') return null;
  const explicit = options.ttl;
  const method = (config.method ?? 'get').toUpperCase();
  if (explicit === undefined) {
    if (method !== 'GET' && method !== 'HEAD') return null;
    if (
      config.auth ||
      PRIVATE_HEADERS.some((name) => header(config, name) !== undefined)
    )
      return null;
  }
  const upstream = upstreamOf(config, uri);
  let host = '';
  try {
    host = new URL(uri).hostname;
  } catch {
    /* relative or invalid; the upstream name still applies */
  }
  const ttl =
    explicit ??
    settings.upstreamTtls[upstream] ??
    (host ? settings.upstreamTtls[host] : undefined) ??
    settings.defaultTtl;
  if (!Number.isFinite(ttl) || ttl <= 0) return null;
  const vary = [...KEYED_HEADERS, ...PRIVATE_HEADERS]
    .map((name) => header(config, name) ?? '')
    .join('\n');
  const key = createHash('sha256')
    .update(
      JSON.stringify([
        method,
        uri,
        config.responseType ?? 'json',
        bodyDigest(config.data),
        createHash('sha256').update(vary).digest('hex'),
      ]),
    )
    .digest('hex');
  return { key: `http:v1:${upstream}:${key}`, ttl: Math.ceil(ttl), upstream };
};

/** True when the upstream says the answer must not be shared or stored. */
export const forbidsStore = (cacheControl: unknown): boolean =>
  typeof cacheControl === 'string' &&
  /(?:^|,)\s*(?:no-store|private)\s*(?:,|$)/i.test(cacheControl);

/** Parses `HTTP_CACHE_TTLS` ("ipfs=86400,koios=0") over the built-in defaults. */
export const parseUpstreamTtls = (
  raw: string | undefined,
): Record<string, number> => {
  const ttls: Record<string, number> = { ...DEFAULT_UPSTREAM_TTLS };
  for (const part of (raw ?? '').split(',')) {
    const entry = part.trim();
    if (!entry) continue;
    const match = /^([A-Za-z0-9_.-]+)=(\d+)$/.exec(entry);
    if (!match)
      throw new Error(
        `HTTP_CACHE_TTLS entry "${entry}" must look like upstream=seconds`,
      );
    ttls[match[1]] = Number(match[2]);
  }
  return ttls;
};
