import { NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { Signature } from '../entities/signatures.entity';

export const noteUnavailable = () =>
  new NotFoundException({
    statusCode: 404,
    error: 'Not Found',
    message: 'This note is not available.',
    delegationCheckFailed: false,
  });

/**
 * The NoteDeletionIntegrity child guard rejects comment/reaction/attachment
 * writes under a removed note with 23503; answer those with the uniform 404.
 */
export function rethrowRemovedNote(error: unknown): never {
  if ((error as { code?: string } | null)?.code === '23503')
    throw noteUnavailable();
  throw error;
}

/** Only an explicit, owner-confirmed DELETE may call this transaction. */
export async function deleteNote(
  db: DataSource,
  id: number,
  session?: Pick<Signature, 'id' | 'stakeKey'>,
) {
  if (!session?.id || !session.stakeKey) throw noteUnavailable();
  await db.transaction(async (manager) => {
    const [claim] = await manager.query<{ drepId: number }[]>(
      `SELECT s."drepId" FROM signature s WHERE s.id=$1 AND s."stakeKey"=$2
       AND NULLIF(s.drep_bech32,'') IS NOT NULL AND NULLIF(s."voterId",'') IS NOT NULL FOR UPDATE`,
      [session.id, session.stakeKey],
    );
    if (!claim?.drepId) throw noteUnavailable();
    const [profile] = await manager.query<{ id: number }[]>(
      'SELECT id FROM drep WHERE id=$1 AND "deletedAt" IS NULL FOR SHARE',
      [claim.drepId],
    );
    if (!profile) throw noteUnavailable();
    await manager.query('SELECT pg_advisory_xact_lock(340,$1)', [claim.drepId]);
    const [note] = await manager.query<{ id: number; attachments: number[] }[]>(
      'SELECT id,attachments FROM note WHERE id=$1 AND "drepId"=$2 AND "deletedAt" IS NULL FOR UPDATE',
      [id, claim.drepId],
    );
    if (!note) throw noteUnavailable();
    const descendants = await manager.query<{ id: number }[]>(
      `WITH RECURSIVE tree AS (
        SELECT id FROM comment WHERE ("parentEntity"='note' AND "parentId"=$1) OR "noteId"=$1
        UNION
        SELECT c.id FROM comment c JOIN tree t ON
          (c."parentEntity"='comment' AND c."parentId"=t.id) OR c."commentId"=t.id
      ) SELECT id FROM tree`,
      [id],
    );
    const comments = descendants.map((row) => row.id);
    await manager.query('DELETE FROM notification WHERE "sourceNoteId"=$1', [
      id,
    ]);
    await manager.query(
      `DELETE FROM reaction WHERE ("parentEntity"='note' AND "parentId"=$1)
      OR ("parentEntity"='comment' AND "parentId"=ANY($2::int[])) OR "commentId"=ANY($2::int[])`,
      [id, comments],
    );
    await manager.query(
      `DELETE FROM attachment a WHERE (
      (a.parententity='note' AND a.parentid=$1) OR a."noteId"=$1 OR
      (a.parententity='comment' AND a.parentid=ANY($2::int[])) OR a."commentId"=ANY($2::int[]) OR
      (a.id=ANY($3::int[]) AND a.parententity='drep' AND a.parentid=$4
      AND NOT EXISTS (SELECT 1 FROM note other WHERE other.id<>$1 AND other.attachments @> jsonb_build_array(a.id))))`,
      [id, comments, note.attachments, claim.drepId],
    );
    await manager.query('DELETE FROM comment WHERE id=ANY($1::int[])', [
      comments,
    ]);
    await manager.query('DELETE FROM note WHERE id=$1', [id]);
  });
}
