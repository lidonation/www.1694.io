import { hasGatewayProvenance } from './gateway-provenance';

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
    readonly code?: string,
  ) {
    super(
      `Gateway governance route ${route} unavailable (${status ?? 'no response'})`,
    );
    this.name = 'GatewayGovernanceUnavailable';
  }
}

/** The live list reads we consume must not turn a missing continuation into EOF. */
const liveList =
  /^(?:activity\/events|votes|proposals|spo-distribution\/\d+|drep-distribution\/\d+\/dreps|stake\/[^/]+\/delegations|search)$/;

/** How much provenance a native read accepts beyond a current, verified tip. */
export interface GatewayReadOptions {
  /** Accept a current answer whose history has no completeness attestation. */
  history?: 'unverified';
}

export function gatewayEnvelope<T>(
  route: string,
  value: unknown,
  network: string | undefined,
  options: GatewayReadOptions = {},
): GatewayGovernanceEnvelope<T> {
  if (
    !hasGatewayProvenance(
      value,
      network,
      true,
      options.history === 'unverified',
    )
  )
    throw new GatewayGovernanceUnavailable(route, 200);
  if (
    liveList.test(route) &&
    value.next_cursor !== null &&
    !(
      typeof value.next_cursor === 'string' &&
      /^[A-Za-z0-9._~-]{1,1024}$/.test(value.next_cursor)
    )
  )
    throw new GatewayGovernanceUnavailable(route, 200);
  return value as unknown as GatewayGovernanceEnvelope<T>;
}
