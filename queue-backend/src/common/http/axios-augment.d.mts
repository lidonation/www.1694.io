// @nestjs/axios types axios through its ESM entry; augment that copy too so
// `upstream` and `cache` are accepted on every HttpService call.
import type { HttpCacheOptions } from './shared/http-cache-policy';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Name used for cache keys, per-upstream TTL defaults and logs. Defaults to the hostname. */
    upstream?: string;
    cache?: HttpCacheOptions;
  }
}
