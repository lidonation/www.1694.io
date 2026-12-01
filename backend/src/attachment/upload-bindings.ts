import { noteUnavailable } from '../note/note-deleter';
import {
  legacyUploadPath,
  uploadPath,
  type UploadReceipt,
} from './upload-contract';
import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { isUploadAddress } from './upload-contract';

/** Locks eligible uploads before note creation/update. A URL alone conveys no ownership. */
export async function checkNoteUploads(
  manager: EntityManager,
  ids: number[],
  drepId: number,
  stakeKey: string,
  noteId?: number,
) {
  if (!ids.length) return;
  const rows = await manager.query<{ id: number }[]>(
    `SELECT a.id FROM attachment a WHERE a.id=ANY($1::int[]) AND a."deletedAt" IS NULL AND (
  (a."boundAt" IS NOT NULL AND a."noteId"=$4 AND a."commentId" IS NULL) OR
  (NOT a.legacy AND a.kind='note' AND a.uploader=$3 AND a."intendedDrepId"=$2 AND a."boundAt" IS NULL
   AND (a."intendedNoteId" IS NULL OR a."intendedNoteId"=$4) AND a."createdAt">clock_timestamp()-interval '24 hours')) FOR UPDATE OF a`,
    [ids, drepId, stakeKey, noteId ?? null],
  );
  if (new Set(rows.map((r) => r.id)).size !== new Set(ids).size)
    throw new BadRequestException({
      statusCode: 400,
      message: 'An attachment is unavailable or does not belong to this note.',
      issues: [
        {
          location: 'body',
          path: 'attachments',
          code: 'custom',
          message: 'Choose files uploaded by you for this note.',
        },
      ],
    });
}
export async function bindNoteUploads(
  manager: EntityManager,
  ids: number[],
  noteId: number,
) {
  await manager.query(
    `UPDATE attachment SET "noteId"=$2,"intendedNoteId"=$2,"boundAt"=clock_timestamp(),parententity='note',parentid=$2
  WHERE id=ANY($1::int[]) AND "boundAt" IS NULL`,
    [ids, noteId],
  );
  await manager.query(
    `DELETE FROM attachment WHERE "noteId"=$1 AND "commentId" IS NULL AND NOT(id=ANY($2::int[]))`,
    [noteId, ids],
  );
}
/** Markdown parser/renderer still decides display. This extracts only exact issued API addresses. */
export function referencedUploadIds(
  content: string,
  apiOrigin: string,
): string[] {
  const candidates =
    content.match(
      /https?:\/\/[^\s<>"()[\]]+|\/attachments\/files\/[0-9a-f-]+/gi,
    ) ?? [];
  return [
    ...new Set(
      candidates
        .filter((value) => isUploadAddress(value, apiOrigin))
        .map((value) => new URL(value, apiOrigin).pathname.split('/').at(-1)),
    ),
  ];
}
export async function bindResponseUploads(
  manager: EntityManager,
  responseId: number,
  noteId: number,
  stakeKey: string,
  content: string,
  apiOrigin: string,
) {
  const publicIds = referencedUploadIds(content, apiOrigin);
  if (publicIds.length)
    await manager.query(
      `UPDATE attachment SET "commentId"=$1,"boundAt"=clock_timestamp(),parententity='comment',parentid=$1
  WHERE "publicId"=ANY($2::uuid[]) AND uploader=$3 AND kind='response' AND "intendedNoteId"=$4 AND "boundAt" IS NULL
  AND "createdAt">clock_timestamp()-interval '24 hours' AND "deletedAt" IS NULL AND NOT legacy`,
      [responseId, publicIds, stakeKey, noteId],
    );
  return responseUploadIds(manager, responseId);
}
export async function responseUploadIds(
  manager: EntityManager,
  responseId: number,
): Promise<number[]> {
  const rows = await manager.query<{ id: number }[]>(
    `SELECT id FROM attachment WHERE "commentId"=$1 AND "boundAt" IS NOT NULL AND "deletedAt" IS NULL ORDER BY id`,
    [responseId],
  );
  return rows.map((row) => row.id);
}
/** Resolves legacy nested replies without trusting body rootEntity/rootEntityId. Cycles fail closed. */
export async function responseNoteId(
  manager: EntityManager,
  parentId: number,
  parentEntity: string,
): Promise<number> {
  if (parentEntity === 'note') return parentId;
  const [root] = await manager.query<{ noteId: number }[]>(
    `WITH RECURSIVE parents AS (
  SELECT id,"parentId","parentEntity",ARRAY[id] AS visited FROM comment WHERE id=$1 AND "deletedAt" IS NULL
  UNION ALL SELECT c.id,c."parentId",c."parentEntity",p.visited||c.id FROM comment c JOIN parents p ON p."parentEntity"='comment' AND c.id=p."parentId"
  WHERE NOT c.id=ANY(p.visited) AND c."deletedAt" IS NULL
 ) SELECT "parentId" AS "noteId" FROM parents WHERE "parentEntity"='note' LIMIT 1`,
    [parentId],
  );
  if (!root) throw noteUnavailable();
  return root.noteId;
}

type ReceiptRow = Omit<UploadReceipt, 'url' | 'legacyUrl'> & {
  legacyName: string | null;
};

function toUploadReceipt({ legacyName, ...row }: ReceiptRow): UploadReceipt {
  const legacyUrl =
    typeof legacyName === 'string' ? legacyUploadPath(legacyName) : undefined;
  return {
    ...row,
    url: uploadPath(row.publicId),
    ...(legacyUrl && { legacyUrl }),
  };
}

/** Both database ids and public UUIDs are returned, so renderers can match each issued address. */
export async function uploadReceipts(
  manager: EntityManager,
  textId: number,
  kind: 'note' | 'response',
) {
  const rows = await manager.query<ReceiptRow[]>(
    `SELECT id,"publicId","originalName" AS name,"mediaType","sizeBytes",CASE WHEN legacy THEN name END AS "legacyName" FROM attachment
  WHERE ${kind === 'note' ? '"noteId"=$1 AND "commentId" IS NULL' : '"commentId"=$1'} AND "boundAt" IS NOT NULL AND "deletedAt" IS NULL ORDER BY id`,
    [textId],
  );
  return rows.map(toUploadReceipt);
}

/** One query for a page of texts; every requested id gets a list, possibly empty. */
export async function uploadReceiptsByText(
  manager: EntityManager,
  textIds: number[],
  kind: 'note' | 'response',
) {
  if (!textIds.length) return new Map<number, UploadReceipt[]>();
  const rows = await manager.query<(ReceiptRow & { textId: number })[]>(
    `SELECT id,${kind === 'note' ? '"noteId"' : '"commentId"'} AS "textId","publicId","originalName" AS name,"mediaType","sizeBytes",CASE WHEN legacy THEN name END AS "legacyName" FROM attachment
 WHERE ${kind === 'note' ? '"noteId"=ANY($1::int[]) AND "commentId" IS NULL' : '"commentId"=ANY($1::int[])'} AND "boundAt" IS NOT NULL AND "deletedAt" IS NULL ORDER BY id`,
    [textIds],
  );
  return new Map(
    textIds.map((id) => [
      id,
      rows
        .filter((row) => row.textId === id)
        .map(({ textId: _textId, ...row }) => toUploadReceipt(row)),
    ]),
  );
}
