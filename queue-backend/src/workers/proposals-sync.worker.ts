import { ProviderDeferred } from '../blockfrost/request-budget';
import {
  batchDatabase,
  runBatch,
  syncItem,
  targets,
  staged,
} from '../blockfrost/sync-run';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { LOCK_DURATION_HEAVY } from '../queue.constants';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import {
  Queues,
  ProposalsSyncJobData,
  ProposalsSyncJobResponse,
} from '../queue.types';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Proposal } from '../entities/governance/proposal.entity';
import { ProposalMetadata } from '../entities/governance/proposal-metadata.entity';
import { DrepTimelineEvent } from '../entities/governance/drep-timeline-event.entity';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import * as blake from 'blakejs';
import { decodeWithdrawals } from './proposal-facts';

@Injectable()
@Processor(Queues.PROPOSALS_SYNC, { lockDuration: LOCK_DURATION_HEAVY })
export class ProposalsSyncWorker extends WorkerHost {
  private readonly logger = new Logger(ProposalsSyncWorker.name);

  constructor(
    private readonly blockfrostService: BlockfrostService,
    private readonly httpService: HttpService,
    @InjectDataSource('default')
    private readonly dataSource: DataSource,
  ) {
    super();
  }

  async process(
    job: Job<ProposalsSyncJobData, ProposalsSyncJobResponse>,
    token?: string,
  ): Promise<ProposalsSyncJobResponse> {
    return runBatch(this.dataSource, job, token, async () => {
      this.logger.log(`Starting proposals sync: ${job.id}`);

      try {
        const backfill = job.data.backfill === true;
        if (backfill && job.data.syncOnly !== 'facts-backfill')
          throw new Error('Backfill requires its own sync scope');
        const proposalsCount = await this.syncProposals(backfill);
        await this.syncReferencedEpochs();
        const metadataCount = await this.syncProposalMetadata();
        if (!backfill) await this.recordCompletion();

        this.logger.log(
          `Sync completed: ${proposalsCount} proposals, ${metadataCount} metadata`,
        );

        return {
          success: true,
          message: `Synced ${proposalsCount} proposals, ${metadataCount} metadata`,
          proposalsCount,
          metadataCount,
        };
      } catch (error) {
        if (error instanceof ProviderDeferred) throw error;

        this.logger.error('Sync failed');
        throw error;
      }
    });
  }

