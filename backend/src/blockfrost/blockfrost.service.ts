import { HttpService } from '@nestjs/axios';
import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lastValueFrom } from 'rxjs';
import {
  gatewayEnvelope,
  GatewayGovernanceUnavailable,
  type GatewayGovernanceEnvelope,
} from './gateway-governance';
import { hasGatewayProvenance } from './gateway-provenance';
import { RequestBudget } from './request-budget';
import { BlockfrostUTXO } from 'src/miscellaneous/misc.types';
import type { HttpCacheOptions } from 'src/common/http/shared/http-cache-policy';

export const DREP_DIRECTORY_PAGE_SIZE = 100;
/** Blockfrost's default page size for address UTxOs. */
export const ADDRESS_UTXO_PAGE_SIZE = 100;
// Governance reads take their deadline from the caller's signal. Without one
// they get a default; with one, only a generous ceiling applies, so a caller's
// longer deadline (such as search's 8s) is never cut short.
const GATEWAY_GOVERNANCE_DEFAULT_TIMEOUT_MS = 8_000;
const GATEWAY_GOVERNANCE_MAX_TIMEOUT_MS = 30_000;

const GATEWAY_UPSTREAM = 'gateway';
const DAY = 24 * 60 * 60;

/**
 * Cache rules for the Blockfrost-compatible reads. Wallet, tip and submit
 * paths must always be live, or a transaction is built from spent UTxOs;
 * content-addressed records never change; everything else takes the gateway
 * default from HTTP_CACHE_TTLS.
 */
export const gatewayCachePolicy = (
  endpoint: string,
  live?: boolean,
): HttpCacheOptions | undefined => {
  const path = endpoint.split('?')[0];
  if (
    live ||
    /^\/(?:addresses|accounts)\//.test(path) ||
    /^\/(?:blocks|epochs)\/latest$/.test(path) ||
    path === '/tx/submit'
  )
    return { bypass: true };
  if (/^\/epochs\/latest\/parameters$/.test(path)) return { ttl: 5 * 60 };
  if (
    /^\/epochs\/\d+\/parameters$/.test(path) ||
    /^\/scripts\/[^/]+(?:\/json)?$/.test(path) ||
    /^\/blocks\/[0-9a-f]{64}$/.test(path) ||
    /^\/txs\//.test(path)
  )
    return { ttl: DAY };
  return undefined;
};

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

interface BlockfrostConfig {
  url: string;
  projectId: string;
}

interface RequestOptions {
  /** This GET is one of the OpenAPI Blockfrost-compatible reads. */
  compatibility?: 'list' | 'item';
  method: 'GET' | 'POST';
  endpoint: string;
  data?: any;
  headers?: Record<string, string>;
  live?: boolean;
}

@Injectable()
export class BlockfrostService {
  private readonly logger = new Logger(BlockfrostService.name);
  private readonly primaryConfig: BlockfrostConfig;

  constructor(
    private readonly configService: ConfigService,
    private readonly httpService: HttpService,
    private readonly budget: RequestBudget,
  ) {
    const gatewayUrl = this.configService
      .get<string>('CARDANO_API_URL')
      ?.trim();
    const gatewayProjectId = this.configService
      .get<string>('CARDANO_API_PROJECT_ID')
      ?.trim();
    if (!gatewayUrl || !gatewayProjectId)
      throw new Error(
        'CARDANO_API_URL and CARDANO_API_PROJECT_ID are required: chain data comes only from the Cardano gateway',
      );
    try {
      const parsedUrl = new URL(gatewayUrl);
      if (
        !/^https?:\/\//.test(gatewayUrl) ||
        parsedUrl.username ||
        parsedUrl.password ||
        gatewayUrl.includes('?') ||
        gatewayUrl.includes('#')
      ) {
        throw new Error('Invalid gateway base URL');
      }
    } catch {
      throw new Error(
        'CARDANO_API_URL must be an HTTP(S) base URL without credentials, query or fragment',
      );
    }
    this.primaryConfig = {
      url: gatewayUrl.replace(/\/+$/, ''),
      projectId: gatewayProjectId,
    };
  }

