import { getDRepFreshness } from 'src/governance/drep-freshness';
import { getStandaloneDRepFigures } from 'src/governance/pinned-drep-directory';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { KoiosService } from 'src/koios/koios.service';
import {
  BlockfrostBlockRes,
  Metrics,
  DRepTurnout,
  GovernanceTreasury,
} from 'src/common/types';

import { BlockfrostUTXO, DbSyncUTXO, StandardizedUTXO } from './misc.types';
import { catchError, firstValueFrom } from 'rxjs';
import { HttpService } from '@nestjs/axios';
import { Response } from 'express';
import { IpfsService } from 'src/ipfs/ipfs.service';
import { currentChainEpoch } from 'src/governance/profile-metrics';
import {
  sumLovelaceAsAda,
  TOTAL_LIVE_STAKE_SQL,
  VOTING_OPTION_IDS,
} from 'src/governance/drep-stake.util';
import {
  ENACTED_WITHDRAWALS_SQL,
  LIVE_PROPOSALS_SQL,
  OUTLOOK_STAKE_SQL,
  getVotingPower,
  sumEnactedWithdrawals,
  StakeSnapshotRow,
} from './governance-outlook';

import {
  CLOSED_ACTIONS_SQL,
  DIRECTORY_COUNT_SQL,
  TURNOUT_VOTES_SQL,
  TURNOUT_STAKE_SQL,
  getConcentration,
  getTurnout,
  unavailableTurnout,
  type ClosedAction,
  type TurnoutVote,
  type EpochStakeRow,
} from './directory-metrics';