  private async syncProposals(backfill = false): Promise<number> {
    const db = batchDatabase(this.dataSource);
    const repository = db.getRepository(Proposal);
    let page = 1;
    let cursor = '';
    let total = 0;
    while (true) {
      const items = backfill
        ? await targets(`facts-backfill:${cursor}`, () =>
            repository
              .createQueryBuilder('p')
              .where('p.id > :cursor', { cursor })
              .orderBy('p.id', 'ASC')
              .take(100)
              .getMany(),
          )
        : await this.blockfrostService.getAllProposals(page, 100, 'asc');
      if (!Array.isArray(items)) throw new Error('Invalid proposals response');
      for (const item of items) {
        const txHash = backfill ? item.txHash : item.tx_hash;
        const certIndex = backfill ? item.certIndex : item.cert_index;
        total += await syncItem(`proposal:${txHash}:${certIndex}`, async () => {
          const existing = await repository.findOne({
            where: { txHash, certIndex },
          });
          if (
            !backfill &&
            existing &&
            [
              existing.enactedEpoch,
              existing.expiredEpoch,
              existing.droppedEpoch,
            ].some((e) => e != null)
          )
            return 0;
          const data = await this.blockfrostService.getProposal(
            txHash,
            certIndex,
          );
          if (!data) throw new Error('Missing proposal data');
          let blockTime = existing?.blockTime ?? null;
          let submissionEpoch = existing?.submissionEpoch ?? null;
          if (!blockTime || submissionEpoch == null) {
            const tx = await this.blockfrostService.getTransaction(txHash);
            if (!Number.isSafeInteger(tx?.block_time) || !tx.block)
              throw new Error('Missing submission block');
            blockTime = new Date(tx.block_time * 1000);
            const block = await this.blockfrostService.getBlock(tx.block);
            if (!Number.isSafeInteger(block?.epoch) || block.epoch < 0)
              throw new Error('Invalid submission epoch');
            submissionEpoch = block.epoch;
          }
          let withdrawals: ReturnType<typeof decodeWithdrawals> | undefined;
          const treasury = data.governance_type === 'treasury_withdrawals';
          if (
            treasury &&
            (!existing?.factsVersion ||
              existing.withdrawalTotalLovelace == null)
          ) {
            const all: unknown[] = [];
            for (let withdrawalPage = 1; ; withdrawalPage++) {
              const rows = await this.blockfrostService.getProposalWithdrawals(
                txHash,
                certIndex,
                withdrawalPage,
              );
              if (!Array.isArray(rows) || rows.length > 100)
                throw new Error('Invalid withdrawals page');
              all.push(...rows);
              if (rows.length < 100) break;
            }
            withdrawals = decodeWithdrawals(all);
          }
          for (const epoch of new Set([
            submissionEpoch,
            data.ratified_epoch,
            data.enacted_epoch,
            data.dropped_epoch,
            data.expired_epoch,
            data.expiration,
          ])) {
            if (epoch != null) await this.syncEpoch(epoch);
          }
          await repository.upsert(
            {
              id: data.id,
              txHash: data.tx_hash,
              certIndex: data.cert_index,
              governanceType: data.governance_type,
              governanceDescription: data.governance_description ?? null,
              depositLovelace: data.deposit ?? null,
              returnStakeAddress: data.return_address ?? null,
              ratifiedEpoch: data.ratified_epoch ?? null,
              enactedEpoch: data.enacted_epoch ?? null,
              droppedEpoch: data.dropped_epoch ?? null,
              expiredEpoch: data.expired_epoch ?? null,
              expirationEpoch: data.expiration ?? null,
              blockTime,
              submissionEpoch,
              withdrawalTotalLovelace: treasury
                ? (withdrawals?.total ?? existing.withdrawalTotalLovelace)
                : null,
              factsVersion: 1,
            },
            { conflictPaths: ['id'], skipUpdateIfNoValuesChanged: true },
          );
          if (withdrawals || !treasury) {
            await db.query(
              'DELETE FROM proposal_withdrawals WHERE proposal_id=$1',
              [data.id],
            );
            for (const row of withdrawals?.rows ?? [])
              await db.query(
                `INSERT INTO proposal_withdrawals(proposal_id,stake_address,amount_lovelace,is_script)
                VALUES($1,$2,$3,$4)`,
                [data.id, row.stakeAddress, row.amountLovelace, row.isScript],
              );
          }
          return 1;
        });
      }
      if (items.length < 100) break;
      if (backfill) cursor = items[items.length - 1].id;
      else page++;
    }
    return total;
  }

  private async syncEpoch(epoch: number): Promise<void> {
    if (!Number.isSafeInteger(epoch) || epoch < 0)
      throw new Error('Invalid epoch');
    const db = batchDatabase(this.dataSource);
    const found = await db.query(
      'SELECT epoch_no FROM governance_epochs WHERE epoch_no=$1',
      [epoch],
    );
    if (found.length) return;
    const result = await staged(`epoch-date:${epoch}`, async () => {
      try {
        return await this.blockfrostService.getEpoch(epoch);
      } catch (error) {
        if (error instanceof ProviderDeferred) throw error;
        if (error.status === 404) return null;
        throw error;
      }
    });
    if (!result) return;
    if (
      result.epoch !== epoch ||
      !Number.isSafeInteger(result.start_time) ||
      !Number.isSafeInteger(result.end_time) ||
      result.end_time <= result.start_time
    )
      throw new Error('Invalid epoch boundaries');
    await db.query(
      `INSERT INTO governance_epochs(epoch_no,start_time,end_time) VALUES($1,$2,$3)
      ON CONFLICT(epoch_no) DO NOTHING`,
      [
        epoch,
        new Date(result.start_time * 1000),
        new Date(result.end_time * 1000),
      ],
    );
  }

