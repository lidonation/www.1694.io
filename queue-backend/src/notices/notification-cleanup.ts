import { Processor } from '@nestjs/bullmq';
import { DataSource } from 'typeorm';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { NoticeJob } from './notice-job';
import { forgetUnconfirmed } from '../notifications/shared/email-links';

const KEEP_DAYS = 90;

/**
 * Removes old signer notifications; Voting Center notices (with a dedupe key) are kept. Also
 * forgets email addresses nobody confirmed in time (#768).
 */
@Processor(Queues.NOTIFICATION_CLEANUP, { metrics: WORKER_METRICS })
export class NotificationCleanup extends NoticeJob {
  constructor(private readonly db: DataSource) {
    super();
  }

  async run(now: Date) {
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - KEEP_DAYS);
    const [{ removed }]: { removed: number }[] = await this.db.query(
      `WITH old AS (
        DELETE FROM notification WHERE "createdAt" < $1 AND "dedupeKey" IS NULL RETURNING id
      ) SELECT count(*)::int AS removed FROM old`,
      [cutoff],
    );
    return { removed, addresses: await forgetUnconfirmed(this.db) };
  }
}
