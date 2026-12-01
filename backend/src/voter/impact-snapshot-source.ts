import type { QueryRunner } from 'typeorm';
import { z } from 'zod';
import {
  HISTORY_PAGE_SQL,
  HISTORY_TIP_SQL,
  parseCertificates,
} from './chain-history-source';
import { impactSnapshotSchema, type ImpactSnapshot } from './impact-aggregates';
export const IMPACT_ACTIONS_SQL = `SELECT encode(t.hash,'hex') AS tx_hash,g.index::integer,
  CASE g.type::text WHEN 'ParameterChange' THEN 'parameter_change' WHEN 'HardForkInitiation' THEN 'hard_fork_initiation'
    WHEN 'TreasuryWithdrawals' THEN 'treasury_withdrawals' WHEN 'NoConfidence' THEN 'no_confidence'
    WHEN 'NewCommittee' THEN 'new_committee' WHEN 'NewConstitution' THEN 'new_constitution' WHEN 'InfoAction' THEN 'info_action' END AS type,
  g.ratified_epoch AS ratified,g.enacted_epoch AS enacted,g.expired_epoch AS expired,g.dropped_epoch AS dropped,
  g.expiration, (SELECT sum(w.amount)::text FROM treasury_withdrawal w WHERE w.gov_action_proposal_id=g.id) AS lovelace
  FROM gov_action_proposal g JOIN tx t ON t.id=g.tx_id JOIN block b ON b.id=t.block_id
  WHERE t.valid_contract IS DISTINCT FROM false AND b.slot_no <= $1::bigint ORDER BY g.id LIMIT 10001`;
export const IMPACT_REVISIONS_SQL = `SELECT encode(p.hash,'hex')||'#'||g.index::text AS action,
  dh.view AS drep_id,encode(dh.raw,'hex') AS chain_id,encode(t.hash,'hex') AS tx_hash,
  vp.index::integer,t.block_index AS tx_index,b.slot_no::text AS slot,b.epoch_no AS epoch,
  b.time AT TIME ZONE 'UTC' AS timestamp,lower(vp.vote::text) AS vote
  FROM voting_procedure vp JOIN drep_hash dh ON dh.id=vp.drep_voter
  JOIN gov_action_proposal g ON g.id=vp.gov_action_proposal_id JOIN tx p ON p.id=g.tx_id
  JOIN tx t ON t.id=vp.tx_id JOIN block b ON b.id=t.block_id
  WHERE vp.voter_role='DRep' AND vp.invalid IS NULL AND t.valid_contract IS DISTINCT FROM false
    AND b.slot_no <= $1::bigint AND dh.view=ANY($2::text[])
  ORDER BY b.slot_no,t.block_index,vp.index LIMIT 100001`;

/** All certificates, lifecycles and revisions come from one repeatable-read snapshot. */
export async function readImpactSnapshot(
  runner: QueryRunner,
  address: string,
  network: 'preview' | 'mainnet',
): Promise<ImpactSnapshot> {
  await runner.connect();
  try {
    await runner.startTransaction('REPEATABLE READ');
    await runner.query('SET TRANSACTION READ ONLY');
    const deadline = Date.now() + 5000;
    const query = async (
      sql: string,
      params: unknown[] = [],
    ): Promise<unknown> => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error('Impact source timeout');
      await runner.query(
        `SET LOCAL statement_timeout = ${Math.min(remaining, 5000)}`,
      );
      return runner.query(sql, params) as Promise<unknown>;
    };
    const [tip] = z
      .array(
        z.object({
          block_hash: z.string().regex(/^[a-f0-9]{64}$/),
          slot: z.string().regex(/^\d+$/),
          time: z.coerce.date(),
          network: z.literal(network),
        }),
      )
      .length(1)
      .parse(await query(HISTORY_TIP_SQL));
    const age = Date.now() - tip.time.getTime();
    if (age < -60000 || age > 120000) throw new Error('Stale Impact source');
    const [block] = z
      .array(z.object({ epoch: z.number().int().nonnegative() }))
      .length(1)
      .parse(
        await query(
          "SELECT epoch_no AS epoch FROM block WHERE hash=decode($1,'hex')",
          [tip.block_hash],
        ),
      );
    const certificates = parseCertificates(
      await query(HISTORY_PAGE_SQL, [address, tip.slot, '-1', -1, -1, 10001]),
    );
    const dreps = [
      ...new Set(
        certificates.filter((c) => c.chain_id !== null).map((c) => c.drep_id),
      ),
    ];
    const actions = await query(IMPACT_ACTIONS_SQL, [tip.slot]);
    const votes = await query(IMPACT_REVISIONS_SQL, [tip.slot, dreps]);
    const result = impactSnapshotSchema.parse({
      network,
      block_hash: tip.block_hash,
      slot: tip.slot,
      epoch: block.epoch,
      certificates,
      actions,
      votes,
    });
    await runner.commitTransaction();
    return result;
  } catch (error) {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    throw error;
  } finally {
    await runner.release();
  }
}