  private async syncReferencedEpochs(): Promise<void> {
    const db = batchDatabase(this.dataSource);
    const missing =
      await db.query(`SELECT DISTINCT value AS epoch FROM proposals p
      CROSS JOIN LATERAL unnest(ARRAY[p.submission_epoch,p.ratified_epoch,p.enacted_epoch,
        p.dropped_epoch,p.expired_epoch,p.expiration_epoch]) AS e(value)
      WHERE value IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM governance_epochs g WHERE g.epoch_no=value) ORDER BY epoch`);
    for (const { epoch } of missing) await this.syncEpoch(epoch);
  }

  private async recordCompletion(): Promise<void> {
    const epoch = await this.blockfrostService.getEpoch('latest');
    if (!Number.isSafeInteger(epoch?.epoch) || epoch.epoch < 0)
      throw new Error('Invalid completion epoch');
    const db = batchDatabase(this.dataSource);
    await db.query(
      `WITH completed AS (
      UPDATE cardano_sync_run SET epoch=$1,finished_at=clock_timestamp()
      WHERE scope='proposals-sync:all' AND NOT finished RETURNING scope,epoch,finished_at
    ) INSERT INTO cardano_sync_completion(scope,epoch,finished_at)
      SELECT scope,epoch,finished_at FROM completed
      ON CONFLICT(scope) DO UPDATE SET epoch=EXCLUDED.epoch,finished_at=EXCLUDED.finished_at`,
      [epoch.epoch],
    );
  }

  private async syncProposalMetadata(): Promise<number> {
    const proposalsRepository = batchDatabase(this.dataSource).getRepository(
      Proposal,
    );
    const metadataRepository = batchDatabase(this.dataSource).getRepository(
      ProposalMetadata,
    );

    const proposalTargets = await targets('proposal-metadata', () =>
      proposalsRepository
        .createQueryBuilder('p')
        .leftJoin(ProposalMetadata, 'm', 'm.proposalId = p.id')
        .where('m.proposalId IS NULL OR m.error IS NOT NULL')
        .limit(500)
        .orderBy('p.id', 'ASC')
        .getMany(),
    );

    if (proposalTargets.length === 0) return 0;

    let synced = 0;
    for (const p of proposalTargets) {
      synced += await syncItem(`metadata:${p.id}`, async () => {
        let delta = 0;
        try {
          let meta: any = null;
          let url: string | null = null;
          let hash: string | null = null;
          let jsonMetadata: any = null;

          try {
            meta = await this.blockfrostService.getProposalMetadata(
              p.txHash,
              p.certIndex,
            );
            if (meta) {
              url = meta.url;
              hash = meta.hash;
              jsonMetadata = meta.json_metadata;
            }
          } catch (e) {
            if (e instanceof ProviderDeferred) throw e;

            if (e.status !== 404) throw e;
            this.logger.debug('Blockfrost metadata 404');
          }

          if (!jsonMetadata) {
            const anchor = await this.getAnchorFromTimeline(
              p.txHash,
              p.certIndex,
            );
            if (anchor) {
              url = anchor.url;
              hash = anchor.hash;
              jsonMetadata = await this.fetchMetadataManually(url, hash);
            }
          }

          if (jsonMetadata) {
            await metadataRepository.upsert(
              {
                proposalId: p.id,
                url: url,
                hash: hash,
                jsonMetadata: jsonMetadata,
                bytes: meta?.bytes || null,
                version: 'v2',
                error: null,
              } as any,
              {
                conflictPaths: ['proposalId'],
                skipUpdateIfNoValuesChanged: true,
              },
            );
            delta++;
          } else if (url) {
            // We have a URL but failed to fetch or validate metadata
            await metadataRepository.upsert(
              {
                proposalId: p.id,
                url: url,
                hash: hash,
                error: {
                  message: 'Metadata fetch/validation failed',
                  ts: new Date().toISOString(),
                },
                version: 'v2',
              } as any,
              {
                conflictPaths: ['proposalId'],
                skipUpdateIfNoValuesChanged: false,
              },
            );
          } else {
            // No URL found anywhere
            await metadataRepository.upsert(
              {
                proposalId: p.id,
                error: {
                  message: 'No anchor URL found',
                  status: 404,
                  ts: new Date().toISOString(),
                },
                version: 'v2',
              } as any,
              {
                conflictPaths: ['proposalId'],
                skipUpdateIfNoValuesChanged: false,
              },
            );
          }
        } catch (e) {
          if (e instanceof ProviderDeferred) throw e;

          this.logger.warn('Metadata sync error');
          throw e;
        }
        await new Promise((r) => setTimeout(r, 100));

        return delta;
      });
    }
    return synced;
  }

