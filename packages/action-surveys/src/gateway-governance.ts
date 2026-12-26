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

export type GovernanceQuery = Record<
  string,
  string | number | readonly string[] | undefined
>;

/** The one gateway call the shared readers need; each app's client provides it. */
export interface GovernanceReader {
  readGatewayGovernance<T>(
    route: string,
    query?: GovernanceQuery,
  ): Promise<GatewayGovernanceEnvelope<T>>;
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

/** The URL of one governance read; a route that is not a plain path is refused. */
export function governanceUrl(
  base: string,
  route: string,
  query: GovernanceQuery,
): URL {
  if (!/^[a-z0-9-]+(?:\/[A-Za-z0-9_-]+)*$/.test(route))
    throw new GatewayGovernanceUnavailable(route, null);
  const url = new URL(`/api/v2/governance/${route}`, base);
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === 'string' || typeof value === 'number')
      url.searchParams.set(key, String(value));
    else for (const item of value ?? []) url.searchParams.append(key, item);
  }
  return url;
}

/** What a failed HTTP read tells operators: its status and the gateway's own code. */
export function governanceFailure(route: string, error: unknown) {
  const response = (
    error as {
      response?: {
        status?: unknown;
        data?: { status_code?: unknown; code?: unknown };
      };
    } | null
  )?.response;
  const status = response?.status;
  const code = response?.data?.code;
  return new GatewayGovernanceUnavailable(
    route,
    typeof status === 'number' ? status : null,
    response?.data?.status_code === status &&
      typeof code === 'string' &&
      /^[a-z_]{1,64}$/.test(code)
      ? code
      : undefined,
  );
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
