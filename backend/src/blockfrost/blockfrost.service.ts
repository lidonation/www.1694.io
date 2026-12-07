import { HttpService } from '@nestjs/axios';
import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lastValueFrom } from 'rxjs';
import {
  gatewayEnvelope,
  GatewayGovernanceUnavailable,
  type GatewayGovernanceEnvelope,
} from './gateway-governance';
import { RequestBudget, ProviderDeferred } from './request-budget';
import { BlockfrostUTXO } from 'src/miscellaneous/misc.types';

export const DREP_DIRECTORY_PAGE_SIZE = 100;
/** Blockfrost's default page size for address UTxOs. */
export const ADDRESS_UTXO_PAGE_SIZE = 100;

interface BlockfrostConfig {
  url: string;
  projectId: string;
}

interface RequestOptions {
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
  private readonly gatewayMode: boolean;
  private readonly fallbackConfig?: BlockfrostConfig;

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
    if (Boolean(gatewayUrl) !== Boolean(gatewayProjectId)) {
      throw new Error(
        'CARDANO_API_URL and CARDANO_API_PROJECT_ID must be configured together',
      );
    }

    if (gatewayUrl) {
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
    }

    this.gatewayMode = Boolean(gatewayUrl);
    this.primaryConfig = gatewayUrl
      ? { url: gatewayUrl.replace(/\/+$/, ''), projectId: gatewayProjectId }
      : {
          url: this.configService.get<string>('BLOCKFROST_NETWORK_URL') || '',
          projectId:
            this.configService.get<string>('BLOCKFROST_NETWORK_PROJECT_ID') ||
            '',
        };

