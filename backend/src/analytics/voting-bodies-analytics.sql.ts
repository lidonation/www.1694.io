import { CLOSED_EPOCH_SQL } from '../miscellaneous/directory-metrics';

export const BODY_ACTIONS_SQL = `SELECT
  (SELECT MIN(${CLOSED_EPOCH_SQL}) FROM proposals WHERE ${CLOSED_EPOCH_SQL}<=$3) AS first_epoch,
  (SELECT epoch FROM cardano_sync_completion WHERE scope='proposals-sync:all') AS latest_epoch,
  (SELECT finished_at FROM cardano_sync_completion WHERE scope='proposals-sync:all') AS updated_at,
  COALESCE((SELECT jsonb_agg(a ORDER BY closed_epoch,id) FROM (
    SELECT id,governance_type,governance_description,expiration_epoch,
      ratified_epoch,enacted_epoch,dropped_epoch,expired_epoch,${CLOSED_EPOCH_SQL} AS closed_epoch
    FROM proposals WHERE ${CLOSED_EPOCH_SQL} BETWEEN $2 AND $1
  ) a),'[]'::jsonb) AS actions`;

/** This is header coverage, not a claim that the producer has been activated/backfilled. */
export const BODY_POOL_COVERAGE_SQL = `SELECT MIN(e.epoch_no) AS first_epoch
  FROM governance_stake_epochs e WHERE e.body='spo' AND e.complete AND e.epoch_no<=$1
    AND e.expected_members=(SELECT COUNT(*) FROM governance_stake_epoch_members m WHERE m.body=e.body AND m.epoch_no=e.epoch_no)`;
