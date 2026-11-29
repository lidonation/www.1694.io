\set ON_ERROR_STOP on
-- These are observed INDEXER identities, not verified canonical certificate IDs.
COPY (
  SELECT event_type,tx_hash,tx_index AS indexer_event_index,slot,block_hash
    FROM drep_timeline_event
   WHERE drep_id IN (SELECT jsonb_array_elements_text(:'aliases'::jsonb))
     AND event_type IN ('registration','retirement','delegation','undelegation','metadata_update')
     AND tx_hash NOT LIKE 'synthetic-undelegation-%'
   ORDER BY event_type,tx_hash,tx_index,slot
) TO STDOUT WITH (FORMAT csv, HEADER true);
