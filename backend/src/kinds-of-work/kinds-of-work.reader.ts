import type { DataSource } from 'typeorm';
import type { KindOfWork } from './kinds-of-work';
import type { WorkKey } from './kinds-of-work.contract';

/** How a row of `treasury_project` is named here: some projects have no ID (#941). */
export const projectRefSql = (project: string) =>
  `COALESCE(${project}.project_id,${project}.funding_output)`;

/** The confirmed kind of one project or request, or null. A suggestion stays out. Each argument is SQL. */
export const kindOfWorkSql = (key: {
  network: string;
  subject: string;
  instanceId: string;
  ref: string;
}) => `(SELECT k.kind FROM treasury_kinds_of_work k
  WHERE k.network=${key.network} AND k.subject=${key.subject} AND k.ref=${key.ref}
    AND k.instance_id IS NOT DISTINCT FROM ${key.instanceId} AND k.reviewer IS NOT NULL
  ORDER BY k.id DESC LIMIT 1)`;

/** `aliases` are other IDs the same request had, such as a proposal before its action was linked. */
export async function readKindOfWork(
  db: Pick<DataSource, 'query'>,
  network: string | undefined,
  { subject, instanceId, ref }: WorkKey,
  aliases: string[] = [],
): Promise<KindOfWork | null> {
  const [row] = await db.query<{ kind: KindOfWork | null }[]>(
    `SELECT ${kindOfWorkSql({ network: '$1', subject: '$2', instanceId: '$3::text', ref: 'ANY($4::text[])' })} AS kind`,
    [network, subject, instanceId, [ref, ...aliases]],
  );
  return row?.kind ?? null;
}
