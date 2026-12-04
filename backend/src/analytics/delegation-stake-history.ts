import type { DataSource } from 'typeorm';
import { VOTING_OPTION_IDS } from '../governance/drep-stake.util';
import { CONFIRMATIONS } from '../treasury/treasury-history.store';
import type { ChainHistorySource } from '../voter/chain-history-source';

export const DELEGATION_STAKE_HISTORY_QUEUE = 'delegation-stake-history';
export const DELEGATION_STAKE_HISTORY_JOB = 'delegation-stake-history-job';
export type DelegationStakeNetwork = 'mainnet' | 'preview';

/** Epochs stored per job run; the job runs every 15 minutes. */
export const DELEGATION_STAKE_BATCH_SIZE = 8;
/** One epoch read scans that epoch's whole stake distribution once. */
export const DELEGATION_STAKE_EPOCH_BUDGET_MS = 30_000;

const AUTOMATIC_OPTIONS = [...VOTING_OPTION_IDS]
  .map((id) => `'${id}'`)
  .join(',');

/** The first epoch whose opening boundary follows a valid vote delegation. */
export const FIRST_GOVERNANCE_EPOCH_SQL = `SELECT MIN(b.epoch_no) + 1 AS epoch
  FROM delegation_vote v JOIN tx t ON t.id = v.tx_id JOIN block b ON b.id = t.block_id
  WHERE t.valid_contract IS DISTINCT FROM false`;

/** The epoch of the block k blocks below the snapshot tip: its opening boundary is settled. */
export const SETTLED_EPOCH_SQL = `SELECT epoch_no AS epoch FROM block
  WHERE epoch_no IS NOT NULL
    AND block_no <= (SELECT block_no FROM block WHERE hash = decode($1, 'hex')) - $2::int
  ORDER BY block_no DESC LIMIT 1`;

/**
 * Classify actual stake, never total voting power, at one epoch's opening
 * boundary: each address takes its last valid vote delegation or stake
 * deregistration in an earlier epoch. One hash join over the epoch's stake
 * distribution; deregistrations matter only for addresses that ever
 * vote-delegated.
 */
export const STAKE_EPOCH_SQL = `WITH stake AS (
  SELECT addr_id, SUM(amount) AS amount FROM epoch_stake WHERE epoch_no = $1 GROUP BY addr_id
), certificates AS (
  SELECT v.addr_id, b.slot_no, t.block_index, v.cert_index, h.view
  FROM delegation_vote v JOIN drep_hash h ON h.id = v.drep_hash_id
  JOIN tx t ON t.id = v.tx_id JOIN block b ON b.id = t.block_id
  WHERE b.epoch_no < $1 AND t.valid_contract IS DISTINCT FROM false
  UNION ALL
  SELECT d.addr_id, b.slot_no, t.block_index, d.cert_index, NULL
  FROM stake_deregistration d JOIN tx t ON t.id = d.tx_id JOIN block b ON b.id = t.block_id
  WHERE b.epoch_no < $1 AND t.valid_contract IS DISTINCT FROM false
    AND d.addr_id IN (SELECT addr_id FROM delegation_vote)
), latest AS (
  SELECT DISTINCT ON (addr_id) addr_id, view FROM certificates
  ORDER BY addr_id, slot_no DESC, block_index DESC, cert_index DESC
)
SELECT COUNT(*)::integer AS addresses,
  COALESCE(SUM(s.amount) FILTER (WHERE l.view IS NOT NULL AND l.view NOT IN (${AUTOMATIC_OPTIONS})),0)::text AS delegated_to_dreps,
  COALESCE(SUM(s.amount) FILTER (WHERE l.view IN (${AUTOMATIC_OPTIONS})),0)::text AS automatic_options,
  COALESCE(SUM(s.amount) FILTER (WHERE l.view IS NULL),0)::text AS no_governance_delegation,
  COALESCE(SUM(s.amount),0)::text AS total
FROM stake s LEFT JOIN latest l ON l.addr_id = s.addr_id`;

