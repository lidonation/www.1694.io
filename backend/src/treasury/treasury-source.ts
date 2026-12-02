import type {
  TreasuryEpoch,
  TreasuryIssue,
  TreasuryMovement,
  TreasuryNetwork,
  TreasuryPots,
} from './treasury-history.types';
import {
  DONATION_ADDRESS_MODE_SQL,
  donationSql,
  LEGACY_TRANSFERS_SQL,
  TREASURY_BOUNDARY_SQL,
  TREASURY_EFFECTS_SQL,
} from './treasury-source.sql';

// Expected active slots: genesis epoch length × active slots coefficient (0.05).
const ACTIVE_SLOTS = { mainnet: 21_600, preview: 4_320 } as const;

type Query = <T>(sql: string, params?: unknown[]) => Promise<T[]>;
type Boundary = TreasuryPots & {
  boundary_slot: string;
  boundary_time: Date;
  treasury_delta: string | null;
  reserves_delta: string | null;
  rewards_delta: string | null;
  conway: boolean | null;
  reward_fees: string | null;
  expansion: string | null;
  minimum_income: string | null;
};
type WithoutTimestamp<T> = T extends TreasuryMovement
  ? Omit<T, 'occurred_at'>
  : never;
type MovementDetails = WithoutTimestamp<TreasuryMovement>;
type DbMovement = MovementDetails & { occurred_at: Date; verified: boolean };
type Effects = Pick<
  TreasuryEpoch,
  'withdrawals_paid' | 'withdrawals_unpaid' | 'legacy_treasury_rewards'
> & {
  verified: boolean;
  deposits: MovementDetails[];
  credited_refunds: string;
  staking_withdrawals: string;
};

export async function readTreasuryEpoch(
  query: Query,
  network: TreasuryNetwork,
  epoch: number,
): Promise<TreasuryEpoch | null> {
  const boundaries = await query<Boundary>(TREASURY_BOUNDARY_SQL, [
    epoch,
    ACTIVE_SLOTS[network],
  ]);
  if (boundaries.length > 1) throw new Error('Ambiguous treasury boundary');
  const [boundary] = boundaries;
  if (!boundary) return null;
  const {
    boundary_slot,
    boundary_time,
    conway,
    reward_fees,
    expansion,
    minimum_income,
    reserves_delta,
    rewards_delta,
    ...pots
  } = boundary;
  const [effects] = await query<Effects>(TREASURY_EFFECTS_SQL, [
    epoch + 1,
    boundary_slot,
    conway === false,
  ]);
  const {
    deposits,
    verified,
    credited_refunds,
    staking_withdrawals,
    ...withdrawals
  } = effects;

  const [addressMode] = await query<{ normalized: boolean }>(
    DONATION_ADDRESS_MODE_SQL,
  );
  const donations = await query<DbMovement>(
    donationSql(addressMode.normalized),
    [epoch],
  );
  const transfers =
    conway === false
      ? await query<DbMovement>(LEGACY_TRANSFERS_SQL, [epoch])
      : [];
  const movements: TreasuryMovement[] = [
    ...[...donations, ...transfers].map(
      ({ occurred_at, verified: _verified, ...movement }) => ({
        ...movement,
        occurred_at: occurred_at.toISOString(),
      }),
    ),
    ...deposits.map((deposit) => ({
      ...deposit,
      occurred_at: boundary_time.toISOString(),
    })),
  ];
  const observedCredits = movements.reduce(
    (sum, entry) => sum + BigInt(entry.amount),
    0n,
  );
  let reason: TreasuryIssue | null = null;
  let fromFees: bigint | null = null;
  let fromReserves: bigint | null = null;

  if (
    pots.treasury_delta === null ||
    reserves_delta === null ||
    rewards_delta === null
  )
    reason = 'missing_opening';
  else if (donations.some((donation) => !donation.verified))
    reason = 'missing_inputs';
  else if (!verified) reason = 'unverified_deposit';
  else if (
    conway === null ||
    reward_fees === null ||
    expansion === null ||
    minimum_income === null
  )
    reason = 'missing_reward_pot';
  else {
    const paid =
      BigInt(withdrawals.withdrawals_paid) +
      BigInt(withdrawals.legacy_treasury_rewards);
    const income = BigInt(pots.treasury_delta) + paid - observedCredits;
    const fees = BigInt(reward_fees);
    const rewardPot = fees + BigInt(expansion);
    const interPotTransfers = transfers.reduce(
      (sum, entry) => sum + BigInt(entry.amount),
      0n,
    );
    // The reward pot goes to reserves, stake accounts or treasury. Non-reward
    // changes to reserves/rewards must be reversed before comparing the two sides.
    // Legacy MIR payments from reserves cancel across those two pots.
    const incomeFromOtherPots =
      fees -
      BigInt(reserves_delta) -
      interPotTransfers -
      BigInt(rewards_delta) -
      BigInt(staking_withdrawals) +
      paid +
      BigInt(credited_refunds);
    if (
      income !== incomeFromOtherPots ||
      income < BigInt(minimum_income) ||
      income > rewardPot
    )
      reason = 'unreconciled';
    else {
      fromFees = rewardPot === 0n ? 0n : (income * fees) / rewardPot;
      fromReserves = income - fromFees;
    }
  }

  return {
    ...pots,
    ...withdrawals,
    movements,
    income_fees: fromFees?.toString() ?? null,
    income_reserves: fromReserves?.toString() ?? null,
    incomplete_reason: reason,
  };
}
