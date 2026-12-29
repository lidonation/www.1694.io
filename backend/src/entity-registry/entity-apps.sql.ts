/** The latest snapshot of each period: when cardano.org made it and when we last read it. */
export const LATEST_LEADERBOARDS_SQL = `SELECT DISTINCT ON(days) days,generated_on::text AS "generatedOn",source,read_at AS "readAt"
  FROM app_leaderboard_snapshots ORDER BY days,generated_on DESC`;

/**
 * $1 entity: its apps by the label in its records, with the figures of the 30-day snapshot
 * of $2 and the 365-day snapshot of $3, and one trend point for each 30-day snapshot up to
 * $2. A snapshot without the app gives null.
 */
export const ENTITY_APPS_SQL = `SELECT i.ref AS label,i.shared,COALESCE(m.name,y.name) AS name,
    CASE WHEN m.label IS NOT NULL THEN jsonb_build_object('transactions',m.transactions,'rank',m.rank) END AS "last30Days",
    CASE WHEN y.label IS NOT NULL THEN jsonb_build_object('transactions',y.transactions,'rank',y.rank) END AS "last365Days",
    COALESCE((SELECT jsonb_agg(jsonb_build_object('on',s.generated_on,'transactions',f.transactions) ORDER BY s.generated_on)
      FROM app_leaderboard_snapshots s LEFT JOIN app_leaderboard_figures f
        ON f.days=s.days AND f.generated_on=s.generated_on AND f.label=i.ref
      WHERE s.days=30 AND s.generated_on<=$2::date),'[]'::jsonb) AS trend
  FROM entity_work_items i
  LEFT JOIN app_leaderboard_figures m ON m.days=30 AND m.generated_on=$2::date AND m.label=i.ref
  LEFT JOIN app_leaderboard_figures y ON y.days=365 AND y.generated_on=$3::date AND y.label=i.ref
  WHERE i.entity_id=$1 AND i.kind='leaderboard_app' ORDER BY i.ref`;
