import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';

/** Match the trusted exporter's canonical CIP-129 target even for legacy API URLs. */
export function snapshotDrepAlias(id: string): string {
  let drep: DRep;
  try {
    drep = DRep.from_bech32(id);
  } catch {
    return id;
  }
  try {
    return drep.to_bech32(true);
  } finally {
    drep.free();
  }
}

/**
 * Read indexed derived events, not fabricated ledger transactions; rollback cascades immediately.
 * $7 is the signed-off snapshot network; NULL serves nothing.
 */
export const STAKE_CHANGE_SOURCE_SQL = `SELECT
  'stake-'||n.network||'-'||n.drep_id||'-'||n.epoch_no||'-'||n.stake_address AS id,
  n.epoch_no AS epoch,c.boundary_time AS timestamp,'delegation'::text AS filter,
  jsonb_build_object('id','stake-'||n.network||'-'||n.drep_id||'-'||n.epoch_no||'-'||n.stake_address,
    'type','stake_change','eventType','stake_change','origin','chain',
    'timestamp',c.boundary_time,'epochNo',n.epoch_no,'epoch',n.epoch_no,
    'txHash',NULL,'tx_hash',NULL,'stake_address',n.stake_address,
    'deltaLovelace',n.delta_lovelace::text,
    'stakeAfterLovelace',n.stake_after_lovelace::text,'total_stake',n.stake_after_lovelace::text) AS entry
  FROM delegator_stake_change_events n
  JOIN delegator_stake_epochs c USING(network,drep_id,epoch_no)
  JOIN delegator_stake_epochs b ON b.network=c.network AND b.drep_id=c.drep_id AND b.epoch_no=n.previous_epoch
  WHERE n.network=$7::text AND c.complete AND b.complete AND n.drep_id=ANY($1::text[]) AND n.epoch_no BETWEEN 0 AND $4::integer`;

/** Run in the same SQL statement/snapshot as the returned entries. $8/$9 are page bounds. */
export const STAKE_CHANGE_COVERAGE_SQL = `$7::text IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM generate_series($8::integer,$9::integer) e(epoch)
  WHERE NOT EXISTS (
    SELECT 1 FROM delegator_stake_epochs c
    JOIN delegator_stake_epochs b ON b.network=c.network AND b.drep_id=c.drep_id AND b.epoch_no=c.epoch_no-1
    WHERE c.network=$7::text AND c.drep_id=ANY($1::text[]) AND c.epoch_no=e.epoch AND c.complete AND b.complete
      AND c.boundary_slot>b.boundary_slot AND c.boundary_time>b.boundary_time
  )
)`;
