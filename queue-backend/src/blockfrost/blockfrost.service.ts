import { HttpService } from '@nestjs/axios';
import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lastValueFrom } from 'rxjs';
import { GatewayClient } from '../governance-core/blockfrost/gateway-client';
import type { GatewayGovernanceEnvelope } from '../action-surveys/shared/gateway-governance';
import { hasGatewayProvenance } from '../action-surveys/shared/gateway-provenance';
import { RequestBudget } from './request-budget';
import { staged, inBatch, batchAdmission } from './sync-run';
import { BlockfrostUTXO } from './blockfrost.types';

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
  responseType?: 'json' | 'arraybuffer';
}

// Byte ceiling for governance anchor files from any IPFS or public gateway.
export const MAX_ANCHOR_BYTES = 2 * 1024 * 1024;

@Injectable()
export class BlockfrostService {
  private readonly logger = new Logger(BlockfrostService.name);
  private readonly primaryConfig: BlockfrostConfig;
  private readonly gateway: GatewayClient;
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
      () => {
        batchAdmission();
        return this.budget.acquire(this.budget.scope(), inBatch());
      },
    );
    this.ipfsGatewayUrl = this.gatewayBase(
      this.configService.get<string>('IPFS_GATEWAY_URL')?.trim(),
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

  /** Every Cardano read and submission goes to the one configured gateway. */
  private async request<T = any>(options: RequestOptions): Promise<T> {
    const config = this.primaryConfig;
    const scope = this.budget.scope();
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
            upstream: 'gateway',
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
    return options.method === 'GET' && !options.live
      ? staged(`request:${scope}:${config.url}:${options.endpoint}`, dispatch)
      : dispatch();
  }

  async getLatestBlock() {
    return this.request({
      method: 'GET',
      endpoint: '/blocks/latest',
    });
  }

  async getLatestEpoch() {
    return this.request({
      method: 'GET',
      compatibility: 'item',
      endpoint: '/epochs/latest',
    });
  }

  async getAddressUtxos(address: string): Promise<BlockfrostUTXO[]> {
    return await this.request<BlockfrostUTXO[]>({
      method: 'GET',
      endpoint: `/addresses/${address}/utxos`,
    });
  }

  /** One page of the unspent outputs at an address or payment credential. */
  async getAddressUtxoPage(
    address: string,
    page: number,
    count = 100,
  ): Promise<unknown> {
    return this.request({
      method: 'GET',
      endpoint: `/addresses/${encodeURIComponent(address)}/utxos?page=${page}&count=${count}&order=asc`,
      live: true,
    });
  }

  async getEpochParameters(epoch?: number) {
    return this.request({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/epochs/${epoch ?? 'latest'}/parameters`,
    });
  }

  async getEpoch(epoch: number) {
    return this.request({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/epochs/${epoch}`,
    });
  }

  readGatewayGovernance<T>(
    ...args: Parameters<GatewayClient['readGovernance']>
  ): Promise<GatewayGovernanceEnvelope<T>> {
    return this.gateway.readGovernance<T>(...args);
  }

  readGatewayLiveStake(signal?: AbortSignal): Promise<unknown> {
    return this.gateway.readLiveStake(signal);
  }

  readGatewayDrepProfile(
    ...args: Parameters<GatewayClient['readDrepProfile']>
  ): Promise<unknown> {
    return this.gateway.readDrepProfile(...args);
  }

  async getProposal(txHash: string, certIndex: number) {
    return this.request({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/governance/proposals/${txHash}/${certIndex}`,
    });
  }

  async getDRepMetadata(drepId: string) {
    return this.request({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/governance/dreps/${drepId}/metadata`,
    });
  }

  async getScript(scriptHash: string): Promise<{ type: string }> {
    if (!/^[0-9a-f]{56}$/.test(scriptHash))
      throw new HttpException('Invalid script hash', 400);
    return this.request({
      method: 'GET',
      endpoint: `/scripts/${scriptHash}`,
    });
  }

  async getStakeAddressInfo(stakeAddress: string) {
    return this.request({
      method: 'GET',
      endpoint: `/accounts/${encodeURIComponent(stakeAddress)}`,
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

  async getDRepInfo(drepId: string) {
    return this.request<any>({
      method: 'GET',
      compatibility: 'item',
      endpoint: `/governance/dreps/${encodeURIComponent(drepId)}`,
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

  async getProposalWithdrawals(
    txHash: string,
    certIndex: number,
    page = 1,
    count = 100,
  ) {
    return this.request<Array<{ stake_address: string; amount: string }>>({
      method: 'GET',
      compatibility: 'list',
      endpoint: `/governance/proposals/${txHash}/${certIndex}/withdrawals?page=${page}&count=${count}&order=asc`,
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
    return this.request<any>({
      method: 'GET',
      compatibility: 'list',
      endpoint: `/governance/dreps?page=${page}&count=${count}&order=${order}`,
    });
  }

  async getTransaction(txHash: string) {
    return this.request({
      method: 'GET',
      endpoint: `/txs/${txHash}`,
    });
  }

  /** What a transaction spent and created, with its collateral and reference inputs marked. */
  async getTransactionUtxos(txHash: string): Promise<unknown> {
    return this.request({
      method: 'GET',
      endpoint: `/txs/${encodeURIComponent(txHash)}/utxos`,
    });
  }

  async getTransactionRedeemers(txHash: string): Promise<unknown> {
    return this.request({
      method: 'GET',
      endpoint: `/txs/${encodeURIComponent(txHash)}/redeemers`,
    });
  }

  /** What a transaction took out of reward accounts. */
  async getTransactionWithdrawals(txHash: string): Promise<unknown> {
    return this.request({
      method: 'GET',
      endpoint: `/txs/${encodeURIComponent(txHash)}/withdrawals`,
    });
  }

  /** The value behind a datum or redeemer hash. */
  async getScriptDatum(hash: string): Promise<unknown> {
    return this.request({
      method: 'GET',
      endpoint: `/scripts/datum/${encodeURIComponent(hash)}`,
    });
  }

  /** Transactions at an address or payment credential, oldest first, from a block on. */
  async getAddressTransactions(
    address: string,
    fromBlock: number,
    page = 1,
    count = 100,
  ): Promise<unknown> {
    return this.request({
      method: 'GET',
      endpoint: `/addresses/${encodeURIComponent(address)}/transactions?page=${page}&count=${count}&order=asc&from=${fromBlock}`,
      live: true,
    });
  }

  /** Transactions carrying a metadata label, newest first: the wallet-link watcher's search (#520). */
  async getTransactionsByMetadataLabel(
    label: string,
    page = 1,
    count = 100,
  ): Promise<{ tx_hash: string; json_metadata: unknown }[]> {
    const rows = await this.request<unknown>({
      method: 'GET',
      compatibility: 'list',
      endpoint: `/metadata/txs/labels/${encodeURIComponent(label)}?page=${page}&count=${count}&order=desc`,
      // The gateway answers 502 when its provider compresses this list.
      headers: { 'Accept-Encoding': 'identity' },
      live: true,
    });
    if (!Array.isArray(rows))
      throw new HttpException('Invalid Cardano list response', 503);
    return rows;
  }

  /** The holders of one token, up to the first 100. */
  async getAssetAddresses(
    asset: string,
  ): Promise<{ address: string; quantity: string }[]> {
    return this.request({
      method: 'GET',
      endpoint: `/assets/${encodeURIComponent(asset)}/addresses`,
      live: true,
    });
  }

  /** The unspent outputs at an address that hold one token. */
  async getAddressAssetUtxos(
    address: string,
    asset: string,
  ): Promise<BlockfrostUTXO[]> {
    return this.request({
      method: 'GET',
      endpoint: `/addresses/${encodeURIComponent(address)}/utxos/${encodeURIComponent(asset)}`,
      live: true,
    });
  }

  async getTransactionMetadata(
    txHash: string,
  ): Promise<{ label: string; json_metadata: unknown }[]> {
    return this.request({
      method: 'GET',
      endpoint: `/txs/${encodeURIComponent(txHash)}/metadata`,
    });
  }

  /** Script type and size for a hash seen on chain. */
  async getScriptInfo(
    hash: string,
  ): Promise<{ type?: string; serialised_size?: number | null }> {
    return this.request({
      method: 'GET',
      endpoint: `/scripts/${encodeURIComponent(hash)}`,
      live: true,
    });
  }

  async getScriptCbor(hash: string): Promise<{ cbor?: string }> {
    return this.request({
      method: 'GET',
      endpoint: `/scripts/${encodeURIComponent(hash)}/cbor`,
      live: true,
    });
  }

  async getTransactionCbor(txHash: string): Promise<{ cbor: string }> {
    return this.request({
      method: 'GET',
      endpoint: `/txs/${txHash}/cbor`,
    });
  }

  async getBlock(hash: string): Promise<{
    epoch: number;
    height?: number | null;
    time?: number;
    hash?: string;
    slot?: number;
  }> {
    return this.request({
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
          upstream: 'ipfs',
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
