import type { DataSource } from 'typeorm';
import type { PrivateUploadStore } from './private-upload.store';

/** Removes the records of deleted, unused and orphaned uploads; a trigger queues their files. */
export function removeExpiredUploads(db: DataSource): Promise<number> {
  return db.transaction(async (manager) => {
    const [, removed] = await manager.query<[unknown[], number]>(
      `DELETE FROM attachment a WHERE NOT legacy AND (
 a."deletedAt" IS NOT NULL OR (a."boundAt" IS NULL AND a."createdAt"<=clock_timestamp()-interval '24 hours') OR
 ((a."noteId" IS NOT NULL OR a."intendedNoteId" IS NOT NULL) AND NOT EXISTS
   (SELECT 1 FROM note n WHERE n.id=coalesce(a."noteId",a."intendedNoteId") AND n."deletedAt" IS NULL)) OR
 (a."commentId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM comment c WHERE c.id=a."commentId" AND c."deletedAt" IS NULL)))`,
    );
    await manager.query(
      `DELETE FROM upload_event WHERE created_at<clock_timestamp()-interval '24 hours'`,
    );
    return removed;
  });
}

/**
 * Deletes queued files from storage. PostgreSQL row locks coordinate concurrent
 * runs, and a file that could not be deleted stays queued for the next one.
 */
export function deleteQueuedFiles(
  db: DataSource,
  store: Pick<PrivateUploadStore, 'remove'>,
) {
  return db.transaction(async (manager) => {
    const queued = await manager.query<{ object_key: string }[]>(
      `SELECT object_key FROM upload_object_delete WHERE created_at<=clock_timestamp() ORDER BY created_at LIMIT 10 FOR UPDATE SKIP LOCKED`,
    );
    let deleted = 0;
    const failures: unknown[] = [];
    for (const { object_key: key } of queued) {
      // A successful write-intent is a live attachment, never garbage.
      const [live] = await manager.query<{ id: number }[]>(
        'SELECT id FROM attachment WHERE "objectKey"=$1',
        [key],
      );
      if (!live) {
        try {
          await store.remove(key);
          deleted++;
        } catch (error) {
          failures.push(error);
          continue;
        }
      }
      await manager.query(
        'DELETE FROM upload_object_delete WHERE object_key=$1',
        [key],
      );
    }
    return { deleted, failures };
  });
}
