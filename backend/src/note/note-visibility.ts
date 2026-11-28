import type { DataSource } from 'typeorm';

/** The reader key must come from JwtStrategy. Unknown/deleted/draft notes are never readable. */
export async function resolveNoteVisibility(
  db: DataSource,
  drepIds: string[],
  sessionStakeKey?: string,
): Promise<string[]> {
  if (!sessionStakeKey) return ['everyone'];
  try {
    const [row] = await db.query<{ owner: boolean; delegator: boolean }[]>(
      `
      SELECT EXISTS(SELECT 1 FROM signature s WHERE s."stakeKey"=$1 AND (s."voterId"=ANY($2::text[]) OR s.drep_bech32=ANY($2::text[]))) AS owner,
       COALESCE((SELECT drep_id=ANY($2::text[]) FROM drep_delegators WHERE stake_address=$1 ORDER BY updated_at DESC,drep_id LIMIT 1),false) AS delegator`,
      [sessionStakeKey, drepIds],
    );
    return row?.owner
      ? ['everyone', 'delegators', 'myself']
      : row?.delegator
        ? ['everyone', 'delegators']
        : ['everyone'];
  } catch {
    return ['everyone'];
  }
}
