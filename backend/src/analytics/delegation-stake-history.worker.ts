import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Job } from 'bullmq';
import { DataSource } from 'typeorm';
import { ChainHistorySource } from '../voter/chain-history-source';
import {
  DELEGATION_STAKE_HISTORY_JOB,
  DELEGATION_STAKE_HISTORY_QUEUE,
  syncDelegationStakeHistory,
} from './delegation-stake-history';

@Processor(DELEGATION_STAKE_HISTORY_QUEUE)
export class DelegationStakeHistoryWorker extends WorkerHost {
  private readonly logger = new Logger(DelegationStakeHistoryWorker.name);

  constructor(
    private readonly config: ConfigService,
    private readonly source: ChainHistorySource,
    @InjectDataSource() private readonly db: DataSource,
  ) {
    super();
  }

  async process(job: Pick<Job, 'name'>) {
    if (job.name !== DELEGATION_STAKE_HISTORY_JOB)
      throw new Error('Unknown delegation stake history job');
    if (
      this.config.get<string>('DELEGATION_STAKE_HISTORY_SYNC_ENABLED') !==
      'true'
    )
      return { status: 'disabled', stored: 0 };
    const network = this.source.network();
    if (!network) {
      this.logger.warn(
        'Delegation stake history skipped: read-only db-sync is not configured for this network',
      );
      return { status: 'source_not_configured', stored: 0 };
    }
    try {
      const result = await syncDelegationStakeHistory(
        this.db,
        this.source,
        network,
      );
      if (result.status === 'source_gap')
        this.logger.warn(
          `Delegation stake history (${network}): the next epoch has no valid stake distribution; sync stopped`,
        );
      if (result.status === 'source_behind')
        this.logger.warn(
          `Delegation stake history (${network}): db-sync is behind the stored epochs`,
        );
      return result;
    } catch {
      // Never expose connection strings, SQL parameters or driver details in BullMQ.
      throw new Error('Delegation stake history sync failed');
    }
  }
}
