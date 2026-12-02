import type { EntityManager } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';

/** Negative results are cached too; provider failures must not erase a known name. */
export async function syncPoolMetadata(
  db: Pick<EntityManager, 'query'>,
  chain: Pick<BlockfrostService, 'getPoolMetadata'>,
  voter: string,
): Promise<void> {
  const [cached] = await db.query<Array<{ fresh: boolean }>>(
    `SELECT fetched_at>now()-interval '1 day' AS fresh FROM governance_pool_metadata WHERE pool_id=$1`,
    [voter],
  );
  if (cached?.fresh) return;
  const metadata = await chain.getPoolMetadata(voter);
  const text = (value: unknown, max: number): string | null =>
    typeof value === 'string' && value.trim().length > 0 && value.length <= max
      ? value.trim()
      : null;
  await db.query(
    `INSERT INTO governance_pool_metadata(pool_id,name,ticker) VALUES($1,$2,$3)
    ON CONFLICT(pool_id) DO UPDATE SET name=EXCLUDED.name,ticker=EXCLUDED.ticker,fetched_at=now()`,
    [voter, text(metadata?.name, 200), text(metadata?.ticker, 20)],
  );
}
