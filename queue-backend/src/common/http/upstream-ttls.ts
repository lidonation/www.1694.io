// This app's upstream cache defaults; the client itself lives in
// packages/http-client (copied here as ./shared by `pnpm shared`).
/**
 * Upstream defaults. Content-addressed or slow-moving sources keep answers
 * longer; anything that sends messages or acts for a user never caches.
 */
export const UPSTREAM_TTLS: Readonly<Record<string, number>> = {
  // Workers record snapshots and sync state: those reads must be live, and
  // UpstreamHttp already keeps its own conditional-request cache.
  gateway: 0,
  ekklesia: 0,
  'intersect-proposal-module': 0,
  slack: 0,
  notifications: 0,
  discord: 0,
  signal: 0,
  'runtime-config': 0,
  // Content-addressed, so a copy never goes stale.
  ipfs: 24 * 60 * 60,
};
