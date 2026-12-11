import type { DataSource, EntityManager } from 'typeorm';

/** A session owns a profile while one of its signatures holds a completed, undeleted claim on it. */
export const OWNED_CLAIMS_FROM_SQL = `FROM signature s
  JOIN drep d ON d.id=s."drepId" AND d."deletedAt" IS NULL
  WHERE s."stakeKey"=$1 AND NULLIF(s.drep_bech32,'') IS NOT NULL AND NULLIF(s."voterId",'') IS NOT NULL`;
const OWNED_PROFILES_SQL = `SELECT DISTINCT s."drepId" AS id ${OWNED_CLAIMS_FROM_SQL}`;

export async function ownedProfileIds(
  db: DataSource | EntityManager,
  stakeKey?: string,
): Promise<number[]> {
  if (!stakeKey) return [];
  const rows = await db.query<{ id: number }[]>(OWNED_PROFILES_SQL, [stakeKey]);
  return rows.map((row) => Number(row.id));
}
