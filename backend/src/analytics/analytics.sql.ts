/** One statement keeps the checkpoint, range and movement evidence in one snapshot. */
export const TREASURY_HISTORY_SQL = `SELECT
  (SELECT min(epoch) FROM treasury_epochs WHERE network=$1) AS first_epoch,
  (SELECT latest_epoch FROM treasury_history_sync WHERE network=$1) AS latest_epoch,
  (SELECT read_at::text FROM treasury_history_sync WHERE network=$1) AS read_at,
  COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY epoch) FROM (
    SELECT epoch, treasury::text, reserves::text, fees::text, deposits_stake::text,
      deposits_drep::text, deposits_proposal::text, income_fees::text, income_reserves::text,
      withdrawals_paid::text, withdrawals_unpaid::text, legacy_treasury_rewards::text,
      complete, income_derived, incomplete_reason
    FROM treasury_epochs WHERE network=$1 AND epoch BETWEEN $2 AND $3
      AND epoch <= (SELECT latest_epoch FROM treasury_history_sync WHERE network=$1)
  ) e),'[]'::jsonb) AS epochs,
  COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY epoch,kind,reference) FROM (
    SELECT epoch, kind, reference, amount::text, tx_hash, occurred_at::text, paying_addresses
    FROM treasury_movements WHERE network=$1 AND epoch BETWEEN $2 AND $3
      AND epoch <= (SELECT latest_epoch FROM treasury_history_sync WHERE network=$1)
  ) m),'[]'::jsonb) AS movements`;

/** Never fall back to zero for a missing recipient row or unnormalised action. */
export const TREASURY_WITHDRAWALS_SQL = `SELECT
  (SELECT epoch FROM cardano_sync_completion WHERE scope='proposals-sync:all') AS latest_epoch,
  (SELECT finished_at::text FROM cardano_sync_completion WHERE scope='proposals-sync:all') AS read_at,
  COALESCE((SELECT jsonb_agg(to_jsonb(w) ORDER BY submission_epoch,id) FROM (
    SELECT p.id,p.tx_hash,p.cert_index,p.submission_epoch,p.enacted_epoch,p.ratified_epoch,
      p.dropped_epoch,p.expired_epoch,p.expiration_epoch,p.facts_version,p.withdrawal_total_lovelace::text,
      (SELECT sum(w.amount_lovelace)::text FROM proposal_withdrawals w WHERE w.proposal_id=p.id) AS amount
    FROM proposals p WHERE p.governance_type='treasury_withdrawals'
      AND (p.submission_epoch <= LEAST($1,(SELECT epoch FROM cardano_sync_completion WHERE scope='proposals-sync:all'))
        OR p.submission_epoch IS NULL)
  ) w),'[]'::jsonb) AS rows`;

export const TREASURY_GROUPS_SQL = `SELECT g.slug,g.record->>'name' AS name,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('action',a.action_id,'url',a.source,'readAt',a.read_at::text)
    ORDER BY a.action_id,a.cycle_slug) FROM funding_cycle_actions a WHERE a.group_slug=g.slug),'[]'::jsonb) AS links
  FROM funding_groups g ORDER BY g.slug`;