  private async getAnchorFromTimeline(txHash: string, certIndex: number) {
    try {
      const timelineRepository = batchDatabase(this.dataSource).getRepository(
        DrepTimelineEvent,
      );
      const actionId = `${txHash}#${certIndex}`;

      const event = await timelineRepository
        .createQueryBuilder('event')
        .where("event.eventType = 'proposal'")
        .andWhere("event.metadata->>'action_id' = :actionId", { actionId })
        .getOne();

      if (event?.metadata?.anchor_url) {
        return {
          url: event.metadata.anchor_url,
          hash: event.metadata.anchor_hash,
        };
      }

      // Try alternative metadata key
      if (event?.metadata?.url) {
        return {
          url: event.metadata.url,
          hash: event.metadata.hash,
        };
      }

      return null;
    } catch (error) {
      if (error instanceof ProviderDeferred) throw error;

      this.logger.debug('Error getting anchor from timeline');
      return null;
    }
  }

  private async fetchMetadataManually(url: string, hash: string) {
    const gateways = [
      'https://ipfs.io/ipfs/',
      'https://cloudflare-ipfs.com/ipfs/',
      'https://dweb.link/ipfs/',
      'https://gateway.pinata.cloud/ipfs/',
    ];

    let urlsToTry: string[];
    if (url.startsWith('ipfs://')) {
      const ipfsHash = url.replace('ipfs://', '');
      urlsToTry = gateways.map((g) => `${g}${ipfsHash}`);
    } else {
      urlsToTry = [url];
    }

    for (const fetchUrl of urlsToTry) {
      try {
        let buffer: Buffer;

        if (url.startsWith('ipfs://') && fetchUrl === urlsToTry[0]) {
          const ipfsHash = url.replace('ipfs://', '');
          try {
            buffer = await this.blockfrostService.getIpfsContent(ipfsHash);
          } catch (e) {
            if (e instanceof ProviderDeferred) throw e;

            this.logger.debug('Cluster IPFS fetch failed');
            continue;
          }
        } else {
          this.logger.debug('Fetching metadata manually');
          const response = await firstValueFrom(
            this.httpService.get(fetchUrl, {
              timeout: 10000,
              responseType: 'arraybuffer',
            }),
          );
          buffer = Buffer.from(response.data);
        }

        const hashedMetadata = blake.blake2bHex(
          new Uint8Array(buffer),
          undefined,
          32,
        );

        if (hashedMetadata !== hash) {
          this.logger.warn('Manual metadata hash mismatch');
          continue; // Try next gateway or return null
        }

        try {
          return JSON.parse(buffer.toString('utf8'));
        } catch (e) {
          if (e instanceof ProviderDeferred) throw e;

          this.logger.warn('Failed to parse metadata as JSON');
          return null;
        }
      } catch (error) {
        if (error instanceof ProviderDeferred) throw error;

        this.logger.debug('Manual metadata fetch failed');
      }
    }
    return null;
  }
}
