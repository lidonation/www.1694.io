import type { EntityManager } from 'typeorm';
import { drepIdAliasKey } from './drep-stake.util';
import { snapshotDrepAlias } from './delegator-stake.sql';

/** Readers and reconciliation must include the same canonical/legacy target identities. */
export async function resolveTimelineAliases(
  db: Pick<EntityManager, 'query'>,
  voterId: string,
): Promise<string[]> {
  const key = drepIdAliasKey(voterId);
  const rows = await db.query<{ drep_id: string }[]>(
    `SELECT drep_id FROM dreps WHERE drep_id=$1 OR ($2::text IS NOT NULL AND length(hex)>=56 AND lower(right(hex,56))=$2)`,
    [voterId, key.startsWith('hex:') ? key.slice(4) : null],
  );
  const ids = [voterId, ...rows.map((row) => row.drep_id)];
  return [...new Set([...ids, ...ids.map(snapshotDrepAlias)])];
}
