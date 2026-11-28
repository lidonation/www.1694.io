import type { DRepTurnout, VotingPowerConcentration } from 'src/common/types';
import { drepAliasKey, isVotingOption } from 'src/governance/drep-stake.util';
import {
  representedSnapshots,
  type StakeSnapshotRow,
} from './governance-outlook';

export type ClosedAction = { id: string; closed_epoch: number };
export type TurnoutVote = {
  proposal_id: string;
  voter: string;
  hex: string | null;
  voting_power_lovelace: string | null;
};
export type EpochStakeRow = StakeSnapshotRow & { active: boolean };

/** LEAST ignores nulls in PostgreSQL; ratification precedes later lifecycle events. */
export const CLOSED_ACTIONS_SQL = `
  SELECT id, LEAST(ratified_epoch, dropped_epoch, expired_epoch) AS closed_epoch
    FROM proposals
   WHERE LEAST(ratified_epoch, dropped_epoch, expired_epoch)
         BETWEEN $1::integer - 5 AND $1::integer`;

/**
 * One row per voter and action; changed votes update it. Aliased voter IDs can
 * still give two rows, so the latest on-chain vote (block_time, not the sync's
 * updated_at) comes first and is the one counted.
 */
export const TURNOUT_VOTES_SQL = `
  SELECT v.proposal_id, v.voter, d.hex, v.voting_power_lovelace::text
    FROM proposal_votes v
    JOIN (${CLOSED_ACTIONS_SQL}) p ON p.id = v.proposal_id
    LEFT JOIN dreps d ON d.drep_id = v.voter
   WHERE LOWER(v.voter_role) = 'drep' AND LOWER(v.vote) IN ('yes', 'no', 'abstain')
   ORDER BY v.block_time DESC NULLS LAST, v.updated_at DESC, v.id DESC`;

export const TURNOUT_STAKE_SQL = `
  SELECT s.drep_id, d.hex, s.amount_lovelace::text, s.active,
         s.epoch_no AS snapshot_epoch_no, s.snapshotted_at
    FROM drep_epoch_stake s
    LEFT JOIN dreps d ON d.drep_id = s.drep_id
   WHERE s.epoch_no IN (SELECT closed_epoch FROM (${CLOSED_ACTIONS_SQL}) p)`;

function power(value: string | null): bigint | null {
  return value !== null && /^\d+$/.test(value) ? BigInt(value) : null;
}

function individualSnapshots<T extends StakeSnapshotRow>(rows: T[]): T[] {
  return representedSnapshots(rows).filter(
    (row) => !isVotingOption(row.drep_id),
  );
}

function totalPower(rows: StakeSnapshotRow[]): bigint {
  return rows.reduce(
    (total, row) => total + (power(row.amount_lovelace) ?? 0n),
    0n,
  );
}

/** Six decimal percentage places, with integer arithmetic until final conversion. */
function percentage(numerator: bigint, denominator: bigint): number {
  return Number((numerator * 100_000_000n) / denominator) / 1_000_000;
}

/** Turnout when no figure can be computed (no chain epoch or a failed load). */
export function unavailableTurnout(actionCount = 0): DRepTurnout {
  return {
    percentage: null,
    actionCount,
    windowEpochs: 6,
    denominator: 'unavailable',
    voteCount: 0,
    storedPowerVoteCount: 0,
    missingPowerVoteCount: 0,
  };
}

export function getConcentration(
  rows: StakeSnapshotRow[],
): VotingPowerConcentration {
  const ranked = individualSnapshots(rows)
    .map((row) => power(row.amount_lovelace) ?? 0n)
    .sort((a, b) => {
      if (a > b) return -1;
      if (a < b) return 1;
      return 0;
    });
  const total = ranked.reduce((sum, amount) => sum + amount, 0n);
  const share = (n: number) =>
    total > 0n
      ? percentage(
          ranked.slice(0, n).reduce((sum, amount) => sum + amount, 0n),
          total,
        )
      : 0;
  return {
    top10: share(10),
    top25: share(25),
    top50: share(50),
    top100: share(100),
  };
}

export function getTurnout(
  actions: ClosedAction[],
  votes: TurnoutVote[],
  history: EpochStakeRow[],
  current: StakeSnapshotRow[],
  chainEpoch: number | null,
): DRepTurnout {
  const eligible =
    chainEpoch === null
      ? []
      : actions.filter(
          (action) =>
            action.closed_epoch >= chainEpoch - 5 &&
            action.closed_epoch <= chainEpoch,
        );
  const result = unavailableTurnout(eligible.length);
  if (!eligible.length) return result;
  const currentTotal = totalPower(individualSnapshots(current));
  const bases = new Set<'epoch_snapshot' | 'current'>();
  let sum = 0;
  let valid = true;
  const votesByAction = new Map<string, TurnoutVote[]>();
  for (const vote of votes) {
    const list = votesByAction.get(vote.proposal_id) ?? [];
    list.push(vote);
    votesByAction.set(vote.proposal_id, list);
  }
  const snapshotsByEpoch = new Map<number, EpochStakeRow[]>();
  for (const row of history) {
    const list = snapshotsByEpoch.get(row.snapshot_epoch_no) ?? [];
    list.push(row);
    snapshotsByEpoch.set(row.snapshot_epoch_no, list);
  }
  for (const action of eligible) {
    const epochRows = snapshotsByEpoch.get(action.closed_epoch) ?? [];
    const represented = individualSnapshots(epochRows);
    const denominator = epochRows.length
      ? totalPower(represented.filter((row) => row.active))
      : currentTotal;
    bases.add(epochRows.length ? 'epoch_snapshot' : 'current');
    const historicalPower = new Map(
      represented.map((row) => [
        drepAliasKey({ drepId: row.drep_id, hex: row.hex }),
        power(row.amount_lovelace),
      ]),
    );
    const seen = new Set<string>();
    let participating = 0n;
    for (const vote of votesByAction.get(action.id) ?? []) {
      if (isVotingOption(vote.voter)) continue;
      const key = drepAliasKey({ drepId: vote.voter, hex: vote.hex });
      if (seen.has(key)) continue;
      seen.add(key);
      result.voteCount++;
      const stored = power(vote.voting_power_lovelace);
      if (stored !== null) result.storedPowerVoteCount++;
      const weight = stored ?? historicalPower.get(key);
      if (weight === null || weight === undefined) {
        result.missingPowerVoteCount++;
        valid = false;
      } else participating += weight;
    }
    if (denominator <= 0n || participating > denominator) valid = false;
    else sum += percentage(participating, denominator);
  }
  if (bases.size > 1) result.denominator = 'mixed';
  else if (bases.has('epoch_snapshot')) result.denominator = 'epoch_snapshot';
  else result.denominator = 'current';
  // Same six decimal places as each per-action share, without float noise.
  if (valid)
    result.percentage = Math.round((sum / eligible.length) * 1e6) / 1e6;
  return result;
}
