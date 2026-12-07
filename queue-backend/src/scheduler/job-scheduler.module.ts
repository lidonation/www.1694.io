import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { JobSchedulerService } from './job-scheduler.service';
import { Queues } from '../queue.types';

@Module({
  imports: [
    BullModule.registerQueue({ name: Queues.BUDGET_SNAPSHOTS }),
    BullModule.registerQueue({ name: Queues.TREASURY_HISTORY }),
    BullModule.registerQueue({ name: Queues.DELEGATION_STAKE_HISTORY }),
    BullModule.registerQueue({
      name: Queues.STAKE_SYNC,
    }),
    BullModule.registerQueue({
      name: Queues.GOVERNANCE_SYNC,
    }),
    BullModule.registerQueue({
      name: Queues.PROPOSALS_SYNC,
    }),
    BullModule.registerQueue({
      name: Queues.DREP_VOTES_SYNC,
    }),
    BullModule.registerQueue({
      name: Queues.TIMELINE_WATCHER,
    }),
    BullModule.registerQueue({ name: Queues.WALLET_LINK_PROOF }),
    BullModule.registerQueue({ name: Queues.CIP179_INDEX }),
  ],
  providers: [JobSchedulerService],
})
export class JobSchedulerModule {}
