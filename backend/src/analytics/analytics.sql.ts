import { donorSourcesSql } from '../donor-names/donor-names.sql';

/**
 * One statement keeps the checkpoint, range and movement evidence in one snapshot.
 * $2 is the requested first epoch; when absent the default 73-epoch window is
 * derived here from the horizon (chain epoch $4, else the held checkpoint), so an
 * open-ended request never reads the whole history.
 */
export const TREASURY_HISTORY_SQL = `${donorSourcesSql}, h AS (
  SELECT latest_epoch, read_at FROM treasury_history_sync WHERE network=$1
), w AS (
  SELECT COALESCE($2::int, GREATEST(0, LEAST($3::int, COALESCE($4::int, h.latest_epoch)) - 72)) AS lo,
    LEAST($3::int, h.latest_epoch) AS hi
  FROM h
)
SELECT
  (SELECT min(epoch) FROM treasury_epochs WHERE network=$1) AS first_epoch,
  (SELECT latest_epoch FROM h) AS latest_epoch,
  (SELECT read_at::text FROM h) AS read_at,
  COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY epoch) FROM (
    SELECT epoch, treasury::text, reserves::text, fees::text, deposits_stake::text,
      deposits_drep::text, deposits_proposal::text, income_fees::text, income_reserves::text,
      withdrawals_paid::text, withdrawals_unpaid::text, legacy_treasury_rewards::text,
      complete, income_derived, incomplete_reason
    FROM treasury_epochs, w WHERE network=$1 AND epoch BETWEEN w.lo AND w.hi
  ) e),'[]'::jsonb) AS epochs,
  COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY epoch,kind,reference) FROM (
    SELECT m.epoch, m.kind, m.reference, m.amount::text, m.tx_hash, m.occurred_at::text, m.paying_addresses,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'stakeAddress',n.stake_address,'text',s.name,
        'kind',CASE WHEN s.drep_profile_id IS NOT NULL THEN 'drep' ELSE 'entity' END,
        'target',COALESCE(e.slug,s.id),'method',n.method,'provedAt',n.proved_at
      ) ORDER BY n.stake_address)
      FROM donation_donor_names n
      JOIN sources s ON s.drep_profile_id=n.drep_profile_id OR s.entity_id=n.entity_id
      LEFT JOIN entities e ON e.id=s.entity_id
      WHERE m.kind='donation' AND n.network=m.network AND n.epoch=m.epoch
        AND n.reference=m.reference AND n.removed_at IS NULL),'[]'::jsonb) AS donor_names
    FROM treasury_movements m, w WHERE m.network=$1 AND m.epoch BETWEEN w.lo AND w.hi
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
