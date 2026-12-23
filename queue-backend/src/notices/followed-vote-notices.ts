import { Processor } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  FOLLOWER_BATCH,
  FollowedVoteWriter,
  type VoteLabelReader,
} from '../governance-core/notifications/followed-vote-writer';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { RuntimeConfigService } from '../runtime-config/shared/runtime-config.service';
import { Held, SwitchedNoticeJob } from './notice-job';
import { VoteLabels } from './vote-labels';

/** Batches one run drains before yielding, so a busy block is told within a run. */
const FOLLOWER_ROUNDS = 10;

/** Tells followers about the votes the Adder webhook stored. */
@Processor(Queues.FOLLOWED_VOTE_NOTICES, { metrics: WORKER_METRICS })
export class FollowedVoteNotices extends SwitchedNoticeJob {
  private readonly writer: FollowedVoteWriter;

  constructor(
    db: DataSource,
    config: ConfigService,
    // Explicit token: a Pick<> type emits Object, which Nest cannot resolve.
    @Inject(RuntimeConfigService)
    runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
    @Inject(VoteLabels) labels: VoteLabelReader,
  ) {
    super(runtimeConfig);
    this.writer = new FollowedVoteWriter(db, config, labels);
  }

  async run() {
    const held = new Held();
    let votes = 0;
    try {
      for (let round = 0; round < FOLLOWER_ROUNDS; round++) {
        const told = await this.writer.tellBatch();
        votes += told;
        if (told < FOLLOWER_BATCH) break;
      }
    } catch (error) {
      // The batch stays pending for the next run; earlier batches are already told.
      held.add(error);
    }
    return held.settle({ votes });
  }
}
