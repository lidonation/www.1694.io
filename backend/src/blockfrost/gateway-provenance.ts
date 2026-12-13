// GatewayProvenance, infrastructure wiki/reference/openapi/dbsync-gateway.yaml.
// The API and queue worker are built in separate package roots.
const uint = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;

export function hasGatewayProvenance(
  value: unknown,
  network: string | undefined,
  native = false,
  /** Indexed-view reads (governance search) carry no ledger-history attestation. */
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
      // A stale tip is labelled, never refused: pages show what the gateway has.
      (e.freshness === 'current' || e.freshness === 'stale')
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
