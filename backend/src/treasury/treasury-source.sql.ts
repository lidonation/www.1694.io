// ada_pots is sampled on the opening block; the next snapshot closes the requested epoch.
export const TREASURY_BOUNDARY_SQL = `
  SELECT closing.epoch_no - 1 AS epoch, closing.slot_no::text AS boundary_slot,
    b.time AT TIME ZONE 'UTC' AS boundary_time, closing.treasury::text, closing.reserves::text,
    closing.fees::text, closing.deposits_stake::text, closing.deposits_drep::text,
    closing.deposits_proposal::text, (closing.treasury - opening.treasury)::text AS treasury_delta,
    (closing.reserves - opening.reserves)::text AS reserves_delta,
    (closing.rewards - opening.rewards)::text AS rewards_delta,
    opening.fees::text AS reward_fees, phase.protocol_major >= 9 AS conway,
    trunc((opening.fees + expansion.amount) * params.treasury_growth_rate::numeric)::text AS minimum_income,
    expansion.amount::text AS expansion
  FROM ada_pots closing JOIN block b ON b.id = closing.block_id
  LEFT JOIN ada_pots opening ON opening.epoch_no = $1
  LEFT JOIN epoch_param phase ON phase.epoch_no = $1
  LEFT JOIN epoch_param params ON params.epoch_no = $1 - 1
  LEFT JOIN LATERAL (
    SELECT floor(opening.reserves * params.monetary_expand_rate::numeric * CASE
      WHEN params.decentralisation >= 0.8 THEN 1
      WHEN params.decentralisation BETWEEN 0 AND 1 THEN least(1,
        (SELECT count(*) FROM block WHERE epoch_no = $1 - 1 AND slot_no IS NOT NULL)::numeric /
        NULLIF(floor((1 - params.decentralisation::numeric) * $2::integer), 0))
      ELSE NULL END) AS amount
    WHERE params.monetary_expand_rate BETWEEN 0 AND 1 AND params.treasury_growth_rate BETWEEN 0 AND 1
  ) expansion ON true
  WHERE closing.epoch_no = $1 + 1`;

export const DONATION_ADDRESS_MODE_SQL = `SELECT EXISTS (
  SELECT FROM pg_attribute WHERE attrelid = to_regclass('tx_out') AND attname = 'address_id' AND NOT attisdropped
) AS normalized`;

export function donationSql(normalized: boolean) {
  const address = normalized ? 'a.address' : 'o.address';
  const addressJoin = normalized
    ? 'LEFT JOIN address a ON a.id = o.address_id'
    : '';
  return `SELECT 'donation' AS kind, encode(t.hash, 'hex') AS reference, encode(t.hash, 'hex') AS tx_hash,
    b.time AT TIME ZONE 'UTC' AS occurred_at, t.treasury_donation::text AS amount,
    COALESCE(inputs.addresses, '[]'::jsonb) AS paying_addresses, COALESCE(inputs.complete, false) AS verified
  FROM block b JOIN tx t ON t.block_id = b.id
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(DISTINCT jsonb_build_object('address', ${address}, 'stake_address', sa.view))
        FILTER (WHERE ${address} IS NOT NULL) AS addresses,
      count(*) > 0 AND bool_and(${address} IS NOT NULL AND (o.stake_address_id IS NULL OR sa.view IS NOT NULL)) AS complete
    FROM tx_in i
    LEFT JOIN tx_out o ON o.tx_id = i.tx_out_id AND o."index" = i.tx_out_index
    ${addressJoin}
    LEFT JOIN stake_address sa ON sa.id = o.stake_address_id
    WHERE i.tx_in_id = t.id
  ) inputs ON true
  WHERE b.epoch_no = $1 AND t.valid_contract IS TRUE AND t.treasury_donation > 0
  ORDER BY t.hash`;
}

export const LEGACY_TRANSFERS_SQL = `SELECT 'pot_transfer' AS kind,
    encode(t.hash, 'hex') || '#' || p.cert_index AS reference, encode(t.hash, 'hex') AS tx_hash,
    b.time AT TIME ZONE 'UTC' AS occurred_at, p.treasury::text AS amount, NULL AS paying_addresses,
    true AS verified
  FROM pot_transfer p JOIN tx t ON t.id = p.tx_id JOIN block b ON b.id = t.block_id
  WHERE b.epoch_no = $1 AND t.valid_contract IS TRUE AND p.treasury <> 0
  ORDER BY b.slot_no, t.block_index, p.cert_index`;

