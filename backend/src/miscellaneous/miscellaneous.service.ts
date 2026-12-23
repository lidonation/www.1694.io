import {
  loadLiveStake,
  networkLiveStake,
} from '../governance/gateway-live-stake';
import { getStandaloneDRepFigures } from 'src/governance/pinned-drep-directory';
import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { KoiosService } from 'src/koios/koios.service';
import {
  BlockfrostBlockRes,
  Metrics,
  GovernanceTreasury,
} from 'src/common/types';

import {
  BlockfrostUTXO,
  DbSyncUTXO,
  StandardizedUTXO,
  TransactionStatus,
} from './misc.types';
import { chainTipHeight, chainTransaction } from './miscellaneous.schemas';
import { cachedChainEpoch } from 'src/governance/profile-metrics';
import { sumLovelaceAsAda } from 'src/governance/drep-stake.util';
import { GatewayActions, mapBounded } from 'src/governance/gateway-actions';

@Injectable()
export class MiscellaneousService {
  private readonly logger = new Logger(MiscellaneousService.name);
  private metricsCache?: { value: Metrics; expiresAt: number };
  private metricsInFlight?: Promise<Metrics>;
  private readonly METRICS_CACHE_MS = 300_000;
  constructor(
    @InjectDataSource('default')
    private readonly voltaireDb: DataSource,
    private blockfrostService: BlockfrostService,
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

  /**
   * Public chain facts for one transaction. Only a provider 404 means not
   * found; anything else that stops an answer is a 503.
   */
  async transactionStatus(hash: string): Promise<TransactionStatus> {
    let found: unknown;
    try {
      found = await this.blockfrostService.getTransaction(hash, true);
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 404)
        return { state: 'not_found' };
      throw new ServiceUnavailableException('transaction_status_unavailable');
    }
    try {
      const tx = chainTransaction.parse(found);
      if (tx.hash !== hash) throw new Error('transaction_mismatch');
      const tip = chainTipHeight.parse(
        await this.blockfrostService.getLatestBlock(),
      );
      return {
        state: 'on_chain',
        block: { hash: tx.block, height: tx.block_height, time: tx.block_time },
        // The two reads can reach replicas a block apart.
        confirmations: Math.max(1, tip.height - tx.block_height + 1),
      };
    } catch {
      throw new ServiceUnavailableException('transaction_status_unavailable');
    }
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
