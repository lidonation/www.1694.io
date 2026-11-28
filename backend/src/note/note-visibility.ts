import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';

const logger = new Logger('NoteVisibility');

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
    if (row?.owner) return ['everyone', 'delegators', 'myself'];
    if (row?.delegator) return ['everyone', 'delegators'];
    return ['everyone'];
  } catch (error) {
    // Fail closed to the public audience, but keep the outage visible.
    logger.warn(
      `Reader audience lookup failed; serving public notes only: ${error instanceof Error ? error.message : String(error)}`,
    );
    return ['everyone'];
  }
}
