// GatewayProvenance, infrastructure wiki/reference/openapi/dbsync-gateway.yaml.
// The API and queue worker are built in separate package roots.
const uint = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;

/**
 * `native` answers must be current and history-verified; `unverifiedHistory`
 * still requires a current tip but accepts a route that has no history
 * completeness attestation (the governance activity routes).
 */
export function hasGatewayProvenance(
  value: unknown,
  network: string | undefined,
  native = false,
  unverifiedHistory = false,
): value is Record<string, unknown> & { data: object } {
  if (!value || typeof value !== 'object') return false;
  const e = value as Record<string, unknown>;
  if (
    (network !== 'mainnet' && network !== 'preview') ||
    e.network !== network ||
    !e.data ||
    typeof e.data !== 'object'
  )
    return false;
  if (e.source === 'dbsync')
    return (
      uint(e.epoch) &&
      uint(e.slot) &&
      (e.block_height === null || uint(e.block_height)) &&
      typeof e.updated_at === 'string' &&
      Number.isFinite(Date.parse(e.updated_at)) &&
      (e.history === 'verified' ||
        ((!native || unverifiedHistory) && e.history === 'unverified')) &&
      (e.freshness === 'current' || (!native && e.freshness === 'stale'))
    );
  return (
    !native &&
    (e.source === 'koios' || e.source === 'blockfrost') &&
    e.epoch === null &&
    e.slot === null &&
    e.block_height === null &&
    e.updated_at === null &&
    e.history === 'unknown' &&
    e.freshness === 'unknown'
  );
}
