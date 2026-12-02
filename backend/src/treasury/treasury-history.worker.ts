import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Job } from 'bullmq';
import { DataSource } from 'typeorm';
import { ChainHistorySource } from '../voter/chain-history-source';
import { syncTreasuryHistory } from './treasury-history.store';
import {
  TREASURY_HISTORY_JOB,
  TREASURY_HISTORY_QUEUE,
} from './treasury-history.types';

@Processor(TREASURY_HISTORY_QUEUE)
export class TreasuryHistoryWorker extends WorkerHost {
  private readonly logger = new Logger(TreasuryHistoryWorker.name);

  constructor(
    private readonly config: ConfigService,
    private readonly source: ChainHistorySource,
    @InjectDataSource() private readonly db: DataSource,
  ) {
    super();
  }

  async process(job: Pick<Job, 'name'>) {
    if (job.name !== TREASURY_HISTORY_JOB)
      throw new Error('Unknown treasury history job');
    if (this.config.get<string>('TREASURY_HISTORY_SYNC_ENABLED') !== 'true') {
      return { status: 'disabled', stored: 0 };
    }
    const network = this.source.network();
    if (!network) {
      this.logger.warn(
        'Treasury history skipped: read-only db-sync is not configured for this network',
      );
      return { status: 'source_not_configured', stored: 0 };
    }
    try {
      const result = await syncTreasuryHistory(this.db, this.source, network);
      if (result.status === 'source_behind')
        this.logger.warn(
          `Treasury db-sync (${network}) is behind the stored checkpoint`,
        );
      if (result.status === 'source_gap')
        this.logger.warn(
          `Treasury db-sync (${network}) has no closing snapshot for the next epoch; sync stopped`,
        );
      if (result.incomplete.length) {
        this.logger.warn(
          `Incomplete treasury epochs (${network}): ${result.incomplete
            .map(({ epoch, reason }) => `${epoch} (${reason})`)
            .join(', ')}`,
        );
      }
      return result;
    } catch {
      // Never expose connection strings, SQL parameters or driver details in BullMQ.
      throw new Error('Treasury history sync failed');
    }
  }
}