  /** Every Cardano read and submission goes to the one configured gateway. */
  private async request<T = any>(options: RequestOptions): Promise<T> {
    const config = this.primaryConfig;
    const scope = this.budget.scope();
    const dispatch = async (): Promise<T> => {
      for (let attempt = 0; ; attempt++) {
        await this.budget.acquire(scope, false);
        try {
          const url = config.url + options.endpoint;
          const settings = {
            headers: { project_id: config.projectId, ...options.headers },
            timeout: 30000,
            maxRedirects: 0,
            upstream: GATEWAY_UPSTREAM,
            cache: gatewayCachePolicy(options.endpoint, options.live),
          };
          const response = await lastValueFrom(
            options.method === 'GET'
              ? this.httpService.get(url, settings)
              : this.httpService.post(url, options.data, settings),
          );
          const body = response.data;
          if (
            options.compatibility &&
            !hasGatewayProvenance(
              body,
              this.configService.get<string>('CARDANO_NETWORK'),
            )
          )
            throw new HttpException('Invalid Cardano gateway envelope', 503);
          const data = options.compatibility ? body.data : body;
          if (
            options.compatibility &&
            Array.isArray(data) !== (options.compatibility === 'list')
          )
            throw new HttpException('Invalid Cardano gateway payload', 503);
          const amountField = /^\/governance\/dreps\/[^/?]+$/.test(
            options.endpoint,
          )
            ? 'amount'
            : /^\/accounts\/[^/?]+$/.test(options.endpoint)
              ? 'controlled_amount'
              : undefined;
          if (
            amountField &&
            ((options.compatibility &&
              typeof data?.[amountField] !== 'string') ||
              !/^\d+$/.test(String(data?.[amountField])) ||
              !Number.isFinite(Number(data[amountField])))
          )
            throw new HttpException('Invalid Cardano amount response', 503);
          return data as T;
        } catch (error) {
          const status = error?.response?.status;
          const transient = !status || (status >= 500 && status < 600);
          // Long Retry-After is handled as durable deferral, never an in-worker sleep.
          if (
            options.method === 'GET' &&
            transient &&
            !error?.response?.headers?.['retry-after'] &&
            attempt < 2
          ) {
            await new Promise((resolve) =>
              setTimeout(resolve, 250 * 2 ** attempt),
            );
            continue;
          }
          const failure = await this.budget.failure(scope, error);
          if (options.method === 'POST' && transient)
            throw new HttpException(
              {
                message:
                  'Transaction submission outcome unknown; reconcile its hash before retrying',
                code: 'SUBMISSION_OUTCOME_UNKNOWN',
              },
              503,
            );
          throw failure;
        }
      }
    };
    return dispatch();
  }

