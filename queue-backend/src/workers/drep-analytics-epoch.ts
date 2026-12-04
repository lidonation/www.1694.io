import { OPTIONS as VOTING_OPTIONS } from '../governance/drep-epoch';

// The predicates match the directory's current counts in MiscellaneousService.
export const RECORD_DREP_EPOCH_SQL = `WITH counts AS (
  INSERT INTO drep_analytics_epoch (epoch_no, registered_dreps, active_dreps,
    counts_observed_at, delegating_addresses, delegators_observed_at)
  SELECT $1, COUNT(*), COUNT(*) FILTER (WHERE active = true AND retired = false),
    statement_timestamp(),
    CASE WHEN $2::boolean THEN (SELECT COUNT(DISTINCT stake_address) FROM drep_delegators) END,
    CASE WHEN $2::boolean THEN statement_timestamp() END
  FROM dreps
  ON CONFLICT (epoch_no) DO UPDATE SET
    delegating_addresses = EXCLUDED.delegating_addresses,
    delegators_observed_at = EXCLUDED.delegators_observed_at
  WHERE drep_analytics_epoch.delegating_addresses IS NULL
    AND EXCLUDED.delegating_addresses IS NOT NULL
  RETURNING epoch_no
), members AS (
  SELECT stake_address,drep_id,amount_lovelace FROM drep_delegators
  WHERE drep_id NOT IN (${VOTING_OPTIONS.map((id) => `'${id}'`).join(',')})
), bands AS (
  SELECT b.id,b.ordinal,COUNT(m.stake_address)::integer AS addresses,
    COALESCE(SUM(m.amount_lovelace),0)::text AS lovelace
  FROM delegation_size_bands b LEFT JOIN members m
    ON m.amount_lovelace >= b.lower_lovelace
      AND (b.upper_lovelace IS NULL OR m.amount_lovelace < b.upper_lovelace)
  GROUP BY b.id,b.ordinal
)
INSERT INTO delegation_size_epochs(epoch_no,observed_at,bands)
SELECT $1,statement_timestamp(),jsonb_agg(jsonb_build_object('id',id,'addresses',addresses,'lovelace',lovelace) ORDER BY ordinal)
FROM bands WHERE $2::boolean
  AND NOT EXISTS (SELECT 1 FROM members WHERE amount_lovelace IS NULL OR amount_lovelace < 0 OR stake_address IS NULL)
  AND NOT EXISTS (SELECT 1 FROM members GROUP BY stake_address HAVING COUNT(*) > 1)
HAVING COUNT(*)=5
ON CONFLICT(epoch_no) DO NOTHING`;
