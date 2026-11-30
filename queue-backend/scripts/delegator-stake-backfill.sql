-- Read-only inventory, NOT proof of authoritative registration or a source adapter.
-- Includes the boundary before the first one: page coverage needs both adjacent boundaries.
-- psql "$DATABASE_URL" -v network="$CARDANO_NETWORK" -v drep_id="$DREP_ID" \
--   -v aliases="$DREP_ALIASES" -v current_epoch="$CURRENT_EPOCH" -f scripts/delegator-stake-backfill.sql
\set ON_ERROR_STOP on
WITH aliases AS (SELECT jsonb_array_elements_text(:'aliases'::jsonb) AS id), first_boundary AS (
  SELECT MIN(epoch) AS epoch FROM drep_timeline_event
  WHERE drep_id IN (SELECT id FROM aliases) AND event_type=CASE
    WHEN :'drep_id' IN ('drep_always_abstain','drep_always_no_confidence') THEN 'delegation' ELSE 'registration' END
), missing AS (
  SELECT e.epoch_no FROM first_boundary f CROSS JOIN LATERAL generate_series(GREATEST(f.epoch-1,0),:'current_epoch'::integer) e(epoch_no)
  LEFT JOIN delegator_stake_epochs s ON s.network=:'network' AND s.drep_id=:'drep_id' AND s.epoch_no=e.epoch_no
  WHERE s.complete IS DISTINCT FROM true
  ORDER BY e.epoch_no DESC LIMIT 3
)
SELECT (SELECT epoch FROM first_boundary) AS first_boundary,
  COALESCE((SELECT jsonb_agg(epoch_no ORDER BY epoch_no DESC) FROM missing),'[]') AS next_epochs,
  'inventory_only_authoritative_source_required' AS status;
