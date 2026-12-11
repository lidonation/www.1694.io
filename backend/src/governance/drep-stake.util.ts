import { bech32 } from 'bech32';

const LOVELACE_PER_ADA = BigInt(1_000_000);

export const VOTING_OPTION_IDS: ReadonlySet<string> = new Set([
  'drep_always_abstain',
  'drep_always_no_confidence',
]);

/**
 * Key that groups the ID aliases of one DRep: the last 56 hex characters of
 * the credential. A row without a full hex (the voting options store '') is
 * keyed by its own ID so it is never merged with anything else.
 */
export function drepAliasKey(drep: { drepId: string; hex?: string | null }) {
  const hex = drep.hex ?? '';
  return hex.length >= 56
    ? `hex:${hex.slice(-56).toLowerCase()}`
    : `id:${drep.drepId}`;
}

/**
 * Alias key for a bech32 DRep ID (legacy CIP-105 or CIP-129) when no hex
 * column is at hand, e.g. an ID returned by the chain provider. Voting options
 * and undecodable IDs are keyed by the ID itself, matching drepAliasKey.
 */
export function drepIdAliasKey(drepId: string): string {
  try {
    const hex = Buffer.from(
      bech32.fromWords(bech32.decode(drepId, 128).words),
    ).toString('hex');
    return drepAliasKey({ drepId, hex });
  } catch {
    return drepAliasKey({ drepId });
  }
}

/** Exact ada decimal string (six places) for a lovelace amount. */
export function formatLovelaceAsAda(lovelace: bigint): string {
  return `${lovelace / LOVELACE_PER_ADA}.${(lovelace % LOVELACE_PER_ADA).toString().padStart(6, '0')}`;
}

/**
 * One unsigned integer lovelace amount as ada, or null when it is missing or
 * malformed, so an unknown balance is never shown as zero.
 */
export function lovelaceAsAdaOrNull(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  return sumLovelaceAsAda([value]);
}

/** The two predefined CIP-1694 voting options are not individual DReps. */
export function isVotingOption(drepId?: string | null): boolean {
  return !!drepId && VOTING_OPTION_IDS.has(drepId);
}

/**
 * Sums lovelace amounts (bigint columns arrive as strings) without losing
 * precision, then converts to ada. Missing or malformed values count as 0.
 */
export function sumLovelaceAsAda(
  amounts: Iterable<string | number | bigint | null | undefined>,
): number {
  let total = BigInt(0);
  for (const amount of amounts) {
    if (amount == null) continue;
    try {
      const value = BigInt(
        typeof amount === 'number' ? Math.trunc(amount) : amount,
      );
      if (value > BigInt(0)) total += value;
    } catch {
      // Not an integer amount; ignore it rather than corrupt the total.
    }
  }
  return (
    Number(total / LOVELACE_PER_ADA) +
    Number(total % LOVELACE_PER_ADA) / Number(LOVELACE_PER_ADA)
  );
}