// The latest retirement certificate must still be in force at the boundary. A later
// registration (even a deposit-free update) cancels it; a later retirement supersedes it.
export const TREASURY_EFFECTS_SQL = `WITH
  retirements AS (
    SELECT DISTINCT ON (r.hash_id) r.hash_id, r.retiring_epoch, r.cert_index,
      b.slot_no, t.block_index, t.hash
    FROM pool_retire r JOIN tx t ON t.id = r.announced_tx_id JOIN block b ON b.id = t.block_id
    WHERE r.hash_id IN (SELECT hash_id FROM pool_retire WHERE retiring_epoch = $1)
      AND b.slot_no < $2 AND t.valid_contract IS TRUE
    ORDER BY r.hash_id, b.slot_no DESC, t.block_index DESC, r.cert_index DESC
  ), retiring AS (
    SELECT r.hash_id, ph.view AS reference, r.hash, latest.reward_addr_id AS addr_id, paid.deposit
    FROM retirements r JOIN pool_hash ph ON ph.id = r.hash_id
    LEFT JOIN LATERAL (
      SELECT u.reward_addr_id, b.slot_no, t.block_index, u.cert_index
      FROM pool_update u JOIN tx t ON t.id = u.registered_tx_id JOIN block b ON b.id = t.block_id
      WHERE u.hash_id = r.hash_id AND b.slot_no < $2 AND t.valid_contract IS TRUE
      ORDER BY b.slot_no DESC, t.block_index DESC, u.cert_index DESC LIMIT 1
    ) latest ON true
    LEFT JOIN LATERAL (
      SELECT u.deposit
      FROM pool_update u JOIN tx t ON t.id = u.registered_tx_id JOIN block b ON b.id = t.block_id
      WHERE u.hash_id = r.hash_id AND b.slot_no < $2 AND t.valid_contract IS TRUE AND u.deposit IS NOT NULL
      ORDER BY b.slot_no DESC, t.block_index DESC, u.cert_index DESC LIMIT 1
    ) paid ON true
    WHERE r.retiring_epoch = $1 AND (latest.slot_no IS NULL OR
      (latest.slot_no, latest.block_index, latest.cert_index) < (r.slot_no, r.block_index, r.cert_index))
  ), proposals AS (
    SELECT g.deposit, g.return_address AS addr_id, t.hash,
      encode(t.hash, 'hex') || '#' || g."index" AS reference
    FROM gov_action_proposal g JOIN tx t ON t.id = g.tx_id
    WHERE COALESCE(g.enacted_epoch, g.dropped_epoch) = $1 AND t.valid_contract IS TRUE
  ), withdrawals AS (
    SELECT w.stake_address_id AS addr_id, w.amount
    FROM treasury_withdrawal w JOIN gov_action_proposal g ON g.id = w.gov_action_proposal_id
    JOIN tx t ON t.id = g.tx_id WHERE g.enacted_epoch = $1 AND t.valid_contract IS TRUE
  ), accounts AS (
    SELECT addr_id FROM retiring UNION SELECT addr_id FROM proposals UNION SELECT addr_id FROM withdrawals
  ), stake_state AS (
    SELECT a.addr_id, COALESCE(last_cert.registered, false) AS registered
    FROM accounts a LEFT JOIN LATERAL (
      SELECT c.registered FROM (
        SELECT true AS registered, tx_id, cert_index FROM stake_registration WHERE addr_id = a.addr_id
        UNION ALL
        SELECT false, tx_id, cert_index FROM stake_deregistration WHERE addr_id = a.addr_id
      ) c JOIN tx t ON t.id = c.tx_id JOIN block b ON b.id = t.block_id
      WHERE b.slot_no < $2 AND t.valid_contract IS TRUE
      ORDER BY b.slot_no DESC, t.block_index DESC, c.cert_index DESC LIMIT 1
    ) last_cert ON true
  ), proposal_state AS (
    SELECT p.*, s.registered FROM proposals p JOIN stake_state s USING (addr_id)
  ), pool_state AS (
    SELECT p.*, s.registered, (
      SELECT COALESCE(sum(r.amount), 0) FROM reward r
      WHERE r.addr_id = p.addr_id AND r.pool_id = p.hash_id AND r.type = 'refund' AND r.spendable_epoch = $1
    ) AS refunded FROM retiring p LEFT JOIN stake_state s USING (addr_id)
  ), expected_refunds AS (
    SELECT addr_id, sum(deposit) FILTER (WHERE registered) AS amount FROM proposal_state GROUP BY addr_id
  ), recorded_refunds AS (
    SELECT addr_id, sum(amount) AS amount FROM reward_rest WHERE spendable_epoch = $1 AND type = 'proposal_refund'
    GROUP BY addr_id
  )
  SELECT (COALESCE((SELECT sum(amount) FROM recorded_refunds), 0) +
      COALESCE((SELECT sum(refunded) FROM pool_state), 0))::text AS credited_refunds,
    COALESCE((SELECT sum(w.amount) FROM block b JOIN tx t ON t.block_id = b.id
      JOIN withdrawal w ON w.tx_id = t.id WHERE b.epoch_no = $1 - 1 AND t.valid_contract IS TRUE), 0)::text AS staking_withdrawals,
    COALESCE((SELECT sum(w.amount) FROM withdrawals w JOIN stake_state s USING (addr_id) WHERE s.registered), 0)::text AS withdrawals_paid,
    COALESCE((SELECT sum(w.amount) FROM withdrawals w JOIN stake_state s USING (addr_id) WHERE NOT s.registered), 0)::text AS withdrawals_unpaid,
    COALESCE((SELECT sum(amount) FROM reward_rest WHERE $3 AND spendable_epoch = $1 AND type = 'treasury'), 0)::text AS legacy_treasury_rewards,
    NOT EXISTS (SELECT FROM expected_refunds e FULL JOIN recorded_refunds r USING (addr_id)
      WHERE COALESCE(e.amount, 0) <> COALESCE(r.amount, 0))
      AND NOT EXISTS (SELECT FROM pool_state WHERE deposit IS NULL OR registered IS NULL
        OR refunded <> CASE WHEN registered THEN deposit ELSE 0 END) AS verified,
    COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.kind, m.reference) FROM (
      SELECT 'proposal_deposit' AS kind, p.reference, encode(p.hash, 'hex') AS tx_hash,
        p.deposit::text AS amount, NULL AS paying_addresses
      FROM proposal_state p JOIN expected_refunds e USING (addr_id) LEFT JOIN recorded_refunds r USING (addr_id)
      WHERE NOT p.registered AND p.deposit > 0 AND COALESCE(e.amount, 0) = COALESCE(r.amount, 0)
      UNION ALL
      SELECT 'pool_deposit', p.reference, encode(p.hash, 'hex'), p.deposit::text, NULL
      FROM pool_state p WHERE NOT p.registered AND p.deposit > 0 AND p.refunded = 0
    ) m), '[]'::jsonb) AS deposits`;
