import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Job } from 'bullmq';
import { Queues } from '../queue.types';
import { LOCK_DURATION_MEDIUM } from '../queue.constants';
import {
  validateDRepEpoch,
  type DRepEpochSnapshot,
} from '../governance/drep-epoch';
import { replaceStakeEpoch } from '../governance/pool-stake-history';

/**
 * Missing epochs for a future authoritative producer; never enqueue fabricated snapshots.
 * Complete epochs are immutable, so one without matching provenance needs a reviewed
 * repair and is never reselected (it would otherwise stall every three-epoch batch).
 */
export const DREP_BACKFILL_EPOCHS_SQL = `WITH first_epoch AS (
  SELECT COALESCE(MIN(LEAST(ratified_epoch,dropped_epoch,expired_epoch,enacted_epoch-1)),$1::integer) AS epoch_no
  FROM proposals HAVING COUNT(*) > 0
), epochs AS (
  SELECT generate_series(GREATEST(0,epoch_no),$1::integer) AS epoch_no FROM first_epoch
)
SELECT e.epoch_no FROM epochs e
LEFT JOIN governance_stake_epochs s ON s.body='drep' AND s.epoch_no=e.epoch_no
WHERE s.complete IS DISTINCT FROM true
ORDER BY e.epoch_no ASC LIMIT 3`;

/** Internal persistence boundary only. Redis producers must be trusted. */
@Injectable()
@Processor(Queues.DREP_STAKE_EPOCH, { lockDuration: LOCK_DURATION_MEDIUM })
export class DRepStakeEpochWorker extends WorkerHost {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly config: ConfigService,
  ) {
    super();
  }

  async process(
    job: Job<DRepEpochSnapshot>,
  ): Promise<{ success: boolean; epochNo: number }> {
    const s = validateDRepEpoch(
      job.data,
      this.config.get<string>('DREP_SNAPSHOT_NETWORK'),
    );
    await this.db.transaction(async (manager) => {
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
        [`drep-stake:${s.epoch}`],
      );
      const existing = await manager.query<
        Array<{
          complete: boolean;
          network: string | null;
          total: string | null;
        }>
      >(
        `SELECT s.complete,p.network,p.expected_total_lovelace::text AS total FROM governance_stake_epochs s
        LEFT JOIN drep_stake_epoch_provenance p ON p.epoch_no=s.epoch_no
        WHERE s.body='drep' AND s.epoch_no=$1 FOR UPDATE OF s`,
        [s.epoch],
      );
      if (existing[0]?.complete) {
        if (
          existing[0].network !== s.network ||
          existing[0].total !== BigInt(s.expectedTotalLovelace).toString()
        )
          throw new Error(
            'Immutable DRep epoch has incompatible or missing provenance',
          );
        return;
      }
      await replaceStakeEpoch(manager, {
        body: 'drep',
        epoch: s.epoch,
        source: s.source,
        expectedMembers: s.expectedMembers,
        members: s.members.map((m) => ({ ...m, defaultVote: 'none' })),
      });
      await manager.query(
        `INSERT INTO drep_stake_epoch_provenance(epoch_no,network,expected_total_lovelace)
        VALUES ($1,$2,$3) ON CONFLICT (epoch_no) DO UPDATE SET network=EXCLUDED.network,
        expected_total_lovelace=EXCLUDED.expected_total_lovelace`,
        [s.epoch, s.network, s.expectedTotalLovelace],
      );
    });
    return { success: true, epochNo: s.epoch };
  }
}
