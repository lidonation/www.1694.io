import { groupBy } from 'src/common/group-by';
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

// Ratification usually closes voting; enactment is a fallback for enactment-only records.
export const CLOSED_EPOCH_SQL =
  'LEAST(ratified_epoch, dropped_epoch, expired_epoch, enacted_epoch)';

/** Directory turnout averages actions closed in an epoch and the five before it. */
export const TURNOUT_WINDOW_EPOCHS = 6;
export const TURNOUT_LOOKBACK_EPOCHS = TURNOUT_WINDOW_EPOCHS - 1;

/** The directory's registered, active and delegating-address counts; analytics must match them. */
export const DIRECTORY_COUNT_SQL = {
  registered: 'SELECT COUNT(*) as count FROM dreps',
  active:
    'SELECT COUNT(*) as count FROM dreps WHERE active = true AND retired = false',
  delegatingAddresses:
    'SELECT COUNT(DISTINCT stake_address) as count FROM drep_delegators',
} as const;

function turnoutQueries(firstEpoch: string) {
  const actions = `SELECT id, ${CLOSED_EPOCH_SQL} AS closed_epoch
    FROM proposals WHERE ${CLOSED_EPOCH_SQL} BETWEEN ${firstEpoch} AND $1::integer`;
  // Aliased IDs can have two rows; prefer latest on-chain vote, not latest ingestion.
  const votes = `SELECT v.proposal_id, v.voter, d.hex, v.voting_power_lovelace::text
    FROM proposal_votes v
    JOIN (${actions}) p ON p.id = v.proposal_id
    LEFT JOIN dreps d ON d.drep_id = v.voter
   WHERE LOWER(v.voter_role) = 'drep' AND LOWER(v.vote) IN ('yes', 'no', 'abstain')
   ORDER BY v.block_time DESC NULLS LAST, v.updated_at DESC, v.id DESC`;
  const stake = `SELECT s.drep_id, d.hex, s.amount_lovelace::text, s.active,
         s.epoch_no AS snapshot_epoch_no, s.snapshotted_at
    FROM drep_epoch_stake s
    LEFT JOIN dreps d ON d.drep_id = s.drep_id
   WHERE s.epoch_no IN (SELECT closed_epoch FROM (${actions}) p)`;
  return { actions, votes, stake };
}

export const {
  actions: CLOSED_ACTIONS_SQL,
  votes: TURNOUT_VOTES_SQL,
  stake: TURNOUT_STAKE_SQL,
} = turnoutQueries(`$1::integer - ${TURNOUT_LOOKBACK_EPOCHS}`);
export const PERIOD_TURNOUT_SQL = turnoutQueries('$2::integer');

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
  if (chainEpoch === null) return unavailableTurnout();
  return summarizeTurnout(
    actionTurnout(
      actions.filter(
        (action) =>
          action.closed_epoch >= chainEpoch - TURNOUT_LOOKBACK_EPOCHS &&
          action.closed_epoch <= chainEpoch,
      ),
      votes,
      history,
      current,
      chainEpoch - TURNOUT_LOOKBACK_EPOCHS,
    ),
  );
}

type TurnoutObservation = Pick<
  DRepTurnout,
  'percentage' | 'voteCount' | 'storedPowerVoteCount' | 'missingPowerVoteCount'
> & {
  actionId: string;
  closedEpoch: number;
  denominator: Exclude<DRepTurnout['denominator'], 'mixed'>;
};

function denominatorSource(
  hasSnapshot: boolean,
  useCurrent: boolean,
): TurnoutObservation['denominator'] {
  if (hasSnapshot) return 'epoch_snapshot';
  return useCurrent ? 'current' : 'unavailable';
}

export function actionTurnout(
  actions: ClosedAction[],
  votes: TurnoutVote[],
  history: EpochStakeRow[],
  current: StakeSnapshotRow[],
  currentFrom: number,
): TurnoutObservation[] {
  const currentTotal = totalPower(individualSnapshots(current));
  const votesByAction = groupBy(votes, (vote) => vote.proposal_id);
  const stakeByEpoch = new Map(
    [...groupBy(history, (row) => row.snapshot_epoch_no)].map(
      ([epoch, rows]) => {
        const represented = individualSnapshots(rows);
        return [
          epoch,
          {
            total: totalPower(represented.filter((row) => row.active)),
            powerByVoter: new Map(
              represented.map((row) => [
                drepAliasKey({ drepId: row.drep_id, hex: row.hex }),
                power(row.amount_lovelace),
              ]),
            ),
          },
        ] as const;
      },
    ),
  );
  return actions.map((action) => {
    const stake = stakeByEpoch.get(action.closed_epoch);
    const useCurrent = action.closed_epoch >= currentFrom;
    const denominator = stake?.total ?? (useCurrent ? currentTotal : 0n);
    const seen = new Set<string>();
    let participating = 0n;
    let storedPowerVoteCount = 0;
    let missingPowerVoteCount = 0;
    for (const vote of votesByAction.get(action.id) ?? []) {
      if (isVotingOption(vote.voter)) continue;
      const key = drepAliasKey({ drepId: vote.voter, hex: vote.hex });
      if (seen.has(key)) continue;
      seen.add(key);
      const stored = power(vote.voting_power_lovelace);
      if (stored !== null) storedPowerVoteCount++;
      const weight = stored ?? stake?.powerByVoter.get(key);
      if (weight === null || weight === undefined) missingPowerVoteCount++;
      else participating += weight;
    }
    return {
      actionId: action.id,
      closedEpoch: action.closed_epoch,
      denominator: denominatorSource(stake !== undefined, useCurrent),
      percentage:
        denominator > 0n &&
        participating <= denominator &&
        !missingPowerVoteCount
          ? percentage(participating, denominator)
          : null,
      voteCount: seen.size,
      storedPowerVoteCount,
      missingPowerVoteCount,
    };
  });
}

export function summarizeTurnout(
  observations: TurnoutObservation[],
): DRepTurnout {
  const result = unavailableTurnout(observations.length);
  if (!observations.length) return result;
  const bases = new Set(observations.map((point) => point.denominator));
  let sum = 0;
  let valid = true;
  for (const point of observations) {
    result.voteCount += point.voteCount;
    result.storedPowerVoteCount += point.storedPowerVoteCount;
    result.missingPowerVoteCount += point.missingPowerVoteCount;
    if (point.percentage === null) valid = false;
    else sum += point.percentage;
  }
  if (bases.size > 1) result.denominator = 'mixed';
  else result.denominator = observations[0].denominator;
  if (valid)
    result.percentage = Math.round((sum / observations.length) * 1e6) / 1e6;
  return result;
}