@Injectable()
export class MiscellaneousService {
  private readonly logger = new Logger(MiscellaneousService.name);
  private metricsCache?: { value: Metrics; expiresAt: number };
  private metricsInFlight?: Promise<Metrics>;
  private readonly METRICS_CACHE_MS = 300_000;
  private liveStakeCache?: { value: Promise<number>; expiresAt: number };
  private readonly IPFS_GATEWAYS = ['ipfs.io', 'dweb.link'];
  constructor(
    @InjectDataSource('default')
    private readonly voltaireDb: DataSource,
    private blockfrostService: BlockfrostService,
    private ipfsService: IpfsService,
    private httpService: HttpService,
    private koiosService: KoiosService,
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

  async getProposalMetadataByHash(hash: string) {
    // Use Blockfrost to get proposal metadata
    try {
      const proposals = await this.blockfrostService.getAllProposals();
      const proposal = proposals.find((p) => p.tx_hash === hash);

      if (!proposal) {
        return null;
      }

      // Try to get metadata for the specific proposal
      const metadata = await this.blockfrostService.getProposalMetadata(
        proposal.tx_hash,
        proposal.cert_index,
      );
      return metadata;
    } catch (error) {
      console.log(error);
      throw new HttpException('Failed to get the proposal metadata', 500);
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
    const pinned = await getStandaloneDRepFigures(this.blockfrostService);
    if (!pinned) return this.getMetrics();
    return { ...pinned, totalLiveStake: await this.getLiveStake() };
  }

  async getHomeMetrics(): Promise<Metrics> {
    const [local, pinned] = await Promise.all([
      this.getMetrics(),
      getStandaloneDRepFigures(this.blockfrostService),
    ]);
    if (!pinned) return local;
    return {
      ...local,
      totalActiveDReps: pinned.totalActiveDReps,
      totalRegisteredDReps: pinned.totalRegisteredDReps,
      totalVotingPower: pinned.totalVotingPower,
      votingPower: pinned.votingPower,
      epoch: pinned.epoch,
      chainEpoch: pinned.chainEpoch,
      updatedAt: pinned.updatedAt,
    };
  }

  /** Same five-minute cache as the default metrics; failures are not cached. */
  private getLiveStake(): Promise<number> {
    const cached = this.liveStakeCache;
    if (cached && Date.now() < cached.expiresAt) return cached.value;
    const value = this.voltaireDb
      .query<{ total_lovelace: string }[]>(TOTAL_LIVE_STAKE_SQL)
      .then(([stake]) => sumLovelaceAsAda([stake?.total_lovelace]));
    const entry = { value, expiresAt: Date.now() + this.METRICS_CACHE_MS };
    this.liveStakeCache = entry;
    value.catch(() => {
      if (this.liveStakeCache === entry) this.liveStakeCache = undefined;
    });
    return value;
  }

  async getMetrics(): Promise<Metrics> {
    if (this.metricsCache && Date.now() < this.metricsCache.expiresAt) {
      return {
        ...this.metricsCache.value,
        ...(await getDRepFreshness(this.voltaireDb)),
      };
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
    return {
      ...(await this.metricsInFlight),
      ...(await getDRepFreshness(this.voltaireDb)),
    };
  }

  private async loadMetrics(): Promise<Metrics> {
    try {
      const [
        totalRegisteredDReps,
        totalActiveDReps,
        totalVotingPower,
        totalLiveStake,
        totalDelegators,
        snapshots,
        chainEpoch,
      ] = await Promise.all([
        this.voltaireDb.query<Array<{ count: string }>>(
          DIRECTORY_COUNT_SQL.registered,
        ),
        this.voltaireDb.query<Array<{ count: string }>>(
          DIRECTORY_COUNT_SQL.active,
        ),
        this.voltaireDb.query<Array<{ total: string | null }>>(
          'SELECT SUM(COALESCE(voting_power_ada::numeric, 0)) as total FROM dreps WHERE active = true',
        ),
        this.voltaireDb.query<Array<{ total_lovelace: string }>>(
          TOTAL_LIVE_STAKE_SQL,
        ),
        this.voltaireDb.query<Array<{ count: string }>>(
          DIRECTORY_COUNT_SQL.delegatingAddresses,
        ),
        this.voltaireDb.query<StakeSnapshotRow[]>(OUTLOOK_STAKE_SQL, [
          [...VOTING_OPTION_IDS],
        ]),
        this.getMetricsChainEpoch(),
      ]);
      const [proposalCounts, treasury, drepTurnout] = await Promise.all([
        this.voltaireDb.query<Array<{ count: string; total_count: string }>>(
          LIVE_PROPOSALS_SQL,
          [chainEpoch],
        ),
        this.getMetricsTreasury(chainEpoch),
        this.getMetricsTurnout(chainEpoch, snapshots),
      ]);
      return {
        totalRegisteredDReps: parseInt(totalRegisteredDReps[0]?.count || '0'),
        totalActiveDReps: parseInt(totalActiveDReps[0]?.count || '0'),
        totalLiveStake: sumLovelaceAsAda([totalLiveStake[0]?.total_lovelace]),
        totalProposals: parseInt(proposalCounts[0]?.total_count || '0'),
        totalVotingPower: parseFloat(totalVotingPower[0]?.total || '0'),
        totalRegisteredStakeAddresses: parseInt(
          totalDelegators[0]?.count || '0',
        ),
        votingPower: getVotingPower(snapshots),
        votingPowerConcentration: getConcentration(snapshots),
        drepTurnout,
        liveProposals:
          chainEpoch === null
            ? null
            : parseInt(proposalCounts[0]?.count || '0'),
        treasury,
        chainEpoch,
        epoch: null,
        updatedAt: null,
      };
    } catch (error) {
      // Nest does not log HttpExceptions, so record the cause here.
      this.logger.error('Failed to load governance metrics', error);
      throw new HttpException(
        'Failed to load governance metrics',
        HttpStatus.INTERNAL_SERVER_ERROR,
        { cause: error },
      );
    }
  }

  private getMetricsChainEpoch(): Promise<number | null> {
    return currentChainEpoch(this.blockfrostService, (error) => {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Chain epoch unavailable for metrics: ${reason}`);
    });
  }

  /** Analytics only: a failed turnout query must not hide the other figures. */
  private async getMetricsTurnout(
    chainEpoch: number | null,
    snapshots: StakeSnapshotRow[],
  ): Promise<DRepTurnout> {
    if (chainEpoch === null) return unavailableTurnout();
    try {
      const [actions, votes, history] = await Promise.all([
        this.voltaireDb.query<ClosedAction[]>(CLOSED_ACTIONS_SQL, [chainEpoch]),
        this.voltaireDb.query<TurnoutVote[]>(TURNOUT_VOTES_SQL, [chainEpoch]),
        this.voltaireDb.query<EpochStakeRow[]>(TURNOUT_STAKE_SQL, [chainEpoch]),
      ]);
      return getTurnout(actions, votes, history, snapshots, chainEpoch);
    } catch (error) {
      this.logger.warn(`DRep turnout unavailable for metrics: ${error}`);
      return unavailableTurnout();
    }
  }

  private async getMetricsTreasury(
    chainEpoch: number | null,
  ): Promise<GovernanceTreasury> {
    const unavailable: GovernanceTreasury = {
      withdrawn: null,
      balance: null,
      epoch: null,
    };
    // Unset KOIOS_TREASURY_URL is the documented way to leave treasury off.
    if (chainEpoch === null || !this.koiosService.isConfigured())
      return unavailable;
    try {
      const [balance, withdrawals] = await Promise.all([
        this.koiosService.getTreasuryBalance(chainEpoch),
        this.voltaireDb.query<Array<{ governance_description: unknown }>>(
          ENACTED_WITHDRAWALS_SQL,
          [chainEpoch],
        ),
      ]);
      return { ...balance, withdrawn: sumEnactedWithdrawals(withdrawals) };
    } catch (error) {
      this.logger.warn(`Treasury unavailable for metrics: ${error}`);
      return unavailable;
    }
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
