import { CLOSED_EPOCH_SQL } from 'src/miscellaneous/directory-metrics';

// Complete distributions take precedence; a legacy observation is not a completeness marker.
export const STAKE_RANGE_SQL = `WITH authoritative AS (
  SELECT e.epoch_no, e.captured_at
  FROM governance_stake_epochs e
  JOIN drep_stake_epoch_provenance p ON p.epoch_no=e.epoch_no
  JOIN governance_stake_epoch_members m ON m.body=e.body AND m.epoch_no=e.epoch_no
  WHERE e.body='drep' AND e.complete AND p.network=$4 AND e.epoch_no <= $3
    AND p.expected_total_lovelace BETWEEN 0 AND 45000000000000000
  GROUP BY e.epoch_no,e.captured_at,e.expected_members,p.expected_total_lovelace
  HAVING COUNT(*)=e.expected_members AND SUM(m.amount_lovelace)=p.expected_total_lovelace
    AND COUNT(*) FILTER (WHERE m.voter IN ('drep_always_abstain','drep_always_no_confidence') AND m.active)=2
), coverage AS (
  SELECT a.epoch_no,a.captured_at AS observed_at,true AS authoritative,
    true AS split_recorded,true AS concentration_recorded FROM authoritative a
  UNION ALL
  SELECT s.epoch_no,MIN(s.snapshotted_at),false,
    BOOL_OR(s.drep_id='drep_always_abstain') AND BOOL_OR(s.drep_id='drep_always_no_confidence'),
    BOOL_OR(s.active AND s.drep_id NOT IN ('drep_always_abstain','drep_always_no_confidence'))
  FROM drep_epoch_stake s
  WHERE s.epoch_no <= $3 AND NOT EXISTS (SELECT 1 FROM authoritative a WHERE a.epoch_no=s.epoch_no)
  GROUP BY s.epoch_no
), snapshots AS (
  SELECT m.epoch_no,m.voter AS drep_id,m.amount_lovelace::text,m.active,a.captured_at AS snapshotted_at
  FROM authoritative a JOIN governance_stake_epoch_members m ON m.body='drep' AND m.epoch_no=a.epoch_no
  WHERE a.epoch_no BETWEEN $1 AND $2
  UNION ALL
  SELECT s.epoch_no,s.drep_id,s.amount_lovelace::text,s.active,s.snapshotted_at
  FROM drep_epoch_stake s JOIN coverage c ON c.epoch_no=s.epoch_no AND NOT c.authoritative
  WHERE s.epoch_no BETWEEN $1 AND $2
)
SELECT c.epoch_no AS snapshot_epoch_no,c.authoritative,c.observed_at,c.split_recorded,c.concentration_recorded,
  s.drep_id,d.hex,s.amount_lovelace,s.active,s.snapshotted_at
FROM coverage c LEFT JOIN snapshots s ON s.epoch_no=c.epoch_no
LEFT JOIN dreps d ON d.drep_id=s.drep_id
ORDER BY c.epoch_no`;

export const COUNTS_SQL = `SELECT epoch_no,registered_dreps,active_dreps,counts_observed_at,
  delegating_addresses,delegators_observed_at FROM drep_analytics_epoch
  WHERE epoch_no <= $1 ORDER BY epoch_no`;

export const TURNOUT_COVERAGE_SQL = `SELECT first_epoch,last_action_epoch,
  completion.epoch,completion.finished_at AS updated_at
FROM (
  SELECT MIN(${CLOSED_EPOCH_SQL}) AS first_epoch,MAX(${CLOSED_EPOCH_SQL}) AS last_action_epoch
  FROM proposals WHERE ${CLOSED_EPOCH_SQL} <= $1
) closures LEFT JOIN LATERAL (
  SELECT epoch,finished_at FROM cardano_sync_completion
  WHERE scope = 'proposals-sync:all' AND epoch <= $1
  ORDER BY finished_at DESC LIMIT 1
) completion ON true`;
