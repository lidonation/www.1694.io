-- Run with psql's normal autocommit, never inside a transaction or with --single-transaction.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_activity_drep_votes_time
  ON proposal_votes (block_time DESC, id DESC)
  WHERE voter_role = 'drep' AND block_time IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_activity_public_notes_time
  ON note ("createdAt" DESC, id DESC)
  WHERE visibility = 'everyone' AND "deletedAt" IS NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_activity_delegations_time
  ON drep_timeline_event (timestamp DESC, id DESC)
  WHERE event_type = 'delegation' AND drep_id IS NOT NULL;

-- Per-view probes and bounded epoch counts, including historical backfill.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_activity_votes_drep_time
  ON proposal_votes (voter, block_time DESC, id DESC)
  WHERE voter_role = 'drep' AND block_time IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_activity_votes_action_time
  ON proposal_votes (proposal_id, block_time DESC, id DESC)
  WHERE voter_role = 'drep' AND block_time IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_activity_delegations_drep_time
  ON drep_timeline_event (drep_id, timestamp DESC, id DESC)
  WHERE event_type = 'delegation' AND drep_id IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_activity_delegations_epoch_time
  ON drep_timeline_event (epoch, timestamp DESC, id DESC)
  WHERE event_type = 'delegation' AND drep_id IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_activity_public_notes_drep_time
  ON note ("drepId", "createdAt" DESC, id DESC)
  WHERE visibility = 'everyone' AND "deletedAt" IS NULL;
