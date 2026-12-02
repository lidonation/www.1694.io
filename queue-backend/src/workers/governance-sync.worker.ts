import { syncPoolMetadata } from './pool-metadata';
import { VoteChainReader, persistChainVote } from './vote-chain';
import { ProviderDeferred } from '../blockfrost/request-budget';
import {
  batchDatabase,
  runBatch,
  syncItem,
  targets,
  multiDaySnapshot,
} from '../blockfrost/sync-run';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { LOCK_DURATION_HEAVY } from '../queue.constants';
import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import {
  Queues,
  GovernanceSyncJobData,
  GovernanceSyncJobResponse,
} from '../queue.types';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Drep } from '../entities/governance/drep.entity';
import { DrepDelegator } from '../entities/governance/drep-delegator.entity';
import { Proposal } from '../entities/governance/proposal.entity';
import { ProposalMetadata } from '../entities/governance/proposal-metadata.entity';
import { DrepTimelineEvent } from '../entities/governance/drep-timeline-event.entity';
import { HttpService } from '@nestjs/axios';
import { ANCHOR_NEEDS_SYNC, readProposalAnchor } from './proposal-anchor';
import { RECORD_DREP_EPOCH_SQL } from './drep-analytics-epoch';

@Injectable()
@Processor(Queues.GOVERNANCE_SYNC, { lockDuration: LOCK_DURATION_HEAVY })
export class GovernanceSyncWorker extends WorkerHost {
  private readonly logger = new Logger(GovernanceSyncWorker.name);

  constructor(
    private readonly blockfrostService: BlockfrostService,
    private readonly httpService: HttpService,
    @InjectDataSource('default')
    private readonly dataSource: DataSource,
  ) {
    super();
  }

  async process(
    job: Job<GovernanceSyncJobData, GovernanceSyncJobResponse>,
    token?: string,
  ): Promise<GovernanceSyncJobResponse> {
    return runBatch(this.dataSource, job, token, async () => {
      this.logger.log(`Starting governance sync: ${job.id}`);

      try {
        const { syncOnly } = job.data;
        const startEpoch = syncOnly
          ? null
          : await targets('drep-analytics-start-epoch', async () => {
              const source =
                await this.blockfrostService.assertGovernanceSourceFresh();
              return source.ok ? (source.epoch ?? null) : null;
            });
        let drepsCount = 0,
          proposalsCount = 0,
          votesCount = 0,
          delegatorsCount = 0;

        if (!syncOnly || syncOnly === 'dreps')
          drepsCount = await this.syncDReps();
        if (!syncOnly || syncOnly === 'delegators') {
          delegatorsCount = await this.syncDRepDelegators();
          await this.updateDelegationCounts();
        }
        if (!syncOnly || syncOnly === 'proposals')
          proposalsCount = await this.syncProposals();
        if (!syncOnly || syncOnly === 'metadata-votes')
          votesCount = await this.syncProposalMetadataAndVotes();

        if (startEpoch !== null) {
          const source =
            await this.blockfrostService.assertGovernanceSourceFresh();
          if (source.ok && source.epoch === startEpoch)
            await this.recordDRepEpochCounts(startEpoch);
        }

        if (!syncOnly || syncOnly === 'dreps') {
          await batchDatabase(this.dataSource).query(`
            INSERT INTO sync_state (key, last_processed_id, updated_at)
            VALUES ('dreps:last-success', 0, clock_timestamp())
            ON CONFLICT (key) DO UPDATE SET updated_at = EXCLUDED.updated_at
          `);
        }

        this.logger.log(
          `Sync completed: ${drepsCount} DReps, ${delegatorsCount} delegators, ${proposalsCount} proposals, ${votesCount} votes`,
        );

        return {
          success: true,
          message:
            multiDaySnapshot() && (!syncOnly || syncOnly === 'delegators')
              ? 'Synced governance data; deletions deferred for multi-day staging'
              : 'Synced governance data',
          delegatorReconciliation:
            !syncOnly || syncOnly === 'delegators'
              ? multiDaySnapshot()
                ? 'upsert-only'
                : 'complete'
              : undefined,
          drepsCount,
          proposalsCount,
          votesCount,
          delegatorsCount,
        };
      } catch (error) {
        if (error instanceof ProviderDeferred) throw error;

        this.logger.error('Sync failed');
        throw error;
      }
    });
  }

