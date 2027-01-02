import { isDeepStrictEqual } from 'node:util';
import { kindFileSchema } from './kinds-of-work.contract';

/** Adds the kinds of one dated file and returns how many were added. Loading it again adds nothing. */
export async function loadKindsOfWork(
  db: { query(sql: string, parameters: unknown[]): Promise<unknown> },
  file: string,
  input: unknown,
): Promise<number> {
  const { network, entries } = kindFileSchema.parse(input);
  const key = (row: { subject: string; instance_id: string; ref: string }) =>
    `${row.subject} ${row.instance_id} ${row.ref}`;
  const sorted = <T extends Parameters<typeof key>[0]>(rows: T[]) =>
    rows.sort((a, b) => (key(a) < key(b) ? -1 : 1));
  const kinds = sorted(
    entries.map((entry) => ({
      subject: entry.subject,
      instance_id: entry.instanceId,
      ref: entry.ref,
      kind: entry.kind,
      note: entry.note,
      reviewer: entry.reviewer,
      reviewed_on: entry.reviewedOn,
    })),
  );
  const loaded = sorted(
    (await db.query(
      `SELECT subject,instance_id,ref,kind,note,reviewer,reviewed_on::text
       FROM treasury_kinds_of_work WHERE network=$1 AND file=$2`,
      [network, file],
    )) as typeof kinds,
  );
  if (loaded.length) {
    if (isDeepStrictEqual(loaded, kinds)) return 0;
    throw new Error(
      `${file} has changed since it was loaded. Put the correction in a new dated file.`,
    );
  }
  await db.query(
    `INSERT INTO treasury_kinds_of_work(network,file,subject,instance_id,ref,kind,note,reviewer,reviewed_on)
    SELECT $1,$2,k.* FROM jsonb_to_recordset($3::jsonb) AS k(subject text,instance_id text,ref text,
      kind text,note text,reviewer text,reviewed_on date)`,
    [network, file, JSON.stringify(kinds)],
  );
  return kinds.length;
}