    this.fallbackConfig = gatewayUrl
      ? undefined
      : {
          url:
            this.configService.get<string>('BLOCKFROST_NETWORK_URL_FALLBACK') ||
            '',
          projectId:
            this.configService.get<string>(
              'BLOCKFROST_NETWORK_PROJECT_ID_FALLBACK',
            ) || '',
        };
    this.logger.log(
      `Cardano routing configured gateway=${Boolean(gatewayUrl)} fallbackIndependent=${Boolean(this.fallbackConfig?.url) && this.scope(this.primaryConfig, { method: 'GET', endpoint: '' }) !== this.scope(this.fallbackConfig, { method: 'GET', endpoint: '' })}`,
    );
  }

  private scope(config: BlockfrostConfig, options: RequestOptions): string {
    const route = config === this.primaryConfig ? 'primary' : 'fallback';
    return this.budget.scope(
      route,
      options.headers?.project_id || config.projectId,
    );
  }

  private async executeWithFallback<T = any>(
    options: RequestOptions,
  ): Promise<T> {
    try {
      return await this.makeRequest<T>(this.primaryConfig, options);
    } catch (error) {
      // POST outcomes may be ambiguous: never retry or fail over a submission.
      if (options.method !== 'GET' || !(error instanceof ProviderDeferred))
        throw error;
      if (
        !this.fallbackConfig?.url ||
        this.scope(this.primaryConfig, options) ===
          this.scope(this.fallbackConfig, options)
      )
        throw error;
      return this.makeRequest<T>(this.fallbackConfig, options);
    }
  }

  private async makeRequest<T>(
    config: BlockfrostConfig,
    options: RequestOptions,
  ): Promise<T> {
    const scope = this.scope(config, options);
    const dispatch = async (): Promise<T> => {
      for (let attempt = 0; ; attempt++) {
        await this.budget.acquire(scope, false);
        try {
          const url = config.url + options.endpoint;
          const settings = {
            headers: { project_id: config.projectId, ...options.headers },
            timeout: 30000,
            maxRedirects: 0,
          };
          const response = await lastValueFrom(
            options.method === 'GET'
              ? this.httpService.get(url, settings)
              : this.httpService.post(url, options.data, settings),
          );
          const listRequest =
            /^\/governance\/(dreps|proposals)(\?|$)/.test(options.endpoint) ||
            /\/(delegators|votes)\?/.test(options.endpoint);
          if (listRequest && !Array.isArray(response.data))
            throw new HttpException('Invalid Cardano list response', 503);
          const amountField = /^\/governance\/dreps\/[^/?]+$/.test(
            options.endpoint,
          )
            ? 'amount'
            : /^\/accounts\/[^/?]+$/.test(options.endpoint)
              ? 'controlled_amount'
              : undefined;
          if (
            amountField &&
            (!/^\d+$/.test(String(response.data?.[amountField])) ||
              !Number.isFinite(Number(response.data[amountField])))
          )
            throw new HttpException('Invalid Cardano amount response', 503);
          return response.data as T;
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
    query: Record<string, string | number> = {},
    signal?: AbortSignal,
  ): Promise<GatewayGovernanceEnvelope<T>> {
    if (!this.gatewayMode || !/^[a-z0-9-]+(?:\/[A-Za-z0-9_-]+)*$/.test(route))
      throw new GatewayGovernanceUnavailable(route, null);
    const endpoint = `/api/v2/governance/${route}`;
    const url = new URL(endpoint, this.primaryConfig.url);
    for (const [key, value] of Object.entries(query))
      url.searchParams.set(key, String(value));
    signal?.throwIfAborted();
    await this.budget.acquire(
      this.scope(this.primaryConfig, { method: 'GET', endpoint }),
      false,
    );
    signal?.throwIfAborted();
    let data: unknown;
    try {
      const response = await lastValueFrom(
        this.httpService.get<unknown>(url.href, {
          headers: { project_id: this.primaryConfig.projectId },
          timeout: 3000,
          signal,
          maxRedirects: 0,
          maxContentLength: 8 * 1024 * 1024,
        }),
      );
      data = response.data;
    } catch (error: unknown) {
      const status = (error as { response?: { status?: unknown } } | null)
        ?.response?.status;
      throw new GatewayGovernanceUnavailable(
        route,
        typeof status === 'number' ? status : null,
      );
    }
    return gatewayEnvelope<T>(route, data);
  }

  /** COMMITTEE_GATEWAY: tallies read committee state from the gateway, not the synced tables. */
  get gatewayCommitteeEnabled(): boolean {
    return (
      this.gatewayMode &&
      this.configService.get<string>('COMMITTEE_GATEWAY') === 'true'
    );
  }

  get gatewayDrepVotesEnabled(): boolean {
    return this.configService.get<string>('DREP_VOTES_GATEWAY') === 'true';
  }

  async getGatewayDrepVotingData(
    route: 'drep-voting-record' | 'drep-vote-anchor',
    query: string,
    voterId?: string,
  ): Promise<unknown> {
    if (!this.configService.get<string>('CARDANO_API_URL')?.trim()) {
      throw new HttpException('Cardano gateway is not configured', 503);
    }
    if (
      voterId !== undefined &&
      !/^drep(?:_script)?1[a-z0-9]{1,80}$/.test(voterId)
    ) {
      throw new HttpException('Invalid DRep credential', 400);
    }
    const endpoint = `/api/v2/governance/${route}${voterId === undefined ? '' : `/${voterId}`}`;
    const url = new URL(endpoint, this.primaryConfig.url);
    url.search = query;
    const scope = this.scope(this.primaryConfig, { method: 'GET', endpoint });
    await this.budget.acquire(scope, false);
    try {
      const response = await lastValueFrom(
        this.httpService.get<unknown>(url.href, {
          headers: { project_id: this.primaryConfig.projectId },
          timeout: 3000,
          maxRedirects: 0,
          maxContentLength: 2 * 1024 * 1024,
        }),
      );
      return response.data;
    } catch (error: unknown) {
      // This dedicated reader returns 503 when busy or unattested; recording that
      // as a provider deferral would block every other Cardano read for a minute.
      const status = (error as { response?: { status?: unknown } } | null)
        ?.response?.status;
      if (status === 400)
        throw new HttpException('Cardano request rejected', 400);
      this.logger.warn(
        `Gateway ${route} unavailable status=${typeof status === 'number' ? status : 'none'}`,
      );
      throw new HttpException('Gateway voting data is unavailable', 503);
    }
  }

  get usesCardanoGateway(): boolean {
    return this.gatewayMode;
  }

  get gatewayDrepProfileEnabled(): boolean {
    return (
      this.gatewayMode &&
      this.configService.get<string>('DREP_PROFILE_GATEWAY', 'true') === 'true'
    );
  }

  get gatewayDrepDirectorySnapshotNetwork(): 'preview' | 'mainnet' | null {
    if (
      !this.gatewayMode ||
      this.configService.get<string>('DREP_DIRECTORY_SNAPSHOT_GATEWAY') !==
        'true'
    )
      return null;
    const network = this.configService.get<string>('CARDANO_NETWORK');
    return network === 'preview' || network === 'mainnet' ? network : null;
  }

  get gatewayDrepDirectoryEnabled(): boolean {
    return (
      this.gatewayMode &&
      this.configService.get<string>('DREP_DIRECTORY_GATEWAY') === 'true'
    );
  }

  async readGatewayDrepDirectoryPage(
    page: number,
    signal: AbortSignal,
  ): Promise<unknown> {
    if (!this.gatewayDrepDirectoryEnabled)
      throw new GatewayGovernanceUnavailable('dreps', null);
    return this.readGatewayCompatibility(
      `/governance/dreps?count=${DREP_DIRECTORY_PAGE_SIZE}&page=${page}&order=asc`,
      signal,
    );
  }

  async readGatewayDrepProfile(
    drepId: string,
    resource: 'detail' | 'metadata',
    signal: AbortSignal,
  ): Promise<unknown> {
    if (
      !this.gatewayDrepProfileEnabled ||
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
    const scope = this.scope(this.primaryConfig, { method: 'GET', endpoint });
    signal.throwIfAborted();
    await this.budget.acquire(scope, false);
    signal.throwIfAborted();
    const response = await lastValueFrom(
      this.httpService.get<unknown>(this.primaryConfig.url + endpoint, {
        headers: { project_id: this.primaryConfig.projectId },
        signal,
        maxRedirects: 0,
        maxContentLength: 4 * 1024 * 1024,
      }),
    );
    return response.data;
  }

  async getLatestBlock() {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: '/blocks/latest',
    });
  }

  async getLatestEpoch() {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: '/epochs/latest',
    });
  }

  async getAddressUtxos(address: string, page = 1): Promise<BlockfrostUTXO[]> {
    return await this.executeWithFallback<BlockfrostUTXO[]>({
      method: 'GET',
      endpoint: `/addresses/${address}/utxos${page > 1 ? `?page=${page}` : ''}`,
    });
  }

  async getEpochParameters(epoch?: number) {
    if (epoch !== undefined && (!Number.isSafeInteger(epoch) || epoch < 0)) {
      throw new HttpException('Invalid epoch', 400);
    }
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/epochs/${epoch ?? 'latest'}/parameters`,
    });
  }

  async getStakeAddressInfo(stakeAddress: string) {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/accounts/${stakeAddress}`,
    });
  }

  /** Script type (`timelock`, `plutusV1`…) for a script hash seen on chain. */
  async getScript(scriptHash: string): Promise<{ type: string }> {
    if (!/^[0-9a-f]{56}$/.test(scriptHash))
      throw new HttpException('Invalid script hash', 400);
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/scripts/${scriptHash}`,
    });
  }

  async getAddressesRelatedToStakeAddress(stakeAddress: string) {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/accounts/${stakeAddress}/addresses`,
    });
  }

  async submitTransaction(transactionCbor: string) {
    if (!transactionCbor) {
      throw new HttpException('Transaction CBOR is required', 400);
    }

    return this.executeWithFallback({
      method: 'POST',
      endpoint: '/tx/submit',
      data: Buffer.from(transactionCbor, 'hex'),
      headers: {
        'Content-Type': 'application/cbor',
      },
    });
  }

  async getAllDReps() {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: '/governance/dreps',
    });
  }

  async getDRepInfo(drepId: string) {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/governance/dreps/${drepId}`,
    });
  }

  async getDRepMetadata(drepId: string) {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/governance/dreps/${drepId}/metadata`,
    });
  }

  async getDRepDelegators(
    drepId: string,
    page = 1,
    count = 100,
    order = 'asc',
  ) {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/governance/dreps/${drepId}/delegators?page=${page}&count=${count}&order=${order}`,
    });
  }

  async getAllProposals(page = 1, count = 100, order = 'asc') {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/governance/proposals?page=${page}&count=${count}&order=${order}`,
    });
  }

  async getProposal(txHash: string, certIndex: number) {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/governance/proposals/${txHash}/${certIndex}`,
    });
  }

  async getProposalMetadata(txHash: string, certIndex: number) {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/governance/proposals/${txHash}/${certIndex}/metadata`,
    });
  }

  async getProposalVotes(
    txHash: string,
    certIndex: number,
    page = 1,
    count = 100,
    order = 'asc',
  ) {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/governance/proposals/${txHash}/${certIndex}/votes?page=${page}&count=${count}&order=${order}`,
    });
  }

  async getAllDRepsWithPagination(page = 1, count = 100, order = 'asc') {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/governance/dreps?page=${page}&count=${count}&order=${order}`,
    });
  }

  async getDRepVotes(drepId: string, page = 1, count = 100, order = 'asc') {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/governance/dreps/${drepId}/votes?page=${page}&count=${count}&order=${order}`,
    });
  }

  async getTransaction(txHash: string) {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/txs/${txHash}`,
    });
  }

  async getEpoch(epochNumber: number | 'latest') {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/epochs/${epochNumber}`,
    });
  }
}
