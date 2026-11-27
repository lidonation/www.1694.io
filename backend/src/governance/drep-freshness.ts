import type { DataSource } from 'typeorm';
import type { DRepDatasetFreshness } from 'src/common/types';

/** One aggregate; never hydrate the directory a second time just for provenance. */
export const DREP_FRESHNESS_SQL = `
  SELECT (SELECT updated_at FROM sync_state WHERE key = 'dreps:last-success') AS updated_at,
         CASE WHEN COUNT(*) > 0 AND COUNT(snapshot_epoch_no) = COUNT(*)
                   AND MIN(snapshot_epoch_no) >= 0
              THEN MIN(snapshot_epoch_no) ELSE NULL END AS epoch
    FROM dreps`;

const cache = new WeakMap<
  DataSource,
  {
    value?: DRepDatasetFreshness;
    expiresAt: number;
    inFlight?: Promise<DRepDatasetFreshness>;
  }
>();

/** Shared public-only provenance for Home metrics and the directory. */
export async function getDRepFreshness(
  db: DataSource,
): Promise<DRepDatasetFreshness> {
  let entry = cache.get(db);
  if (!entry) {
    entry = { expiresAt: 0 };
    cache.set(db, entry);
  }
  if (entry.value && Date.now() < entry.expiresAt) return { ...entry.value };
  if (entry.inFlight === undefined) {
    const current = entry;
    current.inFlight = db
      .query<Array<{ updated_at: unknown; epoch: unknown }>>(DREP_FRESHNESS_SQL)
      .then(([row]) => {
        const raw = row?.updated_at;
        const time =
          raw instanceof Date || (typeof raw === 'string' && raw.length > 0)
            ? new Date(raw).getTime()
            : NaN;
        const epoch = row?.epoch;
        const value = {
          updatedAt: Number.isFinite(time)
            ? new Date(time).toISOString()
            : null,
          epoch:
            typeof epoch === 'number' &&
            Number.isSafeInteger(epoch) &&
            epoch >= 0
              ? epoch
              : null,
        };
        current.value = value;
        current.expiresAt = Date.now() + 60_000;
        return value;
      })
      .finally(() => {
        current.inFlight = undefined;
      });
  }
  return { ...(await entry.inFlight) };
}
