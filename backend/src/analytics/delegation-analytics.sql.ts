/**
 * The staked-ada split stored once per epoch in `delegation_stake_epochs`. Its
 * writer was removed with chain sync, so the range ends at the last stored
 * epoch. Coverage is the network's whole stored range; points are the period's.
 */
export const STAKED_HISTORY_SQL = `WITH held AS (
  SELECT * FROM delegation_stake_epochs WHERE network = $1
)
SELECT MIN(epoch_no) AS first_epoch, MAX(epoch_no) AS latest_epoch, MAX(read_at) AS updated_at,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('epoch', epoch_no,
    'delegatedToDReps', delegated_to_dreps::text, 'automaticOptions', automatic_options::text,
    'noGovernanceDelegation', no_governance_delegation::text, 'total', total::text) ORDER BY epoch_no)
    FROM held WHERE epoch_no BETWEEN $2 AND $3), '[]'::jsonb) AS points
FROM held`;

function changeBucket(kind: string): string {
  const count = `(SELECT addresses FROM totals WHERE epoch=e.epoch AND kind='${kind}')`;
  const value = `(SELECT lovelace FROM totals WHERE epoch=e.epoch AND kind='${kind}')`;
  return `jsonb_build_object('addresses',CASE WHEN e.unknown THEN NULL ELSE COALESCE(${count},0) END,
    'lovelace',CASE WHEN e.unknown THEN NULL WHEN ${count} IS NULL THEN '0' ELSE ${value} END)`;
}

/**
 * Aggregate in PostgreSQL: response size is bounded by the epoch period, not event count.
 * Each address's prior target comes from one ordered window pass: candidates are
 * numbered per address, so every event finds the latest earlier candidate by an
 * equi-join instead of a per-event scan of the timeline.
 */
export const DELEGATION_EVENTS_SQL = `WITH timeline AS (
  SELECT e.id,e.epoch,e.event_type,e.drep_id,e.previous_drep,e.metadata,e.slot,e.tx_index,e.tx_hash,
    COALESCE(e.stake_address,e.metadata->>'stake_address') AS address,
    e.metadata->>'target_drep' IS NULL AS prior_candidate
  FROM drep_timeline_event e
  WHERE e.event_type IN ('delegation','undelegation') AND e.epoch <= $2
    AND COALESCE(e.tx_hash,'') NOT LIKE 'synthetic-undelegation-%'
), ordered AS (
  SELECT t.*,COUNT(*) FILTER (WHERE t.prior_candidate) OVER (PARTITION BY t.address
    ORDER BY t.slot,t.tx_index,t.id ROWS UNBOUNDED PRECEDING) AS seen
  FROM timeline t
), candidates AS (
  SELECT address,seen AS ordinal,drep_id,event_type FROM ordered WHERE prior_candidate AND address IS NOT NULL
), events AS (
  SELECT o.epoch,o.event_type,o.address,o.drep_id AS target,
    COALESCE(o.previous_drep,o.metadata->>'previous_drep',CASE WHEN p.event_type='delegation' THEN p.drep_id END) AS previous,
    (p.event_type IS NOT NULL OR o.previous_drep IS NOT NULL OR o.metadata ? 'previous_drep') AS previous_known,
    o.metadata->>'first_delegation'='true' AS first_known,
    CASE WHEN o.metadata->>'total_stake' ~ '^[0-9]{1,17}$' THEN o.metadata->>'total_stake' END AS amount,
    o.slot,o.tx_index,o.id,
    o.metadata->>'target_drep' AS transfer_target,
    o.event_type='undelegation' AND EXISTS (SELECT 1 FROM drep_timeline_event incoming
      WHERE incoming.event_type='delegation' AND incoming.tx_hash=o.tx_hash
        AND COALESCE(incoming.stake_address,incoming.metadata->>'stake_address')=o.address) AS has_incoming
  FROM ordered o LEFT JOIN candidates p
    ON o.previous_drep IS NULL AND o.metadata->>'previous_drep' IS NULL
      AND p.address=o.address AND p.ordinal=o.seen-CASE WHEN o.prior_candidate THEN 1 ELSE 0 END
  WHERE o.epoch BETWEEN $1 AND $2
), classified AS (
  SELECT *,CASE
    WHEN event_type='undelegation' AND NOT has_incoming AND transfer_target IS NULL THEN 'removed'
    WHEN event_type='delegation' AND target IS NOT NULL AND target IS DISTINCT FROM previous AND previous IS NOT NULL THEN 'changed'
    WHEN event_type='delegation' AND target IS NOT NULL AND previous IS NULL AND (first_known OR previous_known) THEN 'first'
  END AS kind,
  (address IS NULL OR (event_type='delegation' AND target IS NULL) OR (event_type='delegation' AND target IS NOT NULL AND previous IS NULL
    AND NOT COALESCE(first_known,false) AND NOT COALESCE(previous_known,false))) AS unknown
  FROM events
), epochs AS (
  SELECT epoch,BOOL_OR(unknown) AS unknown FROM classified GROUP BY epoch
), latest AS (
  SELECT DISTINCT ON (epoch,kind,address) epoch,kind,address,amount
  FROM classified WHERE kind IS NOT NULL AND address IS NOT NULL
  ORDER BY epoch,kind,address,slot DESC,tx_index DESC,id DESC
), totals AS (
  SELECT epoch,kind,COUNT(*)::integer AS addresses,
    CASE WHEN COUNT(*)=COUNT(amount) THEN SUM(amount::numeric)::text END AS lovelace
  FROM latest GROUP BY epoch,kind
), changed_addresses AS (
  SELECT DISTINCT ON (address) address,amount FROM classified WHERE kind='changed' AND address IS NOT NULL
  ORDER BY address,slot DESC,tx_index DESC,id DESC
), points AS (
  SELECT e.epoch,${changeBucket('first')} AS first,${changeBucket('changed')} AS changed,
    ${changeBucket('removed')} AS removed FROM epochs e
)
SELECT MIN(epoch) AS first_epoch,MAX(epoch) AS latest_epoch,MAX(created_at) AS updated_at,
  COALESCE((SELECT jsonb_agg(points ORDER BY epoch) FROM points),'[]'::jsonb) AS points,
  (SELECT jsonb_build_object('addresses',CASE WHEN EXISTS(SELECT 1 FROM epochs WHERE unknown) THEN NULL ELSE COUNT(*) END,
    'lovelace',CASE WHEN EXISTS(SELECT 1 FROM epochs WHERE unknown) OR COUNT(*)<>COUNT(amount) THEN NULL
      ELSE COALESCE(SUM(amount::numeric),0)::text END) FROM changed_addresses) AS changed
FROM drep_timeline_event WHERE event_type IN ('delegation','undelegation') AND epoch <= $3
  AND COALESCE(tx_hash,'') NOT LIKE 'synthetic-undelegation-%'`;

export const DELEGATION_SIZES_SQL = `SELECT epoch_no,observed_at,bands
  FROM delegation_size_epochs WHERE epoch_no <= $1 ORDER BY epoch_no`;
