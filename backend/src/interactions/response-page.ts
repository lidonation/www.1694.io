import type { DataSource, EntityManager } from 'typeorm';
import { uploadReceiptsByText } from '../attachment/upload-bindings';
import type {
  ResponsePage,
  ResponsePaging,
  ResponseSource,
} from './interactions.contract';

/** A visited path terminates corrupt historical cycles without rewriting old rows. */
export const descendantsSql = `WITH RECURSIVE descendants AS (
  SELECT id,ARRAY[id] AS path FROM comment WHERE id=$1
  UNION ALL SELECT c.id,d.path||c.id FROM comment c JOIN descendants d
    ON c."parentEntity"='comment' AND c."parentId"=d.id
    WHERE NOT c.id=ANY(d.path)
)`;

const treeSql = `WITH RECURSIVE tree AS (
  SELECT c.id,c.id AS top,ARRAY[c.id] AS path FROM comment c
    WHERE c."parentId"=$1 AND c."parentEntity"=$2 AND c."deletedAt" IS NULL
  UNION ALL SELECT c.id,t.top,t.path||c.id FROM comment c JOIN tree t
    ON c."parentEntity"='comment' AND c."parentId"=t.id
    WHERE c."deletedAt" IS NULL AND NOT c.id=ANY(t.path)
)`;

export async function readResponsePage(
  db: DataSource | EntityManager,
  parentId: number,
  parentEntity: string,
  paging: ResponsePaging = { offset: 0, limit: 10 },
): Promise<ResponsePage> {
  const [counts] = await db.query<{ total: number; roots: number }[]>(
    `${treeSql}
    SELECT count(*)::int AS total,count(DISTINCT top)::int AS roots FROM tree`,
    [parentId, parentEntity],
  );
  const data = await db.query<(ResponseSource & { top: number })[]>(
    `${treeSql}, selected AS (
    SELECT c.id FROM comment c WHERE c."parentId"=$1 AND c."parentEntity"=$2 AND c."deletedAt" IS NULL
    ORDER BY c."createdAt" DESC,c.id DESC OFFSET $3 LIMIT $4
  ) SELECT c.*,t.top FROM tree t JOIN selected s ON s.id=t.top JOIN comment c ON c.id=t.id
    ORDER BY c."createdAt",c.id`,
    [parentId, parentEntity, paging.offset, paging.limit],
  );
  const ids = data.map((row) => row.id);
  const reactions = ids.length
    ? await db.query<{ parentId: number }[]>(
        `SELECT * FROM reaction WHERE "parentEntity"='comment' AND "parentId"=ANY($1::int[]) AND "deletedAt" IS NULL`,
        [ids],
      )
    : [];
  const byParent = new Map<number, typeof reactions>();
  for (const reaction of reactions) {
    const group = byParent.get(reaction.parentId) ?? [];
    group.push(reaction);
    byParent.set(reaction.parentId, group);
  }
  const uploads = await uploadReceiptsByText(
    'manager' in db ? db.manager : db,
    ids,
    'response',
  );
  const roots = new Map<number, ResponseSource>();
  const hydrated = data.map(({ top, ...row }) => ({
    top,
    row: {
      ...row,
      attachments: (uploads.get(row.id) ?? []).map((upload) => upload.id),
      uploads: uploads.get(row.id) ?? [],
      reactions: byParent.get(row.id) ?? [],
      comments: [],
    },
  }));
  for (const { top, row } of hydrated) if (top === row.id) roots.set(top, row);
  for (const { top, row } of hydrated)
    if (top !== row.id) roots.get(top)?.comments.push(row);
  return {
    comments: [...roots.values()].reverse(),
    total: counts.total,
    nextOffset:
      paging.offset + paging.limit < counts.roots
        ? paging.offset + paging.limit
        : null,
  };
}
