import type { HttpService } from '@nestjs/axios';
import { lastValueFrom } from 'rxjs';
import type { HttpCacheOptions } from '../../common/http/shared/http-cache-policy';
import {
  gatewayEnvelope,
  GatewayGovernanceUnavailable,
  governanceFailure,
  governanceUrl,
  type GatewayGovernanceEnvelope,
  type GovernanceQuery,
} from '../../action-surveys/shared/gateway-governance';
import { hasGatewayProvenance } from '../../action-surveys/shared/gateway-provenance';

// Governance reads take their deadline from the caller's signal. Without one
// they get a default; with one, only a generous ceiling applies, so a caller's
// longer deadline (such as search's 8s) is never cut short.
const GATEWAY_GOVERNANCE_DEFAULT_TIMEOUT_MS = 8_000;
const GATEWAY_GOVERNANCE_MAX_TIMEOUT_MS = 30_000;

const GATEWAY_UPSTREAM = 'gateway';

/**
 * Cache rules for governance reads. The gateway stamps `freshness` into the
 * body, so a cached copy still says `current` and passes requireCurrentTip.
 * Reads that decide what a voter sees next must never be cached: the chain
 * tip, vote rows (Voting Center queue, replies, vote notices), an action's
 * live counts (tally, voters, turnout; GatewayVotes keeps its own short TTL)
 * and any `latest=true` lookup. Everything else takes the gateway default
 * unless the caller passes its own rule (Pulse uses 60s).
 */
const LIVE_ACTION_ROUTE =
  /^proposals\/[0-9a-f]{64}\/\d+\/(?:tally|voters|turnout)$/;

export const governanceCachePolicy = (
  route: string,
  query: Readonly<Record<string, unknown>> = {},
): HttpCacheOptions | undefined =>
  route === 'tip' ||
  route === 'votes' ||
  route.startsWith('votes/') ||
  LIVE_ACTION_ROUTE.test(route) ||
  query.latest === 'true'
    ? { bypass: true }
    : undefined;

/** The gateway's governance reads. Each app's BlockfrostService wraps one with its own budget. */
export class GatewayClient {
  constructor(
    private readonly target: { url: string; projectId: string },
    private readonly network: () => string | undefined,
    private readonly http: HttpService,
    /** Resolves when the app's request budget lets one more read through. */
    private readonly admit: () => Promise<void>,
  ) {}

  /**
   * One native `/api/v2/governance` read, answered only from the gateway's
   * db-sync. A 503 means the route is off, stale or busy; it is reported as
   * GatewayGovernanceUnavailable and never recorded as a provider deferral,
   * which would pause every other Cardano read.
   */
  async readGovernance<T>(
    route: string,
    query: GovernanceQuery = {},
    signal?: AbortSignal,
    /** Per-caller cache rule; omitted uses governanceCachePolicy. */
    cache?: HttpCacheOptions,
  ): Promise<GatewayGovernanceEnvelope<T>> {
    const url = governanceUrl(this.target.url, route, query);
    signal?.throwIfAborted();
    await this.admit();
    signal?.throwIfAborted();
    let data: unknown;
    try {
      const response = await lastValueFrom(
        this.http.get<unknown>(url.href, {
          headers: { project_id: this.target.projectId },
          timeout: signal
            ? GATEWAY_GOVERNANCE_MAX_TIMEOUT_MS
            : GATEWAY_GOVERNANCE_DEFAULT_TIMEOUT_MS,
          signal,
          upstream: GATEWAY_UPSTREAM,
          cache: cache ?? governanceCachePolicy(route, query),
          maxRedirects: 0,
          maxContentLength: 8 * 1024 * 1024,
        }),
      );
      data = response.data;
    } catch (error: unknown) {
      throw governanceFailure(route, error);
    }
    return gatewayEnvelope<T>(
      route,
      data,
      this.network(),
      query.page !== undefined,
    );
  }

  async readLiveStake(signal?: AbortSignal): Promise<unknown> {
    const route = 'drep-live-stake';
    const network = this.network();
    if (network !== 'mainnet' && network !== 'preview')
      throw new GatewayGovernanceUnavailable(route, null);
    signal?.throwIfAborted();
    await this.admit();
    signal?.throwIfAborted();
    const response = await lastValueFrom(
      this.http.get<unknown>(
        new URL(`/api/v2/governance/${route}`, this.target.url).href,
        {
          headers: { project_id: this.target.projectId },
          timeout: 1500,
          signal,
          maxRedirects: 0,
          upstream: GATEWAY_UPSTREAM,
          // Live stake is read for its freshness; never answer it from cache.
          cache: { bypass: true },
          maxContentLength: 4 * 1024 * 1024,
        },
      ),
    );
    const data = response.data;
    if (
      !data ||
      typeof data !== 'object' ||
      !('network' in data) ||
      data.network !== network
    )
      throw new GatewayGovernanceUnavailable(route, 200);
    return data;
  }

  async readDrepProfile(
    drepId: string,
    resource: 'detail' | 'metadata',
    signal: AbortSignal,
  ): Promise<unknown> {
    if (
      !/^(?:drep1[a-z0-9]{53}|drep_always_(?:abstain|no_confidence))$/.test(
        drepId,
      )
    ) {
      throw new GatewayGovernanceUnavailable('drep-profile', null);
    }
    const suffix = resource === 'metadata' ? '/metadata' : '';
    return this.readCompatibility(
      `/governance/dreps/${drepId}${suffix}`,
      signal,
    );
  }

  private async readCompatibility(
    endpoint: string,
    signal: AbortSignal,
  ): Promise<unknown> {
    signal.throwIfAborted();
    await this.admit();
    signal.throwIfAborted();
    const response = await lastValueFrom(
      this.http.get<unknown>(this.target.url + endpoint, {
        headers: { project_id: this.target.projectId },
        signal,
        maxRedirects: 0,
        maxContentLength: 4 * 1024 * 1024,
        upstream: GATEWAY_UPSTREAM,
      }),
    );
    if (!hasGatewayProvenance(response.data, this.network()))
      throw new GatewayGovernanceUnavailable('drep-profile', 200);
    return response.data.data;
  }
}
