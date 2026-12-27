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
import { GatewayClient } from '../governance-core/blockfrost/gateway-client';
import { BlockfrostUTXO } from 'src/miscellaneous/misc.types';
import type { HttpCacheOptions } from 'src/common/http/shared/http-cache-policy';

/** Blockfrost's default page size for address UTxOs. */
export const ADDRESS_UTXO_PAGE_SIZE = 100;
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

export { governanceCachePolicy } from '../governance-core/blockfrost/gateway-client';

@Injectable()
export class BlockfrostService {
  private readonly logger = new Logger(BlockfrostService.name);
  private readonly primaryConfig: BlockfrostConfig;
  private readonly gateway: GatewayClient;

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
    this.gateway = new GatewayClient(
      this.primaryConfig,
      () => this.configService.get<string>('CARDANO_NETWORK'),
      this.httpService,
      () => this.budget.acquire(this.budget.scope(), false),
    );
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

  readGatewayGovernance<T>(
    ...args: Parameters<GatewayClient['readGovernance']>
  ): Promise<GatewayGovernanceEnvelope<T>> {
    return this.gateway.readGovernance<T>(...args);
  }

  readGatewayLiveStake(signal?: AbortSignal): Promise<unknown> {
    return this.gateway.readLiveStake(signal);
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

  readGatewayDrepProfile(
    ...args: Parameters<GatewayClient['readDrepProfile']>
  ): Promise<unknown> {
    return this.gateway.readDrepProfile(...args);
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

  /** The protocol parameters a parameter change sets; validated by the caller. */
  async getProposalParameters(
    txHash: string,
    certIndex: number,
  ): Promise<unknown> {
    return this.request<unknown>({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/governance/proposals/${txHash}/${certIndex}/parameters`,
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
