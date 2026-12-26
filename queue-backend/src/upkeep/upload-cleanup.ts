import { Processor, WorkerHost } from '@nestjs/bullmq';
import { DataSource } from 'typeorm';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { failureReasons, plural } from './failure-reasons';
import { PrivateUploadStore } from './shared/uploads/private-upload.store';
import {
  deleteQueuedFiles,
  removeExpiredUploads,
} from './shared/uploads/upload-cleanup';

/** Removes unused uploads and deletes their files from storage. */
@Processor(Queues.UPLOAD_CLEANUP, { metrics: WORKER_METRICS })
export class UploadCleanup extends WorkerHost {
  constructor(
    private readonly db: DataSource,
    private readonly store: PrivateUploadStore,
  ) {
    super();
  }

  async process() {
    // Files queued earlier are deleted even when expiring uploads fails.
    const [expiry] = await Promise.allSettled([removeExpiredUploads(this.db)]);
    const { deleted, failures } = await deleteQueuedFiles(this.db, this.store);
    const expired = expiry.status === 'fulfilled' ? expiry.value : 0;
    const problems: string[] = [];
    if (expiry.status === 'rejected')
      problems.push(
        `expired uploads could not be removed (${failureReasons([expiry.reason])})`,
      );
    if (failures.length)
      problems.push(
        `${failures.length} of ${deleted + failures.length} files could not be deleted (${failureReasons(
          failures,
          // A storage error's message can name the bucket and key.
          (error) => (error instanceof Error ? error.name : 'unknown error'),
        )})`,
      );
    if (problems.length)
      throw new Error(
        `${problems.join('; ')}. ${plural(expired, 'upload')} expired, ${plural(deleted, 'file')} deleted.`,
      );
    return { expired, deleted };
  }
}
