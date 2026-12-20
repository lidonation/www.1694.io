import { DEFAULT_HTTP_CACHE_TTL_SECONDS } from './shared/http-cache-policy';

// This app's upstream cache defaults; the client itself lives in
// packages/http-client (copied here as ./shared by `pnpm shared`).
/**
 * Upstream defaults. Content-addressed or slow-moving sources keep answers
 * longer; anything that sends messages or acts for a user never caches.
 */
export const UPSTREAM_TTLS: Readonly<Record<string, number>> = {
  gateway: DEFAULT_HTTP_CACHE_TTL_SECONDS,
  koios: 5 * 60,
  ipfs: 24 * 60 * 60,
  'openrouter-catalog': 60 * 60,
  catalyst: 15 * 60,
  'govtool-budget-archive': 15 * 60,
  'runtime-config': 0,
  handles: 0,
  discord: 0,
  gitlab: 0,
  openrouter: 0,
  notifications: 0,
};
