import { hasGatewayProvenance } from './gateway-provenance';

/**
 * The gateway's native `/api/v2/governance` reads, served only from our db-sync.
 * Unlike the Blockfrost-compatible `/api/v0` routes they never fall back to an
 * upstream: a route that is switched off or over budget answers 503. A tip more
 * than 15 minutes old is served and labelled `stale`.
 */
export interface GatewayGovernanceEnvelope<T> {
  source: 'dbsync';
  history: 'verified' | 'unverified';
  freshness: 'current' | 'stale';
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
  /^(?:activity\/events|votes|proposals|drep-distribution\/\d+\/dreps|stake\/[^/]+\/delegations|dreps\/[^/]+\/delegat(?:or|ion)s|search|treasury\/donations)$/;

/** Routes whose contract has no history completeness attestation. */
const unverifiedHistory =
  /^(?:drep-voting-record(?:\/[A-Za-z0-9_-]+)?|drep-vote-anchor(?:\/[A-Za-z0-9_-]+)?|search|treasury\/donations|activity\/events|activity\/epochs\/\d+|proposals\/[0-9a-f]{64}\/\d+\/(?:voters|turnout))$/;

export function gatewayEnvelope<T>(
  route: string,
  value: unknown,
  network: string | undefined,
  numbered = false,
): GatewayGovernanceEnvelope<T> {
  // Only routes with an indexed-view contract may return unverified history.
  if (
    !hasGatewayProvenance(value, network, true, unverifiedHistory.test(route))
  )
    throw new GatewayGovernanceUnavailable(route, 200);
  if (
    liveList.test(route) &&
    !(numbered && (route === 'search' || route === 'proposals')) &&
    value.next_cursor !== null &&
    !(
      typeof value.next_cursor === 'string' &&
      /^[A-Za-z0-9._~-]{1,1024}$/.test(value.next_cursor)
    )
  )
    throw new GatewayGovernanceUnavailable(route, 200);
  return value as unknown as GatewayGovernanceEnvelope<T>;
}

/** Authority and key-trust decisions need the chain as it is now, never a lagging tip. */
export function requireCurrentTip<T>(
  route: string,
  answer: GatewayGovernanceEnvelope<T>,
): GatewayGovernanceEnvelope<T> {
  if (answer.freshness !== 'current')
    throw new GatewayGovernanceUnavailable(route, 200, 'stale_tip');
  return answer;
}
