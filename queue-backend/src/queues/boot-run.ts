import type { Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';

/**
 * Queues one run when the workers start, so a deployment does not wait for the schedule.
 * Replicas that start together share it. Without Redis the start goes on.
 */
export async function queueBootRun(
  queue: Queue,
  logger: Logger,
  { job, id, delay }: { job: string; id: string; delay: number },
) {
  try {
    await queue.add(
      job,
      {},
      {
        deduplication: { id },
        backoff: { type: 'exponential', delay },
        removeOnComplete: 24,
        removeOnFail: 24,
      },
    );
  } catch (error) {
    logger.error(`Could not queue the first ${job}: ${error}`);
  }
}
