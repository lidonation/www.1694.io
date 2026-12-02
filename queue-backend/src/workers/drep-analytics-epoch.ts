// The predicates match the directory's current counts in MiscellaneousService.
export const RECORD_DREP_EPOCH_SQL = `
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
    AND EXCLUDED.delegating_addresses IS NOT NULL`;
