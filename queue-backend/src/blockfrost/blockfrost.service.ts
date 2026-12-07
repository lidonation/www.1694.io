import { HttpService } from '@nestjs/axios';
import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lastValueFrom } from 'rxjs';
import { RequestBudget, ProviderDeferred } from './request-budget';
import { staged, inBatch, batchAdmission } from './sync-run';
import { BlockfrostUTXO } from './blockfrost.types';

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
  responseType?: 'json' | 'arraybuffer';
}

// Byte ceiling for governance anchor files from any IPFS or public gateway.
export const MAX_ANCHOR_BYTES = 2 * 1024 * 1024;

@Injectable()
export class BlockfrostService {
  private readonly logger = new Logger(BlockfrostService.name);
  private readonly primaryConfig: BlockfrostConfig;
  private readonly fallbackConfig?: BlockfrostConfig;
  private readonly ipfsGatewayUrl: string;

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

    this.ipfsGatewayUrl = this.gatewayBase(
      this.configService.get<string>('IPFS_GATEWAY_URL')?.trim(),
    );
    this.logger.log(
      `Cardano routing configured gateway=${Boolean(gatewayUrl)} fallbackIndependent=${Boolean(this.fallbackConfig?.url) && this.scope(this.primaryConfig, { method: 'GET', endpoint: '' }) !== this.scope(this.fallbackConfig, { method: 'GET', endpoint: '' })}`,
    );
  }

  private gatewayBase(value?: string): string {
    if (!value) return '';
    try {
      const url = new URL(value);
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error();
      return url.toString().replace(/\/+$/, '');
    } catch {
      throw new Error('IPFS_GATEWAY_URL must be an http or https URL');
    }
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
        batchAdmission();
        await this.budget.acquire(scope, inBatch());
        try {
          const url = config.url + options.endpoint;
          const settings = {
            headers: { project_id: config.projectId, ...options.headers },
            timeout: 30000,
            maxRedirects: 0,
            responseType: options.responseType || 'json',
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
    return options.method === 'GET' && !options.live
      ? staged(`request:${scope}:${config.url}:${options.endpoint}`, dispatch)
      : dispatch();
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

  async getAddressUtxos(address: string): Promise<BlockfrostUTXO[]> {
    return await this.executeWithFallback<BlockfrostUTXO[]>({
      method: 'GET',
      endpoint: `/addresses/${address}/utxos`,
    });
  }

  async getEpochParameters() {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: '/epochs/latest/parameters',
    });
  }

  async getStakeAddressInfo(stakeAddress: string) {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/accounts/${encodeURIComponent(stakeAddress)}`,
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

  async getDRepInfo(drepId: string) {
    return this.executeWithFallback<any>({
      method: 'GET',
      endpoint: `/governance/dreps/${encodeURIComponent(drepId)}`,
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

  async getProposalWithdrawals(txHash: string, certIndex: number, page = 1) {
    return this.executeWithFallback<
      Array<{ stake_address: string; amount: string }>
    >({
      method: 'GET',
      endpoint: `/governance/proposals/${txHash}/${certIndex}/withdrawals?page=${page}&count=100&order=asc`,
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
    return this.executeWithFallback<any>({
      method: 'GET',
      endpoint: `/governance/dreps?page=${page}&count=${count}&order=${order}`,
    });
  }

  async getTransaction(txHash: string) {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/txs/${txHash}`,
    });
  }

  /** Transactions carrying a metadata label, newest first: the wallet-link watcher's search (#520). */
  async getTransactionsByMetadataLabel(
    label: string,
    page = 1,
    count = 100,
  ): Promise<{ tx_hash: string; json_metadata: unknown }[]> {
    const rows = await this.executeWithFallback<unknown>({
      method: 'GET',
      endpoint: `/metadata/txs/labels/${encodeURIComponent(label)}?page=${page}&count=${count}&order=desc`,
      live: true,
    });
    if (!Array.isArray(rows))
      throw new HttpException('Invalid Cardano list response', 503);
    return rows;
  }

  /** Script type and size for a hash seen on chain. */
  async getScriptInfo(
    hash: string,
  ): Promise<{ type?: string; serialised_size?: number | null }> {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/scripts/${encodeURIComponent(hash)}`,
      live: true,
    });
  }

  async getScriptCbor(hash: string): Promise<{ cbor?: string }> {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/scripts/${encodeURIComponent(hash)}/cbor`,
      live: true,
    });
  }

  async getTransactionCbor(txHash: string): Promise<{ cbor: string }> {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/txs/${txHash}/cbor`,
    });
  }

  async getBlock(
    hash: string,
  ): Promise<{ epoch: number; time?: number; hash?: string; slot?: number }> {
    return this.executeWithFallback({
      method: 'GET',
      endpoint: `/blocks/${hash}`,
    });
  }

  // The cluster gateway is our own service: it has no provider quota, and its
  // failures must not defer Cardano requests. Callers fall back to public gateways.
  async getIpfsContent(ipfsPath: string): Promise<Buffer> {
    if (!this.ipfsGatewayUrl)
      throw new HttpException('IPFS gateway is not configured', 503);
    if (
      !/^[A-Za-z0-9]+(\/[A-Za-z0-9._~%-]+)*$/.test(ipfsPath) ||
      ipfsPath.split('/').includes('..')
    )
      throw new HttpException('Invalid IPFS content path', 400);
    try {
      const response = await lastValueFrom(
        this.httpService.get(`${this.ipfsGatewayUrl}/ipfs/${ipfsPath}`, {
          timeout: 30000,
          maxRedirects: 0,
          maxContentLength: MAX_ANCHOR_BYTES,
          responseType: 'arraybuffer',
        }),
      );
      return response.data as Buffer;
    } catch (error) {
      throw new HttpException(
        'IPFS gateway request failed',
        error?.response?.status || 502,
      );
    }
  }
}
