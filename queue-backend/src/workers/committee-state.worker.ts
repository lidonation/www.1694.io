import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Job } from 'bullmq';
import { Queues } from '../queue.types';
import { LOCK_DURATION_MEDIUM } from '../queue.constants';
import {
  validateCommitteeSnapshot,
  type CommitteeEpochSnapshot,
} from '../governance/committee-epoch.types';

/** Persistence boundary only: no current-state API is misrepresented as history. */
@Injectable()
@Processor(Queues.COMMITTEE_STATE, { lockDuration: LOCK_DURATION_MEDIUM })
export class CommitteeStateWorker extends WorkerHost {
  constructor(
    @InjectDataSource('default') private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {
    super();
  }

  async process(
    job: Job<CommitteeEpochSnapshot>,
  ): Promise<{ success: boolean; epochNo: number }> {
    const s = validateCommitteeSnapshot(
      job.data,
      this.config.get<string>('COMMITTEE_SNAPSHOT_NETWORK'),
    );
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`committee-epoch:${s.network}:${s.epochNo}`],
      );
      await manager.query(
        `INSERT INTO committee_epoch_states
        (network, epoch_no, source, complete, expected_member_count, confidence, threshold_numerator, threshold_denominator)
        VALUES ($1,$2,$3,false,$4,$5,$6,$7)
        ON CONFLICT (network,epoch_no) DO UPDATE SET complete = false,
          source = EXCLUDED.source, expected_member_count = EXCLUDED.expected_member_count,
          confidence = EXCLUDED.confidence, threshold_numerator = EXCLUDED.threshold_numerator,
          threshold_denominator = EXCLUDED.threshold_denominator, snapshotted_at = now()`,
        [
          s.network,
          s.epochNo,
          s.source,
          s.expectedMemberCount,
          s.confidence,
          s.thresholdNumerator,
          s.thresholdDenominator,
        ],
      );
      await manager.query(
        'DELETE FROM committee_epoch_members WHERE network=$1 AND epoch_no=$2',
        [s.network, s.epochNo],
      );
      await manager.query(
        `INSERT INTO committee_epoch_members
        (network,epoch_no,cold_credential,hot_credential,voter_aliases,expiration_epoch,resigned)
        SELECT $1,$2,m."coldCredential",m."hotCredential",m."voterAliases",m."expirationEpoch",m.resigned
        FROM jsonb_to_recordset($3::jsonb) AS m("coldCredential" text,"hotCredential" text,"voterAliases" text[],"expirationEpoch" integer,resigned boolean)`,
        [s.network, s.epochNo, JSON.stringify(s.members)],
      );
      await manager.query(
        'UPDATE committee_epoch_states SET complete = true WHERE network=$1 AND epoch_no=$2',
        [s.network, s.epochNo],
      );
    });
    return { success: true, epochNo: s.epochNo };
  }
}
