import { notePublicationNotification } from '../notifications/note-publication-notification';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import type { Signature } from '../entities/signatures.entity';
import type { createNoteDto, UpdateNoteDto } from '../dto/createNoteDto';

export interface StoredNote {
  id: number;
  drepId: number;
  authorId: number;
  title: string;
  content: string;
  tag: string | null;
  visibility: string;
  version: number;
  editedAt: Date | null;
  publishedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  links: { text: string; url: string }[];
  attachments: number[];
}
/** Legacy simple-array tags are stored comma-joined; every write response returns an array. */
export const noteResponse = (note: StoredNote) => ({
  ...note,
  tag: note.tag ? note.tag.split(',') : [],
});
const conflict = (current: StoredNote | null) =>
  new ConflictException({
    statusCode: 409,
    message:
      'This note changed or was deleted. Load the current version before saving.',
    currentVersion: current?.version ?? null,
    current: current && !current.deletedAt ? noteResponse(current) : null,
  });

async function checkAttachments(
  manager: EntityManager,
  ids: number[],
  drepId: number,
) {
  if (!ids.length) return;
  const rows = await manager.query<{ id: number }[]>(
    `SELECT a.id FROM attachment a WHERE a.id=ANY($1::int[]) AND a."deletedAt" IS NULL AND (
    (a.parententity='drep' AND a.parentid=$2) OR
    (a.parententity='note' AND EXISTS (SELECT 1 FROM note n WHERE n.id=a.parentid AND n."drepId"=$2 AND n."deletedAt" IS NULL))) FOR SHARE OF a`,
    [ids, drepId],
  );
  if (new Set(rows.map((row) => row.id)).size !== new Set(ids).size)
    throw new BadRequestException({
      statusCode: 400,
      message:
        'An attachment is unavailable or does not belong to your profile.',
      issues: [
        {
          location: 'body',
          path: 'attachments',
          code: 'custom',
          message: 'Choose files uploaded to your profile.',
        },
      ],
    });
}

