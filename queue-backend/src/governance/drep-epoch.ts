import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';

export interface DRepEpochSnapshot {
  network: 'preview' | 'mainnet';
  epoch: number;
  complete: true;
  source: string;
  expectedMembers: number;
  expectedTotalLovelace: string;
  members: Array<{ voter: string; amountLovelace: string; active: boolean }>;
}
export const OPTIONS = ['drep_always_abstain', 'drep_always_no_confidence'];
function amount(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 17 &&
    /^\d+$/.test(value) &&
    BigInt(value) <= MAX_ADA_SUPPLY_LOVELACE
  );
}

/** Trusted producers supply independent control totals and explicit historical activity. */
export function validateDRepEpoch(
  value: unknown,
  network: string | undefined,
): DRepEpochSnapshot {
  const s = value as DRepEpochSnapshot | null;
  if (
    !s ||
    !['preview', 'mainnet'].includes(network ?? '') ||
    s.network !== network ||
    s.complete !== true ||
    !Number.isSafeInteger(s.epoch) ||
    s.epoch < 0 ||
    s.epoch > 2147483647 ||
    typeof s.source !== 'string' ||
    !s.source.trim() ||
    s.source.length > 2048 ||
    !Number.isSafeInteger(s.expectedMembers) ||
    s.expectedMembers < 2 ||
    s.expectedMembers > 100000 ||
    !amount(s.expectedTotalLovelace) ||
    !Array.isArray(s.members) ||
    s.members.length !== s.expectedMembers
  )
    throw new Error('Invalid complete DRep epoch');
  const seen = new Set<string>();
  let total = 0n;
  const members = s.members.map((m) => {
    if (
      !m ||
      typeof m.voter !== 'string' ||
      m.voter.length > 128 ||
      !amount(m.amountLovelace) ||
      typeof m.active !== 'boolean'
    )
      throw new Error('Invalid DRep epoch member');
    let voter = m.voter;
    let key = voter;
    if (OPTIONS.includes(voter)) {
      if (!m.active) throw new Error('Inactive automatic option');
    } else {
      let drep: DRep;
      try {
        drep = DRep.from_bech32(voter);
      } catch {
        // CSL throws bare strings; keep one stable Error for logs and job failures.
        throw new Error('Invalid DRep epoch member');
      }
      try {
        voter = drep.to_bech32(true);
        const hash = drep.to_key_hash() ?? drep.to_script_hash();
        if (!hash) throw new Error('Invalid DRep credential');
        try {
          key = hash.to_hex();
        } finally {
          hash.free();
        }
      } finally {
        drep.free();
      }
    }
    // The existing tally alias contract keys credentials by hash; fail closed on collisions.
    if (seen.has(key)) throw new Error('Duplicate DRep alias');
    seen.add(key);
    total += BigInt(m.amountLovelace);
    return { voter, amountLovelace: m.amountLovelace, active: m.active };
  });
  if (
    !OPTIONS.every((id) => seen.has(id)) ||
    total !== BigInt(s.expectedTotalLovelace)
  )
    throw new Error('Incomplete DRep controls or automatic options');
  return { ...s, members };
}
