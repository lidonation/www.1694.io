import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  PoolStakeHistory,
  replaceStakeEpoch,
} from '../governance/pool-stake-history';
import { batchDatabase } from '../blockfrost/sync-run';
import { ProviderDeferred } from '../blockfrost/request-budget';

export const POOL_BACKFILL_EPOCHS_SQL = `WITH first_epoch AS (
  SELECT COALESCE(MIN(LEAST(ratified_epoch,dropped_epoch,expired_epoch,enacted_epoch-1)), $1::integer) AS epoch_no
  FROM proposals HAVING COUNT(*) > 0
), epochs AS (
  SELECT generate_series(GREATEST(0,first_epoch.epoch_no),$1::integer) AS epoch_no FROM first_epoch
)
SELECT epochs.epoch_no FROM epochs
LEFT JOIN governance_stake_epochs s ON s.body='spo' AND s.epoch_no=epochs.epoch_no
WHERE s.epoch_no IS NULL
ORDER BY epochs.epoch_no ASC LIMIT 3`;

@Injectable()
export class PoolStakeSync {
  private readonly logger = new Logger(PoolStakeSync.name);
  private retryAt = 0;
  constructor(
    private readonly source: PoolStakeHistory,
    @InjectDataSource('default') private readonly db: DataSource,
  ) {}

  /**
   * Optional enrichment inside the stake batch: a failed epoch is logged and
   * retried next run, so it never rolls back or defers the DRep stake work.
   */
  async sync(currentEpoch: number): Promise<void> {
    if (!this.source.isConfigured() || Date.now() < this.retryAt) return;
    if (!Number.isSafeInteger(currentEpoch) || currentEpoch < 0)
      throw new Error('Invalid chain epoch');
    const db = batchDatabase(this.db);
    const epochs = await db.query<Array<{ epoch_no: number }>>(
      POOL_BACKFILL_EPOCHS_SQL,
      [currentEpoch],
    );
    let stored = 0;
    for (const { epoch_no: epoch } of epochs) {
      try {
        // replaceStakeEpoch uses a savepoint, so a failed write leaves the batch transaction usable.
        await replaceStakeEpoch(db, await this.source.read(epoch));
        stored++;
      } catch (error) {
        if (error instanceof ProviderDeferred) this.retryAt = error.retryAt;
        this.logger.warn(
          `Pool stake history stopped at epoch ${epoch}: ${error instanceof Error ? error.message : String(error)}`,
        );
        break;
      }
    }
    if (stored)
      this.logger.log(
        `Pool stake history stored ${stored} epoch(s); historical defaults remain unavailable`,
      );
  }
}