/** Locks claim + profile + note; retries, updates and notification creation commit together. */
export async function writeNote(
  db: DataSource,
  session: Pick<Signature, 'id' | 'stakeKey'>,
  input: createNoteDto | UpdateNoteDto,
  noteId?: number,
) {
  try {
    return await db.transaction(async (manager) => {
      if (!session?.id || !session.stakeKey)
        throw new ForbiddenException(
          'Sign in with the owner of a claimed DRep profile.',
        );
      const [claim] = await manager.query<
        { drepId: number; drep_bech32: string }[]
      >(
        `SELECT s."drepId",s.drep_bech32 FROM signature s WHERE s.id=$1 AND s."stakeKey"=$2
        AND NULLIF(s.drep_bech32,'') IS NOT NULL AND NULLIF(s."voterId",'') IS NOT NULL FOR UPDATE`,
        [session.id, session.stakeKey],
      );
      if (!claim?.drepId)
        throw new ForbiddenException(
          'Only a claimed DRep profile owner can write notes.',
        );
      const [profile] = await manager.query<{ id: number }[]>(
        'SELECT id FROM drep WHERE id=$1 AND "deletedAt" IS NULL FOR SHARE',
        [claim.drepId],
      );
      if (!profile)
        throw new NotFoundException('DRep associated with note not found!');
      await manager.query('SELECT pg_advisory_xact_lock(340,$1)', [
        claim.drepId,
      ]);
      let current: StoredNote | undefined;
      if (noteId !== undefined) {
        [current] = await manager.query<StoredNote[]>(
          'SELECT * FROM note WHERE id=$1 FOR UPDATE',
          [noteId],
        );
        if (current && current.drepId !== claim.drepId)
          throw new ForbiddenException(
            'Only the profile owner can edit this note.',
          );
        if (
          !current ||
          current.deletedAt ||
          current.version !== (input as UpdateNoteDto).version
        )
          throw conflict(current ?? null);
      } else {
        const [receipt] = await manager.query<{ note_id: number }[]>(
          'SELECT note_id FROM note_publish_request WHERE drep_id=$1 AND key=$2',
          [claim.drepId, (input as createNoteDto).idempotencyKey],
        );
        if (receipt) {
          const [existing] = await manager.query<StoredNote[]>(
            'SELECT * FROM note WHERE id=$1',
            [receipt.note_id],
          );
          if (!existing || existing.deletedAt) throw conflict(existing ?? null);
          return existing;
        }
      }
      if (input.attachments)
        await checkAttachments(manager, input.attachments, claim.drepId);
      const firstPublication =
        !current?.publishedAt &&
        ['everyone', 'delegators'].includes(
          input.visibility ?? current?.visibility,
        );
      let saved: StoredNote;
      if (current) {
        // PostgreSQL UPDATE returns [rows, affected], unlike SELECT and INSERT.
        const [updatedRows] = await manager.query<[StoredNote[], number]>(
          `UPDATE note SET title=$2,content=$3,tag=$4,visibility=$5,links=$6::jsonb,attachments=$7::jsonb,
          version=version+1,"editedAt"=clock_timestamp(),"updatedAt"=clock_timestamp(),"publishedAt"=CASE WHEN $8 THEN clock_timestamp() ELSE "publishedAt" END WHERE id=$1 RETURNING *`,
          [
            current.id,
            input.title ?? current.title,
            input.content ?? current.content,
            input.tag ? input.tag.join(',') : current.tag,
            input.visibility ?? current.visibility,
            JSON.stringify(input.links ?? current.links),
            JSON.stringify(input.attachments ?? current.attachments),
            firstPublication,
          ],
        );
        [saved] = updatedRows;
      } else {
        const create = input as createNoteDto;
        [saved] = await manager.query<StoredNote[]>(
          `INSERT INTO note (title,content,tag,visibility,"drepId","authorId",links,attachments,"publishedAt")
          VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,CASE WHEN $9 THEN clock_timestamp() ELSE NULL END) RETURNING *`,
          [
            create.title,
            create.content,
            create.tag?.join(',') ?? null,
            create.visibility,
            claim.drepId,
            session.id,
            JSON.stringify(create.links ?? []),
            JSON.stringify(create.attachments ?? []),
            firstPublication,
          ],
        );
      }
      if (noteId === undefined) {
        await manager.query(
          'INSERT INTO note_publish_request(drep_id,key,note_id) VALUES ($1,$2,$3)',
          [claim.drepId, (input as createNoteDto).idempotencyKey, saved.id],
        );
      }
      if (firstPublication) {
        const notification = notePublicationNotification(
          new Date(saved.createdAt).getTime(),
          claim.drep_bech32,
        );
        await manager.query(
          `INSERT INTO notification (title,message,type,recipient,"sourceNoteId")
          SELECT $1,$2,$3,s.id::text,$5 FROM signature s WHERE s."lastSignedIn">=clock_timestamp()-interval '14 days'
          AND s."voterId" IS DISTINCT FROM $4 AND EXISTS (SELECT 1 FROM drep_delegators d WHERE d.stake_address=s."stakeKey" AND d.drep_id=$4)`,
          [
            notification.title,
            notification.message,
            notification.type,
            claim.drep_bech32,
            saved.id,
          ],
        );
      }
      return saved;
    });
  } catch (caught) {
    const error: unknown = caught;
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === '23505' &&
      'constraint' in error &&
      error.constraint === 'UQ_note_drep_title'
    )
      throw new ConflictException({
        statusCode: 409,
        message: 'You already have a note with this title',
        field: 'title',
        issues: [
          {
            location: 'body',
            path: 'title',
            code: 'duplicate',
            message: 'You already have a note with this title',
          },
        ],
      });
    throw error;
  }
}
