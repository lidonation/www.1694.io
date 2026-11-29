\set ON_ERROR_STOP on
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
-- Observation time is not source freshness. No note/claim data is read here.
WITH events AS (
  SELECT e.* FROM drep_timeline_event e
  WHERE e.drep_id IN (SELECT jsonb_array_elements_text(:'aliases'::jsonb))
    AND e.event_type IN ('registration','retirement','delegation','undelegation','metadata_update')
), counts AS (
  SELECT event_type,COUNT(*) AS stored,
    COUNT(*) FILTER(WHERE tx_hash LIKE 'synthetic-undelegation-%') AS snapshot_observations,
    COUNT(*) FILTER(WHERE block_hash IS NULL OR slot IS NULL OR timestamp IS NULL) AS missing_provenance,
    MIN(slot) FILTER(WHERE tx_hash NOT LIKE 'synthetic-undelegation-%') AS first_observed_slot,
    MAX(slot) FILTER(WHERE tx_hash NOT LIKE 'synthetic-undelegation-%') AS last_observed_slot
  FROM events GROUP BY event_type
), votes AS (
  SELECT COUNT(*) AS stored,
    COUNT(*) FILTER(WHERE block_time IS NULL OR vote_epoch IS NULL OR block_slot IS NULL) AS unplaced
  FROM proposal_votes WHERE voter IN (SELECT jsonb_array_elements_text(:'aliases'::jsonb)) AND LOWER(voter_role)='drep'
)
SELECT jsonb_build_object(
  'network',:'network','sourceRevision',:'source_revision','aliases',:'aliases'::jsonb,
  'observedAt',clock_timestamp(),'coverage','unverified',
  'reason','authoritative_boundary_identity_and_rollback_reconciliation_required',
  'identityScheme','indexer_event_index_is_not_ledger_certificate_index',
  'eventCounts',COALESCE((SELECT jsonb_agg(to_jsonb(counts) ORDER BY event_type) FROM counts),'[]'::jsonb),
  'votes',(SELECT to_jsonb(votes) FROM votes),
  'processingGaps',(SELECT COUNT(*) FROM timeline_event_gap g JOIN events e ON e.id=g.event_id),
  'consumerCheckpoint',(SELECT to_jsonb(s) FROM sync_state s WHERE key='timeline_watcher_last_id')
);
COMMIT;
