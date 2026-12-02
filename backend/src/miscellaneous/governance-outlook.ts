import type { DRepVotingPowerLovelace } from 'src/analytics/drep-analytics.types';
import type { GovernanceVotingPower, StakeFreshness } from 'src/common/types';
import {
  drepAliasKey,
  isVotingOption,
  sumLovelaceAsAda,
} from 'src/governance/drep-stake.util';

export type StakeSnapshotRow = {
  drep_id: string;
  hex: string | null;
  amount_lovelace: string | null;
  snapshot_epoch_no: number | null;
  snapshotted_at: Date | string | null;
};

export const OUTLOOK_STAKE_SQL = `
  SELECT d.drep_id, d.hex,
         COALESCE(s.amount_lovelace,
                  (d.voting_power_ada * 1000000)::numeric(30,0))::text AS amount_lovelace,
         d.snapshot_epoch_no, s.snapshotted_at
    FROM dreps d
    LEFT JOIN drep_epoch_stake s
      ON s.drep_id = d.drep_id AND s.epoch_no = d.snapshot_epoch_no
   WHERE d.active = true OR d.drep_id = ANY($1::text[])
   ORDER BY d.snapshot_epoch_no DESC NULLS LAST,
            s.snapshotted_at DESC NULLS LAST, d.drep_id`;

/** Lifecycle epochs are authoritative; expiration is the final eligible epoch. */
export const LIVE_PROPOSALS_SQL = `
  SELECT COUNT(*) FILTER (
     WHERE ratified_epoch IS NULL AND enacted_epoch IS NULL
       AND dropped_epoch IS NULL AND expired_epoch IS NULL
       AND (expiration_epoch IS NULL OR expiration_epoch >= $1::integer)
  ) AS count, COUNT(*) AS total_count FROM proposals`;

export const ENACTED_WITHDRAWALS_SQL = `
  SELECT governance_description FROM proposals
   WHERE governance_type = 'treasury_withdrawals' AND enacted_epoch IS NOT NULL
     AND enacted_epoch <= $1::integer`;

export function representedSnapshots<T extends StakeSnapshotRow>(
  rows: T[],
): T[] {
  const representatives = new Map<string, T>();
  for (const row of rows) {
    const key = isVotingOption(row.drep_id)
      ? row.drep_id
      : drepAliasKey({ drepId: row.drep_id, hex: row.hex });
    const previous = representatives.get(key);
    const epoch = row.snapshot_epoch_no ?? -1;
    const priorEpoch = previous?.snapshot_epoch_no ?? -1;
    const timestamp = row.snapshotted_at
      ? new Date(row.snapshotted_at).getTime()
      : 0;
    const priorTimestamp = previous?.snapshotted_at
      ? new Date(previous.snapshotted_at).getTime()
      : 0;
    if (
      !previous ||
      epoch > priorEpoch ||
      (epoch === priorEpoch && timestamp > priorTimestamp) ||
      (epoch === priorEpoch &&
        timestamp === priorTimestamp &&
        row.drep_id < previous.drep_id)
    ) {
      representatives.set(key, row);
    }
  }
  return [...representatives.values()];
}

export function getVotingPower(
  rows: StakeSnapshotRow[],
): GovernanceVotingPower {
  const power = getVotingPowerLovelace(rows);
  return {
    delegatedToDReps: sumLovelaceAsAda([power.delegatedToDReps]),
    alwaysAbstain: sumLovelaceAsAda([power.alwaysAbstain]),
    alwaysNoConfidence: sumLovelaceAsAda([power.alwaysNoConfidence]),
    total: sumLovelaceAsAda([power.total]),
  };
}

export function getVotingPowerLovelace(
  rows: StakeSnapshotRow[],
): DRepVotingPowerLovelace {
  let delegatedToDReps = 0n;
  let alwaysAbstain = 0n;
  let alwaysNoConfidence = 0n;
  for (const row of representedSnapshots(rows)) {
    if (!row.amount_lovelace || !/^\d+$/.test(row.amount_lovelace)) continue;
    const amount = BigInt(row.amount_lovelace);
    if (!isVotingOption(row.drep_id)) delegatedToDReps += amount;
    else if (row.drep_id === 'drep_always_abstain') alwaysAbstain += amount;
    else alwaysNoConfidence += amount;
  }
  return {
    delegatedToDReps: delegatedToDReps.toString(),
    alwaysAbstain: alwaysAbstain.toString(),
    alwaysNoConfidence: alwaysNoConfidence.toString(),
    total: (delegatedToDReps + alwaysAbstain + alwaysNoConfidence).toString(),
  };
}

/** Reusable by #289. A metadata update must never refresh stake provenance. */
export function getStakeFreshness(rows: StakeSnapshotRow[]): StakeFreshness {
  const snapshots = representedSnapshots(rows);
  if (!snapshots.length) return { epoch: null, updatedAt: null };
  const epochs = snapshots.map((row) => row.snapshot_epoch_no);
  if (!epochs.every((epoch) => Number.isInteger(epoch) && epoch >= 0))
    return { epoch: null, updatedAt: null };
  const times = snapshots.map((row) =>
    row.snapshotted_at ? new Date(row.snapshotted_at).getTime() : NaN,
  );
  return {
    epoch: Math.min(...epochs),
    updatedAt: times.every(Number.isFinite)
      ? new Date(Math.min(...times)).toISOString()
      : null,
  };
}

/** Ledger TreasuryWithdrawals contents are [ [ [rewardAccount, lovelace], ... ], policy ]. */
export function sumEnactedWithdrawals(
  proposals: Array<{ governance_description: unknown }>,
): number | null {
  const amounts: string[] = [];
  for (const { governance_description: description } of proposals) {
    if (!description || typeof description !== 'object') return null;
    const action = description as { tag?: unknown; contents?: unknown };
    if (
      action.tag !== 'TreasuryWithdrawals' ||
      !Array.isArray(action.contents) ||
      !Array.isArray(action.contents[0]) ||
      !action.contents[0].length
    )
      return null;
    for (const withdrawal of action.contents[0]) {
      if (!Array.isArray(withdrawal) || withdrawal.length !== 2) return null;
      const amount: unknown = withdrawal[1];
      if (
        typeof amount === 'number' &&
        Number.isSafeInteger(amount) &&
        amount >= 0
      )
        amounts.push(String(amount));
      else if (typeof amount === 'string' && /^\d+$/.test(amount))
        amounts.push(amount);
      else return null;
    }
  }
  return sumLovelaceAsAda(amounts);
}
