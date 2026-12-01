import {
  Address,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';

export interface WithdrawalFact {
  stakeAddress: string;
  amountLovelace: string;
  isScript: boolean;
}
const MAX_BIGINT = 9223372036854775807n;

export function decodeWithdrawals(value: unknown): {
  rows: WithdrawalFact[];
  total: string;
} {
  if (!Array.isArray(value)) throw new Error('Invalid withdrawals response');
  const seen = new Set<string>();
  let total = 0n;
  const rows = value.map((row): WithdrawalFact => {
    if (
      !row ||
      typeof row.stake_address !== 'string' ||
      typeof row.amount !== 'string' ||
      !/^\d+$/.test(row.amount) ||
      BigInt(row.amount) > MAX_BIGINT
    )
      throw new Error('Invalid withdrawal');
    const address = Address.from_bech32(row.stake_address);
    const reward = RewardAddress.from_address(address);
    if (!reward) throw new Error('Withdrawal address must be a reward address');
    const stakeAddress = reward.to_address().to_bech32();
    if (seen.has(stakeAddress)) throw new Error('Duplicate withdrawal address');
    seen.add(stakeAddress);
    total += BigInt(row.amount);
    if (total > MAX_BIGINT) throw new Error('Withdrawal total exceeds bigint');
    return {
      stakeAddress,
      amountLovelace: BigInt(row.amount).toString(),
      isScript: reward.payment_cred().has_script_hash(),
    };
  });
  return { rows, total: total.toString() };
}
