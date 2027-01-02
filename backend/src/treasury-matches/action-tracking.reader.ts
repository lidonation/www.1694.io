import type { DataSource } from 'typeorm';

export interface ActionTracking {
  /** 'unmatched' means nobody has reviewed this withdrawal yet. It says nothing about what was paid. */
  state: 'project' | 'contract' | 'wallet' | 'unmatched';
  matches: Array<{
    /** The treasury contract instance. Null for an ordinary wallet. */
    instanceId: string | null;
    projectId: string | null;
    vendor: { slug: string; name: string } | null;
  }>;
}

type MatchRow = ActionTracking['matches'][number] & {
  tracking: Exclude<ActionTracking['state'], 'unmatched'>;
};

/**
 * Reviewed matches with reviewed vendors only: a suggestion stays out of every public answer.
 * Null off Mainnet, where the tracked contracts are, so another network never waits for a review (#864).
 */
export async function readActionTracking(
  db: Pick<DataSource, 'query'>,
  network: string | undefined,
  actionRef: string,
): Promise<ActionTracking | null> {
  if (network !== 'mainnet') return null;
  const rows = await db.query<MatchRow[]>(
    `SELECT m.tracking,m.instance_id AS "instanceId",m.project_id AS "projectId",
      CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('slug',e.slug,'name',COALESCE(n.value#>>'{}',e.slug)) END AS vendor
    FROM treasury_action_matches m
    LEFT JOIN entities e ON e.id=entity_current(m.vendor_entity_id) AND m.vendor_reviewer IS NOT NULL
    LEFT JOIN entity_details n ON n.entity_id=e.id AND n.field='name'
    WHERE m.network=$1 AND m.action_ref=$2 AND m.reviewer IS NOT NULL
    ORDER BY m.project_id,m.instance_id`,
    [network, actionRef],
  );
  return {
    state: rows[0]?.tracking ?? 'unmatched',
    matches: rows.map(({ instanceId, projectId, vendor }) => ({
      instanceId,
      projectId,
      vendor,
    })),
  };
}