  /**
   * One native `/api/v2/governance` read, answered only from the gateway's
   * db-sync. A 503 means the route is off, stale or busy; it is reported as
   * GatewayGovernanceUnavailable and never recorded as a provider deferral,
   * which would pause every other Cardano read.
   */
  async readGatewayGovernance<T>(
    route: string,
    query: Record<string, string | number | readonly string[] | undefined> = {},
    signal?: AbortSignal,
    /** Per-caller cache rule; omitted uses governanceCachePolicy. */
    cache?: HttpCacheOptions,
  ): Promise<GatewayGovernanceEnvelope<T>> {
    if (!/^[a-z0-9-]+(?:\/[A-Za-z0-9_-]+)*$/.test(route))
      throw new GatewayGovernanceUnavailable(route, null);
    const endpoint = `/api/v2/governance/${route}`;
    const url = new URL(endpoint, this.primaryConfig.url);
    for (const [key, value] of Object.entries(query)) {
      if (typeof value === 'string' || typeof value === 'number')
        url.searchParams.set(key, String(value));
      else for (const item of value ?? []) url.searchParams.append(key, item);
    }
    signal?.throwIfAborted();
    await this.budget.acquire(this.budget.scope(), false);
    signal?.throwIfAborted();
    let data: unknown;
    try {
      const response = await lastValueFrom(
        this.httpService.get<unknown>(url.href, {
          headers: { project_id: this.primaryConfig.projectId },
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
      throw new GatewayGovernanceUnavailable(
        route,
        typeof status === 'number' ? status : null,
        response?.data?.status_code === status &&
          typeof code === 'string' &&
          /^[a-z_]{1,64}$/.test(code)
          ? code
          : undefined,
      );
    }
    return gatewayEnvelope<T>(
      route,
      data,
      this.configService.get<string>('CARDANO_NETWORK'),
      query.page !== undefined,
    );
  }

  async readGatewayLiveStake(signal?: AbortSignal): Promise<unknown> {
    const route = 'drep-live-stake';
    const network = this.configService.get<string>('CARDANO_NETWORK');
    if (network !== 'mainnet' && network !== 'preview')
      throw new GatewayGovernanceUnavailable(route, null);
    signal?.throwIfAborted();
    await this.budget.acquire(this.budget.scope(), false);
    signal?.throwIfAborted();
    const response = await lastValueFrom(
      this.httpService.get<unknown>(
        new URL(`/api/v2/governance/${route}`, this.primaryConfig.url).href,
        {
          headers: { project_id: this.primaryConfig.projectId },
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

  async getGatewayDrepVotingData(
    route: 'drep-voting-record' | 'drep-vote-anchor',
    query: string,
    voterId?: string,
  ): Promise<unknown> {
    if (
      voterId !== undefined &&
      !/^drep(?:_script)?1[a-z0-9]{1,80}$/.test(voterId)
    ) {
      throw new HttpException('Invalid DRep credential', 400);
    }
    const endpoint = `/api/v2/governance/${route}${voterId === undefined ? '' : `/${voterId}`}`;
    const url = new URL(endpoint, this.primaryConfig.url);
    url.search = query;
    const scope = this.budget.scope();
    await this.budget.acquire(scope, false);
    try {
      const response = await lastValueFrom(
        this.httpService.get<unknown>(url.href, {
          headers: { project_id: this.primaryConfig.projectId },
          timeout: 3000,
          maxRedirects: 0,
          upstream: GATEWAY_UPSTREAM,
          maxContentLength: 2 * 1024 * 1024,
        }),
      );
      const envelope = gatewayEnvelope<Record<string, unknown>>(
        route,
        response.data,
        this.configService.get<string>('CARDANO_NETWORK'),
      );
      if (Array.isArray(envelope.data))
        throw new GatewayGovernanceUnavailable(route, 200);
      const indexed = { ...envelope.data, history: envelope.history };
      return route === 'drep-vote-anchor'
        ? indexed
        : {
            ...indexed,
            epoch: envelope.epoch,
            updated_at: envelope.updated_at,
          };
    } catch (error: unknown) {
      // This dedicated reader returns 503 when busy or unattested; recording that
      // as a provider deferral would block every other Cardano read for a minute.
      const status = (error as { response?: { status?: unknown } } | null)
        ?.response?.status;
      if (status === 400)
        throw new HttpException('Cardano request rejected', 400);
      // A 404 is an answer (a DRep the record has never seen), not an outage.
      if (status !== 404)
        this.logger.warn(
          `Gateway ${route} unavailable status=${typeof status === 'number' ? status : 'none'}`,
        );
      // The cause keeps the gateway status, so a caller can tell an unknown DRep (404).
      throw new HttpException('Gateway voting data is unavailable', 503, {
        cause: new GatewayGovernanceUnavailable(
          route,
          typeof status === 'number' ? status : null,
        ),
      });
    }
  }

  get gatewayDrepDirectorySnapshotNetwork(): 'preview' | 'mainnet' | null {
    const network = this.configService.get<string>('CARDANO_NETWORK');
    return network === 'preview' || network === 'mainnet' ? network : null;
  }

  async readGatewayDrepProfile(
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
    return this.readGatewayCompatibility(
      `/governance/dreps/${drepId}${suffix}`,
      signal,
    );
  }

  private async readGatewayCompatibility(
    endpoint: string,
    signal: AbortSignal,
  ): Promise<unknown> {
    const scope = this.budget.scope();
    signal.throwIfAborted();
    await this.budget.acquire(scope, false);
    signal.throwIfAborted();
    const response = await lastValueFrom(
      this.httpService.get<unknown>(this.primaryConfig.url + endpoint, {
        headers: { project_id: this.primaryConfig.projectId },
        signal,
        maxRedirects: 0,
        maxContentLength: 4 * 1024 * 1024,
        upstream: GATEWAY_UPSTREAM,
      }),
    );
    if (
      !hasGatewayProvenance(
        response.data,
        this.configService.get<string>('CARDANO_NETWORK'),
      )
    )
      throw new GatewayGovernanceUnavailable('drep-profile', 200);
    return response.data.data;
  }

  async getLatestBlock() {
    return this.request({
      method: 'GET',
      endpoint: '/blocks/latest',
    });
  }

  async getBlock(hash: string) {
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error('Invalid block hash');
    return this.request({
      method: 'GET',
      endpoint: `/blocks/${hash}`,
    });
  }

  async getLatestEpoch() {
    return this.request({
      method: 'GET',
      compatibility: 'item',
      endpoint: '/epochs/latest',
    });
  }

  async getAddressDetails(address: string): Promise<unknown> {
    return this.request({
      method: 'GET',
      endpoint: `/addresses/${encodeURIComponent(address)}`,
    });
  }

  async getAddressUtxos(address: string, page = 1): Promise<BlockfrostUTXO[]> {
    return await this.request<BlockfrostUTXO[]>({
      method: 'GET',
      endpoint: `/addresses/${address}/utxos${page > 1 ? `?page=${page}` : ''}`,
    });
  }

  async getEpochParameters(epoch?: number) {
    if (epoch !== undefined && (!Number.isSafeInteger(epoch) || epoch < 0)) {
      throw new HttpException('Invalid epoch', 400);
    }
    return this.request({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/epochs/${epoch ?? 'latest'}/parameters`,
    });
  }

  async getStakeAddressInfo(stakeAddress: string) {
    return this.request({
      method: 'GET',
      endpoint: `/accounts/${stakeAddress}`,
    });
  }

  /** Script type (`timelock`, `plutusV1`…) for a script hash seen on chain. */
  async getScript(scriptHash: string): Promise<{ type: string }> {
    if (!/^[0-9a-f]{56}$/.test(scriptHash))
      throw new HttpException('Invalid script hash', 400);
    return this.request({
      method: 'GET',
      endpoint: `/scripts/${scriptHash}`,
    });
  }

  async getNativeScript(scriptHash: string): Promise<unknown> {
    if (!/^[0-9a-f]{56}$/.test(scriptHash))
      throw new HttpException('Invalid script hash', 400);
    return this.request<unknown>({
      method: 'GET',
      endpoint: `/scripts/${scriptHash}/json`,
    });
  }

  async getAddressesRelatedToStakeAddress(stakeAddress: string) {
    return this.request({
      method: 'GET',
      endpoint: `/accounts/${stakeAddress}/addresses`,
    });
  }

  async submitTransaction(transactionCbor: string) {
    if (!transactionCbor) {
      throw new HttpException('Transaction CBOR is required', 400);
    }

    return this.request({
      method: 'POST',
      endpoint: '/tx/submit',
      data: Buffer.from(transactionCbor, 'hex'),
      headers: {
        'Content-Type': 'application/cbor',
      },
    });
  }

  /** A pool ever registered; 404 when the chain has never seen it. */
  async getPool(poolId: string) {
    if (!/^pool1[a-z0-9]{1,80}$/.test(poolId))
      throw new HttpException('Invalid pool id', 400);
    return this.request<unknown>({
      method: 'GET',
      endpoint: `/pools/${poolId}`,
    });
  }

  /** The pool's newest registration or retirement certificate first. */
  async getPoolUpdates(poolId: string) {
    if (!/^pool1[a-z0-9]{1,80}$/.test(poolId))
      throw new HttpException('Invalid pool id', 400);
    return this.request<unknown>({
      method: 'GET',
      endpoint: `/pools/${poolId}/updates?order=desc&count=1`,
    });
  }

  async getPoolRetirements(txHash: string) {
    if (!/^[0-9a-f]{64}$/.test(txHash))
      throw new HttpException('Invalid transaction hash', 400);
    return this.request<unknown>({
      method: 'GET',
      endpoint: `/txs/${txHash}/pool_retires`,
    });
  }

  async getDRepInfo(drepId: string) {
    return this.request({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/governance/dreps/${drepId}`,
    });
  }

  /** A pool's registered metadata (name, ticker…); `{}`-like when it has none. */
  async getPoolMetadata(poolId: string): Promise<unknown> {
    if (!/^pool1[02-9ac-hj-np-z]{51}$/.test(poolId))
      throw new HttpException('Invalid pool ID', 400);
    return this.request<unknown>({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/pools/${poolId}/metadata`,
    });
  }

  async getDRepUpdates(drepId: string, page: number, count: number) {
    return this.request<unknown>({
      method: 'GET',
      compatibility: 'list',
      endpoint: `/governance/dreps/${encodeURIComponent(drepId)}/updates?page=${page}&count=${count}&order=desc`,
    });
  }

  async getDRepMetadata(drepId: string) {
    return this.request({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/governance/dreps/${drepId}/metadata`,
    });
  }

  async getDRepDelegators(
    drepId: string,
    page = 1,
    count = 100,
    order = 'asc',
  ) {
    return this.request({
      method: 'GET',
      compatibility: 'list',
      endpoint: `/governance/dreps/${drepId}/delegators?page=${page}&count=${count}&order=${order}`,
    });
  }

  async getProposal(txHash: string, certIndex: number) {
    return this.request({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/governance/proposals/${txHash}/${certIndex}`,
    });
  }

  /** One page of a treasury action's withdrawals; rows are validated by the caller. */
  async getProposalWithdrawals(
    txHash: string,
    certIndex: number,
    page: number,
    count: number,
  ): Promise<unknown[]> {
    return this.request<unknown[]>({
      method: 'GET',
      compatibility: 'list',
      endpoint: `/governance/proposals/${txHash}/${certIndex}/withdrawals?page=${page}&count=${count}`,
    });
  }

  async getProposalVotes(
    txHash: string,
    certIndex: number,
    page = 1,
    count = 100,
    order = 'asc',
  ) {
    return this.request({
      method: 'GET',
      compatibility: 'list',
      endpoint: `/governance/proposals/${txHash}/${certIndex}/votes?page=${page}&count=${count}&order=${order}`,
    });
  }

  async getAllDRepsWithPagination(page = 1, count = 100, order = 'asc') {
    return this.request({
      method: 'GET',
      compatibility: 'list',
      endpoint: `/governance/dreps?page=${page}&count=${count}&order=${order}`,
    });
  }

  async getDRepVotes(drepId: string, page = 1, count = 100, order = 'asc') {
    return this.request({
      method: 'GET',
      compatibility: 'list',
      endpoint: `/governance/dreps/${drepId}/votes?page=${page}&count=${count}&order=${order}`,
    });
  }

  /** `live` skips the day-long cache, which would hide a rollback. */
  async getTransaction(txHash: string, live = false) {
    return this.request({
      method: 'GET',
      endpoint: `/txs/${txHash}`,
      live,
    });
  }

  async getEpoch(epochNumber: number | 'latest') {
    return this.request({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/epochs/${epochNumber}`,
    });
  }
}
