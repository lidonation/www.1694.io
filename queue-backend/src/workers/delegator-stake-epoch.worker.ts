import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { UnrecoverableError, type Job } from 'bullmq';
import { Queues } from '../queue.types';
import { LOCK_DURATION_MEDIUM } from '../queue.constants';
import { validateDelegatorStakeEpoch } from '../governance/delegator-stake-epoch';

/** Atomic trusted-export ingestion. No historical provider is enabled by this worker. */
@Injectable()
@Processor(Queues.DELEGATOR_STAKE_EPOCH, { lockDuration: LOCK_DURATION_MEDIUM })
export class DelegatorStakeEpochWorker extends WorkerHost {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly config: ConfigService,
  ) {
    super();
  }
  async process(job: Job<unknown>): Promise<{ success: true; epoch: number }> {
    let s: ReturnType<typeof validateDelegatorStakeEpoch>;
    try {
      s = validateDelegatorStakeEpoch(
        job.data,
        this.config.get<string>('DREP_SNAPSHOT_NETWORK'),
      );
    } catch (e) {
      // The same payload can never pass on retry; database errors stay retryable.
      throw new UnrecoverableError((e as Error).message);
    }
    await this.db.transaction(async (manager) => {
      // A deployment database belongs to one network. Serialize initial network selection too.
      await manager.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('delegator-stake-epochs',0))",
      );
      const mixed = await manager.query<unknown[]>(
        'SELECT 1 FROM delegator_stake_epochs WHERE network<>$1 LIMIT 1',
        [s.network],
      );
      if (mixed.length)
        throw new UnrecoverableError('Snapshot database network mismatch');
      const [existing] = await manager.query<
        Array<{ digest: string; complete: boolean }>
      >(
        'SELECT digest,complete FROM delegator_stake_epochs WHERE network=$1 AND drep_id=$2 AND epoch_no=$3 FOR UPDATE',
        [s.network, s.drepId, s.epoch],
      );
      if (existing?.complete) {
        if (existing.digest !== s.digest)
          throw new UnrecoverableError(
            'Immutable boundary differs; invalidate with source evidence before repair',
          );
        return;
      }
      // A retry of an incomplete import replaces all its rows in the same transaction.
      await manager.query(
        'DELETE FROM delegator_stake_epochs WHERE network=$1 AND drep_id=$2 AND epoch_no=$3',
        [s.network, s.drepId, s.epoch],
      );
      await manager.query(
        `INSERT INTO delegator_stake_epochs(network,drep_id,epoch_no,boundary_time,boundary_slot,block_hash,source,source_revision,evidence_ref,digest,expected_members,expected_total_lovelace)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          s.network,
          s.drepId,
          s.epoch,
          s.boundaryTime,
          s.boundarySlot,
          s.blockHash,
          s.source,
          s.sourceRevision,
          s.evidenceRef,
          s.digest,
          s.expectedMembers,
          s.expectedTotalLovelace,
        ],
      );
      await manager.query(
        `INSERT INTO delegator_stake_epoch_members(network,drep_id,epoch_no,stake_address,amount_lovelace,continuous)
        SELECT $1,$2,$3,r."stakeAddress",r."amountLovelace"::bigint,r.continuous
        FROM jsonb_to_recordset($4::jsonb) AS r("stakeAddress" text,"amountLovelace" text,continuous boolean)`,
        [s.network, s.drepId, s.epoch, JSON.stringify(s.members)],
      );
      await manager.query(
        'UPDATE delegator_stake_epochs SET complete=true WHERE network=$1 AND drep_id=$2 AND epoch_no=$3',
        [s.network, s.drepId, s.epoch],
      );
    });
    return { success: true, epoch: s.epoch };
  }
}
