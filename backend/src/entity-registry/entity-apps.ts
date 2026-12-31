import type { DataSource } from 'typeorm';
import { ENTITY_APPS_SQL, LATEST_LEADERBOARDS_SQL } from './entity-apps.sql';

type Figures = { transactions: number; rank: number };
type Leaderboard = { generatedOn: string; source: string; readAt: Date };

export type EntityApp = {
  label: string;
  shared: boolean;
  /**
   * `not_tracked`: the leaderboard has no figures for this app, which says nothing about how
   * much it is used. `not_read`: a period has not been read yet, so we cannot tell.
   */
  status: 'tracked' | 'not_tracked' | 'not_read';
  /** As cardano.org writes it. Null unless tracked. */
  name: string | null;
  /** Null for a tracked app when that period's file does not list it. */
  last30Days: Figures | null;
  last365Days: Figures | null;
  /** 30-day transactions at each snapshot, oldest first. Null where the app was not listed. */
  trend: { on: string; transactions: number | null }[];
};
export type EntityApps = {
  /** Null until that period is first read. */
  last30Days: Leaderboard | null;
  last365Days: Leaderboard | null;
  /** One for each app. Their figures are never added up: one transaction can use two apps. */
  apps: EntityApp[];
};

/** An entity's apps on the cardano.org leaderboard (#889), matched only by the labels in its records. */
export async function readEntityApps(
  db: Pick<DataSource, 'query'>,
  entityId: string,
): Promise<EntityApps> {
  const latest = await db.query<(Leaderboard & { days: number })[]>(
    LATEST_LEADERBOARDS_SQL,
  );
  const leaderboard = (period: number): Leaderboard | null => {
    const found = latest.find(({ days }) => days === period);
    if (!found) return null;
    const { generatedOn, source, readAt } = found;
    return { generatedOn, source, readAt };
  };
  const last30Days = leaderboard(30);
  const last365Days = leaderboard(365);
  // Read by date: a snapshot saved in between must not put its figures under an older date.
  const rows = await db.query<Omit<EntityApp, 'status'>[]>(ENTITY_APPS_SQL, [
    entityId,
    last30Days?.generatedOn ?? null,
    last365Days?.generatedOn ?? null,
  ]);
  const absent = last30Days && last365Days ? 'not_tracked' : 'not_read';
  return {
    last30Days,
    last365Days,
    apps: rows.map((app) => ({
      ...app,
      status: app.last30Days || app.last365Days ? 'tracked' : absent,
    })),
  };
}
