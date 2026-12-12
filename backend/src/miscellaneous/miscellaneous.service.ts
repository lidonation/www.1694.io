import {
  loadLiveStake,
  networkLiveStake,
} from '../governance/gateway-live-stake';
import { getStandaloneDRepFigures } from 'src/governance/pinned-drep-directory';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { KoiosService } from 'src/koios/koios.service';
import {
  BlockfrostBlockRes,
  Metrics,
  GovernanceTreasury,
} from 'src/common/types';

import { BlockfrostUTXO, DbSyncUTXO, StandardizedUTXO } from './misc.types';
import { catchError, firstValueFrom } from 'rxjs';
import { HttpService } from '@nestjs/axios';
import { Response } from 'express';
import { IpfsService } from 'src/ipfs/ipfs.service';
import { cachedChainEpoch } from 'src/governance/profile-metrics';
import { sumLovelaceAsAda } from 'src/governance/drep-stake.util';
import { GatewayActions, mapBounded } from 'src/governance/gateway-actions';

@Injectable()
export class MiscellaneousService {
  private readonly logger = new Logger(MiscellaneousService.name);
  private metricsCache?: { value: Metrics; expiresAt: number };
  private metricsInFlight?: Promise<Metrics>;
  private readonly METRICS_CACHE_MS = 300_000;
  private readonly IPFS_GATEWAYS = ['ipfs.io', 'dweb.link'];
  constructor(
    @InjectDataSource('default')
    private readonly voltaireDb: DataSource,
    private blockfrostService: BlockfrostService,
    private ipfsService: IpfsService,
    private httpService: HttpService,
    private koiosService: KoiosService,
    private gatewayActions: GatewayActions,
  ) {}
  async getFirstEpoch() {
    try {
      return await this.blockfrostService.getLatestEpoch();
    } catch (error) {
      console.log(error);
      throw new HttpException(
        'Failed to get first epoch data',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async checkTxExists(hash: string) {
    try {
      await this.blockfrostService.getTransaction(hash);
      return true;
    } catch (error) {
      return false;
    }
  }

  async fetchExternalMetadata(url: string) {
    try {
      const urlProtocol = this.getUrlProtocol(url);

      switch (urlProtocol) {
        case 'ipfs':
          const ipfsHash = url.replace('ipfs://', '');
          return await this.ipfsService.getIPFSContent(ipfsHash);

        case 'http':
        case 'https':
          const { isIPFS, hash } = this.isIPFSUrl(url);
          if (isIPFS && hash) {
            return this.fetchWithIPFSFallback(url);
          }
          const { data } = await firstValueFrom(
            this.httpService.get(url).pipe(
              catchError((err) => {
                console.log(err);
                throw new HttpException('Failed to fetch  metadata', 500);
              }),
            ),
          );
          return data;

        default:
          throw new HttpException(
            `Unsupported URL protocol: ${urlProtocol}`,
            400,
          );
      }
    } catch (error) {
      console.log(error);
      throw new HttpException(
        error?.message || error || 'An error occurred',
        500,
      );
    }
  }

  private async tryIPFSGateways(hash: string, res: Response): Promise<any> {
    const gateways = [
      `https://ipfs.io/ipfs/${hash}`,
      `https://dweb.link/ipfs/${hash}`,
      `https://cloudflare-ipfs.com/ipfs/${hash}`,
      `https://gateway.pinata.cloud/ipfs/${hash}`,
    ];

    const requests = gateways.map((url) =>
      this.httpService.axiosRef
        .get(url, {
          responseType: 'stream',
          timeout: 3000,
        })
        .catch((e) => e),
    );

    const responses = await Promise.all(requests);
    const successfulResponse = responses.find((r) => !(r instanceof Error));

    if (successfulResponse) {
      res.setHeader('Content-Type', successfulResponse.headers['content-type']);
      return successfulResponse.data.pipe(res);
    }

    throw new HttpException('All IPFS gateways failed', HttpStatus.BAD_GATEWAY);
  }

  async getMedia(res: Response, assetUrl?: string) {
    if (!assetUrl) {
      throw new HttpException('Asset URL is required', HttpStatus.BAD_REQUEST);
    }

    try {
      const { isIPFS, hash } = this.isIPFSUrl(assetUrl);

      if (isIPFS && hash) {
        return await this.tryIPFSGateways(hash, res);
      }

      // If not IPFS, proceed with original direct fetch
      const response = await this.httpService.axiosRef.get(assetUrl, {
        responseType: 'stream',
      });
      const contentType = response.headers['content-type'];
      if (typeof contentType === 'string')
        res.setHeader('Content-Type', contentType);
      return response.data.pipe(res);
    } catch (error) {
      console.error('Error fetching media:', error);
      throw new HttpException(
        'Failed to fetch media',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private isIPFSUrl(url: string): { isIPFS: boolean; hash?: string } {
    try {
      // Check ipfs:// protocol
      if (url.startsWith('ipfs://')) {
        const hash = url.replace('ipfs://', '').split('/')[0];
        return { isIPFS: true, hash };
      }

      const urlObj = new URL(url);

      // Check for ipfs.io and dweb.link gateways
      if (this.IPFS_GATEWAYS.includes(urlObj.hostname)) {
        const pathParts = urlObj.pathname.split('/');
        const ipfsIndex = pathParts.findIndex((part) => part === 'ipfs');
        if (ipfsIndex !== -1 && pathParts[ipfsIndex + 1]) {
          return { isIPFS: true, hash: pathParts[ipfsIndex + 1] };
        }
      }

      return { isIPFS: false };
    } catch (error) {
      console.error('Error parsing URL:', error);
      return { isIPFS: false };
    }
  }

  async fetchWithIPFSFallback(url: string): Promise<any> {
    const { isIPFS, hash } = this.isIPFSUrl(url);

    if (isIPFS && hash) {
      const gatewayUrls = [
        `https://ipfs.io/ipfs/${hash}`,
        `https://dweb.link/ipfs/${hash}`,
        `https://cloudflare-ipfs.com/ipfs/${hash}`,
        `https://gateway.pinata.cloud/ipfs/${hash}`,
      ];

      const requests = gatewayUrls.map((gatewayUrl) =>
        firstValueFrom(
          this.httpService.get(gatewayUrl, { timeout: 3000 }).pipe(
            catchError((error) => {
              throw new Error(
                `Failed to fetch from ${gatewayUrl}: ${error.message}`,
              );
            }),
          ),
        ),
      );

      try {
        const results = await Promise.allSettled(requests);

        const firstSuccess = results.find(
          (result) => result.status === 'fulfilled',
        );

        if (firstSuccess && firstSuccess.status === 'fulfilled') {
          return firstSuccess.value.data;
        }

        const errors = results
          .filter((result) => result.status === 'rejected')
          .map((result) => result.reason.message);

        throw new Error(`All IPFS gateways failed: ${errors.join(', ')}`);
      } catch (error) {
        throw new Error('All IPFS gateways failed');
      }
    }
  }

  private getUrlProtocol(url: string): string {
    const protocolMatch = url.match(/^([a-zA-Z]+):\/\//);
    if (!protocolMatch) {
      throw new HttpException('Invalid URL format: no protocol specified', 400);
    }
    return protocolMatch[1].toLowerCase();
  }

  async getDirectoryMetrics() {
    const [pinned, live] = await Promise.all([
      getStandaloneDRepFigures(this.blockfrostService),
      loadLiveStake(this.blockfrostService),
    ]);
    return { ...pinned, ...networkLiveStake(live) };
  }

  getHomeMetrics(): Promise<Metrics> {
    return this.getMetrics();
  }

  async getMetrics(): Promise<Metrics> {
    if (this.metricsCache && Date.now() < this.metricsCache.expiresAt) {
      return this.metricsCache.value;
    }
    if (this.metricsInFlight === undefined) {
      this.metricsInFlight = this.loadMetrics()
        .then((value) => {
          this.metricsCache = {
            value,
            expiresAt: Date.now() + this.METRICS_CACHE_MS,
          };
          return value;
        })
        .finally(() => {
          this.metricsInFlight = undefined;
        });
    }
    return this.metricsInFlight;
  }

  private async loadMetrics(): Promise<Metrics> {
    const [figures, chainEpoch, live] = await Promise.all([
      getStandaloneDRepFigures(this.blockfrostService),
      this.getMetricsChainEpoch(),
      loadLiveStake(this.blockfrostService),
    ]);
    const [proposals, open, treasury] = await Promise.all([
      this.gatewayActions.browseProposals({
        page: 1,
        limit: 1,
        sort: 'newest',
      }),
      chainEpoch === null
        ? Promise.resolve(null)
        : this.gatewayActions.openActions(),
      this.getMetricsTreasury(chainEpoch),
    ]);
    return {
      ...figures,
      ...networkLiveStake(live),
      totalProposals: proposals.total,
      liveProposals: open === null ? null : open.length,
      treasury,
    };
  }

  private getMetricsChainEpoch(): Promise<number | null> {
    return cachedChainEpoch(this.blockfrostService, (error) => {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Chain epoch unavailable for metrics: ${reason}`);
    });
  }

  /** Balance and enacted withdrawals degrade separately; neither hides the other figures. */
  private async getMetricsTreasury(
    chainEpoch: number | null,
  ): Promise<GovernanceTreasury> {
    if (chainEpoch === null)
      return { balance: null, epoch: null, withdrawn: null };
    const [balance, withdrawn] = await Promise.all([
      this.koiosService.getTreasuryBalance(chainEpoch).catch((error) => {
        this.logger.warn(
          `Treasury balance unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        return { balance: null, epoch: null };
      }),
      this.enactedWithdrawals(chainEpoch).catch((error) => {
        this.logger.warn(
          `Enacted withdrawals unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        return null;
      }),
    ]);
    return { ...balance, withdrawn };
  }

  /** ADA paid by treasury withdrawals enacted up to the chain epoch. */
  private async enactedWithdrawals(chainEpoch: number): Promise<number> {
    const { actions } = await this.gatewayActions.listActions({
      type: 'treasury_withdrawals',
    });
    const enacted = actions.filter(
      (action) =>
        action.enacted_epoch !== null && action.enacted_epoch <= chainEpoch,
    );
    const amounts = await mapBounded(enacted, async (action) =>
      (await this.gatewayActions.withdrawals(action)).map(
        (withdrawal) => withdrawal.amountLovelace,
      ),
    );
    return sumLovelaceAsAda(amounts.flat());
  }

  transformDbSyncUtxos(dbUtxos: DbSyncUTXO[]): BlockfrostUTXO[] {
    return dbUtxos.map((utxo) => {
      const txHash = utxo.hash;

      const amount = [
        {
          unit: 'lovelace',
          quantity: utxo.value,
        },
      ];

      if (utxo.tokens && utxo.tokens.length > 0) {
        const validTokens = utxo.tokens.filter((token) => token !== null);
        amount.push(...validTokens);
      }

      return {
        address: utxo.address,
        tx_hash: txHash,
        output_index: utxo.index,
        amount,
        block: utxo.block_id.toString(),
        data_hash: utxo.data_hash,
        inline_datum: null,
        reference_script_hash: null,
      };
    });
  }

  async getAddressUtxos(address: string): Promise<StandardizedUTXO[]> {
    try {
      // Use Blockfrost to get the utxos
      const utxos = await this.blockfrostService.getAddressUtxos(address);
      return utxos;
    } catch (error) {
      console.log(error);
      throw new HttpException(
        error?.message || error || 'Failed to fetch UTXOs',
        500,
      );
    }
  }

  async getAddressesRelatedToStakeAddress(
    stakeAddress: string,
  ): Promise<string[]> {
    try {
      const addresses =
        await this.blockfrostService.getAddressesRelatedToStakeAddress(
          stakeAddress,
        );
      return Array.isArray(addresses)
        ? addresses.map((address) => address.address)
        : [];
    } catch (error) {
      console.log(error);
      throw new HttpException(
        error?.message || error || 'An error occurred',
        500,
      );
    }
  }
  async submitTx(txCbor: string) {
    try {
      const txHash = await this.blockfrostService.submitTransaction(txCbor);
      return txHash;
    } catch (error) {
      console.log(error);
      throw new HttpException(
        error?.message || error || 'An error occurred',
        500,
      );
    }
  }
}