  /** A savepoint keeps a failed analytics observation from rolling back the sync. */
  private async recordDRepEpochCounts(epoch: number): Promise<void> {
    try {
      await batchDatabase(this.dataSource).transaction((manager) =>
        manager.query(RECORD_DREP_EPOCH_SQL, [epoch, !multiDaySnapshot()]),
      );
    } catch (error) {
      this.logger.warn(
        `DRep epoch counts not recorded for epoch ${epoch}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async syncDReps(): Promise<number> {
    const drepsRepository = batchDatabase(this.dataSource).getRepository(Drep);
    let page = 1,
      totalSynced = 0,
      hasMore = true;

    while (hasMore) {
      try {
        const drepsData =
          await this.blockfrostService.getAllDRepsWithPagination(
            page,
            100,
            'asc',
          );
        if (!drepsData || drepsData.length === 0) break;

        for (const d of drepsData) {
          totalSynced += await syncItem(`drep:${d.drep_id}`, async () => {
            let delta = 0;
            try {
              let detailedInfo: any = null,
                metadata: any = null;
              let metadataAbsent = false;

              try {
                detailedInfo = await this.blockfrostService.getDRepInfo(
                  d.drep_id,
                );
                await new Promise((r) => setTimeout(r, 50));
              } catch (e) {
                if (e instanceof ProviderDeferred) throw e;

                if (e.status !== 404) throw e;
              }

              try {
                metadata = await this.blockfrostService.getDRepMetadata(
                  d.drep_id,
                );
                await new Promise((r) => setTimeout(r, 50));
              } catch (e) {
                if (e instanceof ProviderDeferred) throw e;

                if (e.status !== 404) throw e;
                metadataAbsent = true;
              }

              if (
                detailedInfo?.amount != null &&
                (!Number.isFinite(Number(detailedInfo.amount)) ||
                  Number(detailedInfo.amount) < 0)
              )
                throw new ProviderDeferred(
                  'source',
                  'transient',
                  Date.now() + 60000,
                );
              await drepsRepository.upsert(
                {
                  drepId: d.drep_id,
                  hex: d.hex,
                  ...(detailedInfo
                    ? {
                        amountLovelace: detailedInfo.amount?.toString(),
                        active: detailedInfo.active,
                        activeEpoch: detailedInfo.active_epoch,
                        hasScript: detailedInfo.has_script,
                        retired: detailedInfo.retired,
                        expired: detailedInfo.expired,
                        lastActiveEpoch: detailedInfo.last_active_epoch,
                        votingPowerAda:
                          detailedInfo.amount != null
                            ? (
                                Number(detailedInfo.amount) / 1_000_000
                              ).toString()
                            : undefined,
                      }
                    : {}),
                  ...(metadata || (metadataAbsent && detailedInfo)
                    ? { metadata }
                    : {}),
                },
                {
                  conflictPaths: ['drepId'],
                  skipUpdateIfNoValuesChanged: true,
                },
              );
              delta++;
            } catch (e) {
              if (e instanceof ProviderDeferred) throw e;

              this.logger.warn('DRep upsert failed');
              throw e;
            }

            return delta;
          });
        }

        await new Promise((r) => setTimeout(r, 100));
        if (drepsData.length < 100) hasMore = false;
        else page++;
      } catch (e) {
        if (e instanceof ProviderDeferred) throw e;

        this.logger.error('DReps fetch failed');
        throw e;
      }
    }
    return totalSynced;
  }

  private async syncDRepDelegators(): Promise<number> {
    const drepsRepository = batchDatabase(this.dataSource).getRepository(Drep);
    const delegatorsRepository = batchDatabase(this.dataSource).getRepository(
      DrepDelegator,
    );
    const allDreps = await targets('delegator-dreps', () =>
      drepsRepository.find({ order: { drepId: 'ASC' } }),
    );
    let totalSynced = 0;

    for (const drep of allDreps) {
      totalSynced += await syncItem(`delegators:${drep.drepId}`, async () => {
        let delta = 0;
        const newDelegatorsMap = new Map<string, any>();
        let page = 1,
          hasMore = true;

        while (hasMore) {
          try {
            const data = await this.blockfrostService.getDRepDelegators(
              drep.drepId,
              page,
              100,
              'asc',
            );
            if (!data || data.length === 0) break;

            for (const d of data) newDelegatorsMap.set(d.address, d);
            if (data.length < 100) hasMore = false;
            else page++;
          } catch (e) {
            if (e instanceof ProviderDeferred) throw e;

            if (e.status === 404) return 0;
            this.logger.warn('Delegators fetch failed');
            throw e;
          }
        }

        const existing = await delegatorsRepository.find({
          where: { drepId: drep.drepId },
        });
        const existingMap = new Map(existing.map((d) => [d.stakeAddress, d]));

        const toInsert: any[] = [],
          toUpdate: any[] = [];
        const toDelete: { address: string; amountLovelace: string }[] = [];

        for (const [address, newData] of newDelegatorsMap) {
          const ext = existingMap.get(address);
          if (!ext) {
            toInsert.push({
              drepId: drep.drepId,
              stakeAddress: address,
              amountLovelace: newData.amount,
              votingPowerLovelace: newData.amount,
            });
          } else if (ext.amountLovelace !== newData.amount) {
            toUpdate.push({
              drepId: drep.drepId,
              stakeAddress: address,
              amountLovelace: newData.amount,
              votingPowerLovelace: newData.amount,
            });
          }
        }

        for (const [address, existing] of existingMap) {
          if (!newDelegatorsMap.has(address))
            toDelete.push({ address, amountLovelace: existing.amountLovelace });
        }
        // Stage the observation time only when this snapshot records departures.
        const observedAt =
          toDelete.length > 0 && !multiDaySnapshot()
            ? await targets(
                `delegator-observation-time:${drep.drepId}`,
                async () => new Date().toISOString(),
              )
            : null;

        try {
          await batchDatabase(this.dataSource).transaction(async (manager) => {
            const repo = manager.getRepository(DrepDelegator);
            const chunkSize = 1000;

            if (observedAt !== null) {
              const deleteAddresses = toDelete.map((d) => d.address);
              for (let i = 0; i < deleteAddresses.length; i += chunkSize) {
                await repo
                  .createQueryBuilder()
                  .delete()
                  .where('drepId = :dId', { dId: drep.drepId })
                  .andWhere('stakeAddress IN (:...ids)', {
                    ids: deleteAddresses.slice(i, i + chunkSize),
                  })
                  .execute();
              }
              for (let i = 0; i < toDelete.length; i += chunkSize) {
                await manager.query(
                  `INSERT INTO timeline_snapshot_observation(drep_id,stake_address,observed_at,source,payload)
                   SELECT $1,item->>'address',$2::timestamptz,'delegator_snapshot',
                     jsonb_build_object('amount_lovelace',item->>'amountLovelace')
                   FROM jsonb_array_elements($3::jsonb) item ON CONFLICT DO NOTHING`,
                  [
                    drep.drepId,
                    observedAt,
                    JSON.stringify(toDelete.slice(i, i + chunkSize)),
                  ],
                );
              }
            }

            if (toInsert.length > 0) {
              for (let i = 0; i < toInsert.length; i += chunkSize)
                await repo.insert(toInsert.slice(i, i + chunkSize));
            }

            if (toUpdate.length > 0) {
              for (let i = 0; i < toUpdate.length; i += chunkSize) {
                await repo.upsert(toUpdate.slice(i, i + chunkSize), {
                  conflictPaths: ['drepId', 'stakeAddress'],
                  skipUpdateIfNoValuesChanged: true,
                });
              }
            }
          });
          delta += newDelegatorsMap.size;
        } catch (e) {
          if (e instanceof ProviderDeferred) throw e;

          this.logger.error('Delegators sync failed');
          throw e;
        }
        await new Promise((r) => setTimeout(r, 200));

        return delta;
      });
    }
    return totalSynced;
  }

  private async syncProposals(): Promise<number> {
    const proposalsRepository = batchDatabase(this.dataSource).getRepository(
      Proposal,
    );
    let page = 1,
      totalSynced = 0,
      hasMore = true;

    while (hasMore) {
      try {
        const list = await this.blockfrostService.getAllProposals(
          page,
          100,
          'asc',
        );
        if (!list || list.length === 0) break;

        for (const item of list) {
          totalSynced += await syncItem(
            `proposal:${item.tx_hash}:${item.cert_index}`,
            async () => {
              let delta = 0;
              try {
                const existing = await proposalsRepository.findOne({
                  where: { txHash: item.tx_hash, certIndex: item.cert_index },
                });

                // Skip only terminal states — enacted/expired/dropped will never change
                if (
                  existing &&
                  (existing.enactedEpoch ||
                    existing.expiredEpoch ||
                    existing.droppedEpoch)
                )
                  return 0;

                const data = await this.blockfrostService.getProposal(
                  item.tx_hash,
                  item.cert_index,
                );
                if (data) {
                  let blockTime: Date | null = existing?.blockTime ?? null;
                  if (!blockTime) {
                    try {
                      const tx = await this.blockfrostService.getTransaction(
                        data.tx_hash,
                      );
                      if (tx?.block_time)
                        blockTime = new Date(tx.block_time * 1000);
                    } catch (e) {
                      if (e instanceof ProviderDeferred) throw e;

                      this.logger.debug('Tx time fetch failed');
                    }
                  }

                  await proposalsRepository.upsert(
                    {
                      id: data.id,
                      txHash: data.tx_hash,
                      certIndex: data.cert_index,
                      governanceType: data.governance_type,
                      governanceDescription:
                        data.governance_description || null,
                      depositLovelace: data.deposit || null,
                      returnStakeAddress: data.return_address || null,
                      ratifiedEpoch: data.ratified_epoch || null,
                      enactedEpoch: data.enacted_epoch || null,
                      droppedEpoch: data.dropped_epoch || null,
                      expiredEpoch: data.expired_epoch || null,
                      expirationEpoch: data.expiration || null,
                      blockTime,
                    },
                    {
                      conflictPaths: ['id'],
                      skipUpdateIfNoValuesChanged: true,
                    },
                  );
                  delta++;
                }
                await new Promise((r) => setTimeout(r, 50));
              } catch (e) {
                if (e instanceof ProviderDeferred) throw e;

                if (e.status === 404) return 0;
                this.logger.warn('Proposal sync failed');
                throw e;
              }

              return delta;
            },
          );
        }

        if (list.length < 100) hasMore = false;
        else page++;
        await new Promise((r) => setTimeout(r, 100));
      } catch (e) {
        if (e instanceof ProviderDeferred) throw e;

        this.logger.error('Proposals fetch failed');
        throw e;
      }
    }
    return totalSynced;
  }

  private async syncProposalMetadataAndVotes(): Promise<number> {
    const proposalsRepository = batchDatabase(this.dataSource).getRepository(
      Proposal,
    );
    const metadataRepository = batchDatabase(this.dataSource).getRepository(
      ProposalMetadata,
    );

    const reader = new VoteChainReader(this.blockfrostService);
    const tip = await targets('action-votes-epoch', () =>
      this.blockfrostService.getLatestEpoch(),
    );
    const proposalTargets = await targets('metadata-vote-targets', () =>
      proposalsRepository
        .createQueryBuilder('p')
        .leftJoinAndMapOne(
          'p.metadata',
          ProposalMetadata,
          'm',
          'm.proposal_id = p.id',
        )
        .leftJoin('sync_state', 'vs', "vs.key='action-votes:complete:' || p.id")
        .where(
          `vs.key IS NULL OR LEAST(p.ratified_epoch,p.dropped_epoch,p.expired_epoch) IS NULL OR (${ANCHOR_NEEDS_SYNC})`,
        )
        .orderBy('p.id', 'ASC')
        .getMany(),
    );

    let totalVotesSynced = 0;
    for (const p of proposalTargets) {
      totalVotesSynced += await syncItem(`metadata-votes:${p.id}`, async () => {
        let delta = 0;
        try {
          const metadata = (p as Proposal & { metadata?: ProposalMetadata })
            .metadata;
          if (
            !metadata?.anchorCheck ||
            (metadata.error && metadata.anchorCheck !== 'match')
          ) {
            const anchor = await readProposalAnchor(
              this.blockfrostService,
              this.httpService,
              p.txHash,
              p.certIndex,
              () => this.getAnchorFromTimeline(p.txHash, p.certIndex),
            );
            // TypeORM's deep-partial type cannot express an arbitrary JSONB document.
            await metadataRepository.upsert(
              {
                proposalId: p.id,
                ...anchor,
                version: 'v2',
              } as ProposalMetadata,
              {
                conflictPaths: ['proposalId'],
                skipUpdateIfNoValuesChanged: true,
              },
            );
          }

          try {
            let page = 1,
              hasMore = true;
            while (hasMore) {
              const data = await this.blockfrostService.getProposalVotes(
                p.txHash,
                p.certIndex,
                page,
                100,
                'asc',
              );
              if (!data || data.length === 0) break;

              for (const v of data) {
                if (
                  !['drep', 'spo', 'constitutional_committee'].includes(
                    v.voter_role,
                  )
                )
                  throw new Error('Unsupported governance voter role');
                await persistChainVote(
                  batchDatabase(this.dataSource),
                  reader,
                  p.id,
                  {
                    txHash: v.tx_hash,
                    certIndex: v.cert_index,
                    voter: v.voter,
                    voterRole: v.voter_role,
                    proposalTxHash: p.txHash,
                    proposalIndex: p.certIndex,
                    vote: v.vote,
                  },
                  v.voting_power ?? null,
                );
                if (v.voter_role === 'spo')
                  await syncPoolMetadata(
                    batchDatabase(this.dataSource),
                    this.blockfrostService,
                    v.voter,
                  );
              }

              delta += data.length;
              if (data.length < 100) hasMore = false;
              else page++;
              await new Promise((r) => setTimeout(r, 50));
            }
            const closed = [
              p.ratifiedEpoch,
              p.droppedEpoch,
              p.expiredEpoch,
            ].filter((e): e is number => typeof e === 'number');
            if (
              closed.length &&
              Number.isSafeInteger(tip?.epoch) &&
              tip.epoch >= Math.min(...closed) + 2
            ) {
              const missing = await batchDatabase(this.dataSource).query<
                unknown[]
              >(
                `SELECT 1 FROM proposal_votes WHERE proposal_id=$1 AND
                  (block_time IS NULL OR vote_epoch IS NULL OR NOT anchor_fetched OR
                   (voter_role IN ('drep','spo') AND voting_power_lovelace IS NULL)) LIMIT 1`,
                [p.id],
              );
              if (!missing.length)
                await batchDatabase(this.dataSource).query(
                  `INSERT INTO sync_state(key,last_processed_id,updated_at) VALUES($1,$2,now())
                  ON CONFLICT(key) DO UPDATE SET last_processed_id=EXCLUDED.last_processed_id,updated_at=now()`,
                  [`action-votes:complete:${p.id}`, tip.epoch],
                );
            }
          } catch (e) {
            if (e instanceof ProviderDeferred) throw e;

            this.logger.warn('Votes sync failed');
            throw e;
          }
          await new Promise((r) => setTimeout(r, 100));
        } catch (e) {
          if (e instanceof ProviderDeferred) throw e;

          this.logger.warn('Meta/Votes sync failed');
          throw e;
        }

        return delta;
      });
    }
    return totalVotesSynced;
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
      return event?.metadata?.anchor_url
        ? { url: event.metadata.anchor_url, hash: event.metadata.anchor_hash }
        : event?.metadata?.url
          ? { url: event.metadata.url, hash: event.metadata.hash }
          : null;
    } catch (e) {
      if (e instanceof ProviderDeferred) throw e;
      return null;
    }
  }

  private async updateDelegationCounts(): Promise<void> {
    const drepsRepository = batchDatabase(this.dataSource).getRepository(Drep);
    const delegatorsRepository = batchDatabase(this.dataSource).getRepository(
      DrepDelegator,
    );

    const counts = await delegatorsRepository
      .createQueryBuilder('d')
      .select('d.drepId', 'drepId')
      .addSelect('COUNT(*)', 'count')
      .groupBy('d.drepId')
      .getRawMany();

    for (const c of counts) {
      try {
        await drepsRepository.update(
          { drepId: c.drepId },
          { delegationVoteCount: parseInt(c.count) },
        );
      } catch (e) {
        if (e instanceof ProviderDeferred) throw e;

        this.logger.warn('Count update failed');
      }
    }
  }
}
