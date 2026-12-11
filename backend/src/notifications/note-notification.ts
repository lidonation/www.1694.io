import type { DataSource } from 'typeorm';
import type { createNotificationDto } from '../dto/createNotificationDto';

/** Resolve the real parent and share-lock it against deletion before delivering. */
export async function createNoteNotification(
  db: DataSource,
  content: createNotificationDto,
  recipient: number,
  parentId: number,
  parentEntity: 'note' | 'comment',
  createdAt = new Date(),
) {
  if (!Number.isInteger(recipient)) return;
  return db.transaction(async (manager) => {
    const [note] = await manager.query<{ id: number }[]>(
      `SELECT id FROM note WHERE id=note_root_id($1,$2) AND "deletedAt" IS NULL FOR SHARE`,
      [parentId, parentEntity],
    );
    if (!note) return;
    await manager.query(
      `INSERT INTO notification (title,message,type,recipient,"createdAt","sourceNoteId")
      SELECT $1,$2,$3,s.id::text,$5,$6 FROM signature s WHERE s.id=$4`,
      [
        content.title,
        content.message,
        content.type,
        recipient,
        createdAt,
        note.id,
      ],
    );
  });
}
