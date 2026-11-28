import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { DRepProfileMetrics } from 'src/common/profile-api.types';
import {
  getVotingPower,
  OUTLOOK_STAKE_SQL,
  type StakeSnapshotRow,
} from 'src/miscellaneous/governance-outlook';
import { isVotingOption, VOTING_OPTION_IDS } from './drep-stake.util';

export const PROFILE_PREVIOUS_POWER_SQL = `
  SELECT amount_lovelace::text FROM drep_epoch_stake
   WHERE drep_id = ANY($1::text[]) AND epoch_no = $2::integer
   ORDER BY snapshotted_at DESC, drep_id LIMIT 1`;
export const PROFILE_TOTAL_DELEGATORS_SQL = `
  SELECT COUNT(DISTINCT stake_address)::text AS count FROM drep_delegators`;

export async function currentChainEpoch(
  chain: BlockfrostService,
): Promise<number | null> {
  try {
    const latest: unknown = await chain.getLatestEpoch();
    const epoch = (latest as { epoch?: unknown })?.epoch;
    return typeof epoch === 'number' &&
      Number.isSafeInteger(epoch) &&
      epoch >= 0
      ? epoch
      : null;
  } catch {
    return null;
  }
}

export async function getProfileMetrics(
  db: DataSource,
  chain: BlockfrostService,
  ids: string[],
  retired = false,
): Promise<DRepProfileMetrics> {
  const epoch = await currentChainEpoch(chain);
  let treasuryReason: DRepProfileMetrics['treasury']['reason'] =
    'historical_votes_unavailable';
  if (retired) treasuryReason = 'retired';
  if (ids.some(isVotingOption)) treasuryReason = 'automatic_option';
  const result: DRepProfileMetrics = {
    current_epoch: epoch,
    previous_epoch: { epoch: epoch !== null && epoch > 0 ? epoch - 1 : null },
    treasury: {
      totals: null,
      reason: treasuryReason,
    },
  };
  const [power, delegators, previous] = await Promise.allSettled([
    db.query<StakeSnapshotRow[]>(OUTLOOK_STAKE_SQL, [[...VOTING_OPTION_IDS]]),
    db.query<Array<{ count: string }>>(PROFILE_TOTAL_DELEGATORS_SQL),
    result.previous_epoch.epoch === null
      ? Promise.resolve<Array<{ amount_lovelace: string }>>([])
      : db.query<Array<{ amount_lovelace: string }>>(
          PROFILE_PREVIOUS_POWER_SQL,
          [ids, result.previous_epoch.epoch],
        ),
  ]);
  // A malformed or missing amount makes the total unknown, not a smaller total.
  if (
    power.status === 'fulfilled' &&
    power.value.length &&
    power.value.every(
      (row) =>
        typeof row.amount_lovelace === 'string' &&
        /^\d+$/.test(row.amount_lovelace),
    )
  ) {
    result.total_voting_power = getVotingPower(power.value).total;
  }
  if (
    delegators.status === 'fulfilled' &&
    typeof delegators.value[0]?.count === 'string'
  ) {
    result.total_delegators = Number(delegators.value[0].count);
  }
  const amount =
    previous.status === 'fulfilled' ? previous.value[0]?.amount_lovelace : null;
  if (typeof amount === 'string' && /^\d+$/.test(amount))
    result.previous_epoch.voting_power = Number(amount) / 1_000_000;
  return result;
}
