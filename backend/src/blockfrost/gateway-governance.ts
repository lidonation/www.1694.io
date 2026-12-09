/**
 * The gateway's native `/api/v2/governance` reads, served only from our db-sync.
 * Unlike the Blockfrost-compatible `/api/v0` routes they never fall back to an
 * upstream: a route that is switched off, stale or over budget answers 503.
 */
export interface GatewayGovernanceEnvelope<T> {
  source: 'dbsync';
  /** Indexed tip the whole answer was read at. */
  epoch: number;
  block_height: number | null;
  slot: number;
  updated_at: string;
  data: T;
  next_cursor?: string | null;
}

/** A native read the gateway could not answer; retry later, never substitute. */
export class GatewayGovernanceUnavailable extends Error {
  constructor(
    readonly route: string,
    readonly status: number | null,
  ) {
    super(
      `Gateway governance route ${route} unavailable (${status ?? 'no response'})`,
    );
    this.name = 'GatewayGovernanceUnavailable';
  }
}

const tipNumber = (v: unknown) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

/** Rejects anything that is not a db-sync envelope, so a passthrough 200 cannot pass. */
export function gatewayEnvelope<T>(
  route: string,
  value: unknown,
): GatewayGovernanceEnvelope<T> {
  const e = value as Partial<GatewayGovernanceEnvelope<T>> | null;
  if (
    !e ||
    typeof e !== 'object' ||
    e.source !== 'dbsync' ||
    !tipNumber(e.epoch) ||
    (!tipNumber(e.block_height) &&
      !(route === 'search' && e.block_height === null)) ||
    !tipNumber(e.slot) ||
    typeof e.updated_at !== 'string' ||
    !('data' in e) ||
    e.data === null ||
    typeof e.data !== 'object'
  )
    throw new GatewayGovernanceUnavailable(route, 200);
  return e as GatewayGovernanceEnvelope<T>;
}