export interface StakeEpochRow {
  addresses: number;
  delegated_to_dreps: string;
  automatic_options: string;
  no_governance_delegation: string;
  total: string;
}

const lovelace = /^\d{1,19}$/;
function validRow(row: StakeEpochRow | undefined): row is StakeEpochRow {
  if (!row || !Number.isSafeInteger(row.addresses) || row.addresses <= 0)
    return false;
  const parts = [
    row.delegated_to_dreps,
    row.automatic_options,
    row.no_governance_delegation,
    row.total,
  ];
  return (
    parts.every((value) => lovelace.test(value)) &&
    BigInt(row.delegated_to_dreps) +
      BigInt(row.automatic_options) +
      BigInt(row.no_governance_delegation) ===
      BigInt(row.total)
  );
}

type Stop =
  'synced' | 'busy' | 'no_governance_epoch' | 'source_behind' | 'source_gap';
type Read =
  | { status: 'read'; epoch: number; row: StakeEpochRow; blockHash: string }
  | { status: Exclude<Stop, 'busy'> };

/**
 * Stores the next settled epochs in order, oldest first, at most one batch per
 * run. A stored epoch is never rewritten, and a missing stake distribution
 * stops the run instead of skipping that epoch.
 */
export async function syncDelegationStakeHistory(
  db: DataSource,
  source: ChainHistorySource,
  network: DelegationStakeNetwork,
): Promise<{ status: Stop; stored: number }> {
  for (let stored = 0; stored < DELEGATION_STAKE_BATCH_SIZE; stored++) {
    const step = await db.transaction<Read | { status: 'busy' }>(async (tx) => {
      const [lock] = await tx.query<{ acquired: boolean }[]>(
        `SELECT pg_try_advisory_xact_lock(hashtext('delegation-stake-history'), hashtext($1)) AS acquired`,
        [network],
      );
      if (!lock.acquired) return { status: 'busy' };
      const [held] = await tx.query<{ latest: number | null }[]>(
        'SELECT MAX(epoch_no) AS latest FROM delegation_stake_epochs WHERE network = $1',
        [network],
      );
      const latest = held?.latest ?? null;
      const read = await source.readSnapshot<Read>(async (query, tip) => {
        const [settled] = await query<{ epoch: number }>(SETTLED_EPOCH_SQL, [
          tip.block_hash,
          CONFIRMATIONS[network],
        ]);
        let next = latest === null ? null : latest + 1;
        if (next === null) {
          const [first] = await query<{ epoch: number | null }>(
            FIRST_GOVERNANCE_EPOCH_SQL,
          );
          if (first?.epoch === null || first?.epoch === undefined)
            return { status: 'no_governance_epoch' };
          next = first.epoch;
        }
        if (!settled) return { status: 'synced' };
        if (latest !== null && settled.epoch < latest)
          return { status: 'source_behind' };
        if (next > settled.epoch) return { status: 'synced' };
        const [row] = await query<StakeEpochRow>(STAKE_EPOCH_SQL, [next]);
        if (!validRow(row)) return { status: 'source_gap' };
        return { status: 'read', epoch: next, row, blockHash: tip.block_hash };
      }, DELEGATION_STAKE_EPOCH_BUDGET_MS);
      if (read.status !== 'read') return read;
      await tx.query(
        `INSERT INTO delegation_stake_epochs (network, epoch_no, delegated_to_dreps,
          automatic_options, no_governance_delegation, total, source_block_hash, read_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, now())
        ON CONFLICT (network, epoch_no) DO NOTHING`,
        [
          network,
          read.epoch,
          read.row.delegated_to_dreps,
          read.row.automatic_options,
          read.row.no_governance_delegation,
          read.row.total,
          read.blockHash,
        ],
      );
      return read;
    });
    if (step.status !== 'read') return { status: step.status, stored };
  }
  return { status: 'synced', stored: DELEGATION_STAKE_BATCH_SIZE };
}
