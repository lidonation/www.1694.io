import { bech32 } from 'bech32';
import type {
  TreasuryDonorName,
  TreasuryDonorWallet,
} from './analytics.schemas';

const profilePath: Record<TreasuryDonorName['kind'], string> = {
  drep: '/dreps/',
  entity: '/cardano-treasury-funded-entities/',
};
export const donorProfileHref = (
  kind: TreasuryDonorName['kind'],
  target: string,
) => `${profilePath[kind]}${encodeURIComponent(target)}`;

export interface DonorNameRow {
  stakeAddress: string;
  text: string;
  kind: 'drep' | 'entity';
  target: string;
  method: TreasuryDonorName['method'];
  provedAt: string;
}

function cannotCarryName(
  stakeAddress: string | null,
): TreasuryDonorWallet['cannotCarryName'] {
  if (!stakeAddress) return 'no_stake_key';
  try {
    const { prefix, words } = bech32.decode(stakeAddress);
    const bytes = bech32.fromWords(words);
    if (!['stake', 'stake_test'].includes(prefix) || bytes.length !== 29)
      return 'no_stake_key';
    const type = bytes[0] >> 4;
    if (type === 15) return 'script';
    return type === 14 ? null : 'no_stake_key';
  } catch {
    return 'no_stake_key';
  }
}

/** Stable input order; an address without a stake credential is never grouped with another. */
export function treasuryDonorWallets(
  payingAddresses: { address: string; stake_address: string | null }[] | null,
  names: DonorNameRow[],
  now = new Date(),
): TreasuryDonorWallet[] {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
  const namesByStake = new Map(names.map((name) => [name.stakeAddress, name]));
  const byStake = new Map<string, TreasuryDonorWallet>();
  const wallets: TreasuryDonorWallet[] = [];
  for (const { address, stake_address: stakeAddress } of payingAddresses ??
    []) {
    const existing = stakeAddress ? byStake.get(stakeAddress) : undefined;
    if (existing) {
      existing.additionalAddressCount++;
      continue;
    }
    const reason = cannotCarryName(stakeAddress);
    const row = reason === null ? namesByStake.get(stakeAddress) : undefined;
    const wallet: TreasuryDonorWallet = {
      address,
      additionalAddressCount: 0,
      stakeAddress,
      cannotCarryName: reason,
      name: row
        ? {
            text: row.text,
            kind: row.kind,
            href: donorProfileHref(row.kind, row.target),
            method: row.method,
            provedAt: new Date(row.provedAt).toISOString(),
            lastConfirmed: new Date(row.provedAt) < cutoff,
          }
        : null,
    };
    wallets.push(wallet);
    if (stakeAddress) byStake.set(stakeAddress, wallet);
  }
  return wallets;
}
