import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';

export const VOTE_FRESHNESS_SQL = `SELECT updated_at, last_processed_id AS epoch
  FROM sync_state WHERE key='drep-votes:last-success'`;
interface Freshness {
  updatedAt: string | null;
  epoch: number | null;
  chainEpoch: number | null;
}
const cache = new WeakMap<
  DataSource,
  { value: Promise<Freshness>; until: number }
>();

export function getVoteFreshness(
  db: DataSource,
  chain: BlockfrostService,
): Promise<Freshness> {
  const existing = cache.get(db);
  if (existing && Date.now() < existing.until) return existing.value;
  const entry = { value: load(db, chain), until: Infinity };
  cache.set(db, entry);
  void entry.value.then(
    () => {
      entry.until = Date.now() + 60_000;
    },
    () => {
      cache.delete(db);
    },
  );
  return entry.value;
}
async function load(
  db: DataSource,
  chain: BlockfrostService,
): Promise<Freshness> {
  const [rows, tip] = await Promise.all([
    db.query<Array<{ updated_at: Date | string; epoch: string }>>(
      VOTE_FRESHNESS_SQL,
    ),
    chain.getLatestBlock().catch(() => null),
  ]);
  const row = rows[0];
  const time = row?.updated_at ? new Date(row.updated_at).getTime() : NaN;
  const epoch =
    row?.epoch !== undefined && row.epoch !== null ? Number(row.epoch) : NaN;
  const chainEpoch: unknown = tip?.epoch;
  return {
    updatedAt: Number.isFinite(time) ? new Date(time).toISOString() : null,
    epoch: Number.isSafeInteger(epoch) && epoch >= 0 ? epoch : null,
    chainEpoch:
      typeof chainEpoch === 'number' &&
      Number.isSafeInteger(chainEpoch) &&
      chainEpoch >= 0
        ? chainEpoch
        : null,
  };
}
