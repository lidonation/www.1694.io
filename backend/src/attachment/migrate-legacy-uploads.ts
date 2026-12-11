import type { DataSource } from 'typeorm';
import type { PrivateUploadStore } from './private-upload.store';
interface LegacyUpload {
  id: number;
  publicId: string;
  url: Buffer;
  mediaType: string;
}
/** Operator-only resumable copy. The old name and all text stay unchanged. */
export async function migrateLegacyUploads(
  db: DataSource,
  store: PrivateUploadStore,
) {
  const [counts] = await db.query<
    { oldAddresses: string; unrecorded: string }[]
  >(
    `SELECT count(*)::text AS "oldAddresses",count(*) FILTER(WHERE "noteId" IS NULL AND "commentId" IS NULL)::text AS unrecorded FROM attachment WHERE legacy`,
  );
  let moved = 0;
  while (true) {
    const done = await db.transaction(async (manager) => {
      const [row] = await manager.query<LegacyUpload[]>(
        'SELECT * FROM attachment WHERE legacy AND "objectKey" IS NULL AND url IS NOT NULL ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED',
      );
      if (!row) return false;
      const key = `uploads/${row.publicId}`;
      await store.put(key, Buffer.from(row.url), row.mediaType);
      await manager.query(
        'UPDATE attachment SET "objectKey"=$2,url=NULL WHERE id=$1',
        [row.id, key],
      );
      return true;
    });
    if (!done) break;
    moved++;
  }
  return { ...counts, moved };
}
