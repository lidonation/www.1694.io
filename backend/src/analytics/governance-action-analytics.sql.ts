import { DEFAULT_PERIOD_EPOCHS, MAX_PERIOD_EPOCHS } from './analytics-period';
import {
  governanceActionStatusSql,
  TYPE_SQL,
} from '../governance-actions/governance-actions.sql';

export const ACTIONS_ON_RECORD_FROM = 507;

/** Receipt, lifecycle rows and epoch counts share one database snapshot. */
export const ACTION_ANALYTICS_SQL = `WITH h AS (
  SELECT epoch,finished_at FROM cardano_sync_completion WHERE scope='proposals-sync:all'
), horizon AS (
  SELECT COALESCE($3::int,(SELECT epoch FROM h)) AS epoch
), period AS (
  SELECT LEAST(COALESCE($2::int,epoch),epoch) AS hi,
    COALESCE($1::int,GREATEST(0,LEAST(COALESCE($2::int,epoch),epoch)-${DEFAULT_PERIOD_EPOCHS - 1})) AS lo,
    LEAST(epoch,(SELECT epoch FROM h)) AS now_epoch
  FROM horizon
), w AS (
  SELECT *,LEAST(hi,(SELECT epoch FROM h)) AS through FROM period
), actions AS (
  SELECT p.id,${TYPE_SQL} AS type,p.submission_epoch,p.ratified_epoch,p.enacted_epoch,
    p.facts_version,
    ${governanceActionStatusSql('w.through', true)} AS status,
    ${governanceActionStatusSql('w.now_epoch', true)} AS status_now,
    LEAST(p.ratified_epoch,p.enacted_epoch,p.expired_epoch,p.dropped_epoch,
      p.expiration_epoch::bigint+1) AS closed_epoch
  FROM proposals p CROSS JOIN w
  WHERE p.submission_epoch BETWEEN ${ACTIONS_ON_RECORD_FROM} AND w.now_epoch OR p.submission_epoch IS NULL
)
SELECT (SELECT epoch FROM h) AS latest_epoch,(SELECT finished_at::text FROM h) AS read_at,
  (SELECT now_epoch FROM w) AS now_epoch,(SELECT through FROM w) AS through_epoch,
  COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY submission_epoch,id) FROM actions a),'[]'::jsonb) AS actions,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('epoch',e.epoch,'count',e.count) ORDER BY e.epoch) FROM (
    SELECT epoch,(SELECT count(*)::int FROM proposals p
      WHERE p.submission_epoch BETWEEN ${ACTIONS_ON_RECORD_FROM} AND epoch
        AND (${governanceActionStatusSql('epoch', true)})='voting') AS count
    FROM w CROSS JOIN LATERAL generate_series(GREATEST(${ACTIONS_ON_RECORD_FROM},w.lo),
      CASE WHEN w.hi >= w.lo AND w.hi::bigint-w.lo < ${MAX_PERIOD_EPOCHS} AND w.now_epoch IS NOT NULL
        THEN w.through ELSE NULL END) epoch
  ) e),'[]'::jsonb) AS voting`;

/** Pots are independent of income reconciliation and of proposal availability. */
export const ACTION_DEPOSITS_SQL = `WITH h AS (
  SELECT latest_epoch,read_at FROM treasury_history_sync WHERE network=$1
)
SELECT (SELECT latest_epoch FROM h) AS latest_epoch,(SELECT read_at::text FROM h) AS read_at,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('epoch',epoch,'amount',deposits_proposal::text) ORDER BY epoch)
    FROM treasury_epochs WHERE network=$1 AND epoch BETWEEN GREATEST(${ACTIONS_ON_RECORD_FROM},$2::int)
      AND LEAST($3::int,(SELECT latest_epoch FROM h))),'[]'::jsonb) AS points`;
