import type { DataSource, EntityManager } from 'typeorm';
import type { ChainHistorySource } from '../voter/chain-history-source';
import type {
  TreasuryEpoch,
  TreasuryIssue,
  TreasuryNetwork,
} from './treasury-history.types';
import { readTreasuryEpoch } from './treasury-source';

const BATCH_SIZE = 8;
// Keep the opening block that closes an epoch at least k blocks deep.
export const CONFIRMATIONS = { mainnet: 2160, preview: 432 } as const;

const HORIZON_SQL = `SELECT max(p.epoch_no) - 1 AS source_epoch,
    min(p.epoch_no) FILTER (WHERE p.epoch_no > $1::int + 1) - 1 AS next_epoch
  FROM ada_pots p JOIN block b ON b.id = p.block_id
  WHERE p.epoch_no > (SELECT min(epoch_no) FROM ada_pots)
    AND b.block_no <= (SELECT block_no FROM block WHERE hash = decode($2, 'hex')) - $3::int`;

async function persistEpoch(
  tx: EntityManager,
  network: TreasuryNetwork,
  snapshot: TreasuryEpoch,
  readAt: Date,
) {
  const { movements, ...row } = snapshot;
  await tx.query(
    `INSERT INTO treasury_epochs (network, epoch, treasury, reserves, fees, deposits_stake,
    deposits_drep, deposits_proposal, treasury_delta, income_fees, income_reserves, withdrawals_paid,
    withdrawals_unpaid, legacy_treasury_rewards, incomplete_reason, read_at)
  SELECT $1, epoch, treasury, reserves, fees, deposits_stake, deposits_drep, deposits_proposal,
    treasury_delta, income_fees, income_reserves, withdrawals_paid, withdrawals_unpaid,
    legacy_treasury_rewards, incomplete_reason, $3
  FROM jsonb_to_record($2::jsonb) AS r(epoch int, treasury bigint, reserves bigint, fees bigint,
    deposits_stake bigint, deposits_drep bigint, deposits_proposal bigint, treasury_delta bigint,
    income_fees bigint, income_reserves bigint, withdrawals_paid bigint, withdrawals_unpaid bigint,
    legacy_treasury_rewards bigint, incomplete_reason text)`,
    [network, JSON.stringify(row), readAt],
  );
  if (movements.length) {
    await tx.query(
      `INSERT INTO treasury_movements (network, epoch, kind, reference, amount, tx_hash, occurred_at, paying_addresses)
      SELECT $1, $2, kind, reference, amount, tx_hash, occurred_at, paying_addresses
      FROM jsonb_to_recordset($3::jsonb) AS r(kind text, reference text, amount bigint,
        tx_hash text, occurred_at timestamptz, paying_addresses jsonb)`,
      [network, snapshot.epoch, JSON.stringify(movements)],
    );
  }
  await tx.query(
    `INSERT INTO treasury_history_sync (network, latest_epoch, read_at) VALUES ($1, $2, $3)
    ON CONFLICT (network) DO UPDATE SET latest_epoch = EXCLUDED.latest_epoch, read_at = EXCLUDED.read_at`,
    [network, snapshot.epoch, readAt],
  );
}

type Stop =
  'synced' | 'busy' | 'no_closed_epoch' | 'source_behind' | 'source_gap';
type Step =
  | { status: 'stored'; epoch: number; issue: TreasuryIssue | null }
  | { status: Stop };

export async function syncTreasuryHistory(
  db: DataSource,
  source: ChainHistorySource,
  network: TreasuryNetwork,
) {
  const incomplete: { epoch: number; reason: TreasuryIssue }[] = [];
  for (let stored = 0; stored < BATCH_SIZE; stored++) {
    const step = await db.transaction<Step>(async (tx) => {
      const [lock] = await tx.query<{ acquired: boolean }[]>(
        `SELECT pg_try_advisory_xact_lock(hashtext('treasury-history'), hashtext($1)) AS acquired`,
        [network],
      );
      if (!lock.acquired) return { status: 'busy' };
      const [checkpoint] = await tx.query<{ latest_epoch: number }[]>(
        `SELECT latest_epoch FROM treasury_history_sync WHERE network = $1`,
        [network],
      );
      const latest = checkpoint?.latest_epoch ?? -1;
      const { sourceEpoch, snapshot, gap } = await source.readSnapshot(
        async (query, tip) => {
          const [horizon] = await query<{
            source_epoch: number | null;
            next_epoch: number | null;
          }>(HORIZON_SQL, [latest, tip.block_hash, CONFIRMATIONS[network]]);
          // A missing ada_pots row must stop the sync, never skip an epoch.
          if (
            latest >= 0 &&
            horizon.next_epoch !== null &&
            horizon.next_epoch !== latest + 1
          )
            return {
              sourceEpoch: horizon.source_epoch,
              snapshot: null,
              gap: true,
            };
          const snapshot =
            horizon.next_epoch === null
              ? null
              : await readTreasuryEpoch(query, network, horizon.next_epoch);
          if (horizon.next_epoch !== null && !snapshot)
            throw new Error('Treasury boundary disappeared');
          return { sourceEpoch: horizon.source_epoch, snapshot, gap: false };
        },
      );
      if (gap) return { status: 'source_gap' };
      if (sourceEpoch === null || sourceEpoch < latest)
        return { status: latest < 0 ? 'no_closed_epoch' : 'source_behind' };
      const readAt = new Date();
      if (!snapshot) {
        await tx.query(
          'UPDATE treasury_history_sync SET read_at = $2 WHERE network = $1',
          [network, readAt],
        );
        return { status: 'synced' };
      }
      await persistEpoch(tx, network, snapshot, readAt);
      return {
        status: 'stored',
        epoch: snapshot.epoch,
        issue: snapshot.incomplete_reason,
      };
    });
    if (step.status !== 'stored')
      return { status: step.status, stored, incomplete };
    if (step.issue) incomplete.push({ epoch: step.epoch, reason: step.issue });
  }
  return { status: 'synced' as const, stored: BATCH_SIZE, incomplete };
}
