/**
 * Native (timelock) script satisfaction, for CIP-179 credential proof by
 * mechanism A: the transaction's required signers and validity interval must
 * satisfy the script that db-sync stores in cardano-cli JSON form.
 */
export interface TxWitnessContext {
  signers: ReadonlySet<string>;
  invalidBefore: bigint | null;
  invalidHereafter: bigint | null;
}

const MAX_DEPTH = 32;

const slot = (v: unknown): bigint | null =>
  (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) ||
  (typeof v === 'string' && /^\d+$/.test(v))
    ? BigInt(v)
    : null;

export function satisfies(
  script: unknown,
  tx: TxWitnessContext,
  depth = 0,
): boolean {
  if (depth > MAX_DEPTH || typeof script !== 'object' || script === null)
    return false;
  const s = script as Record<string, unknown>;
  const children = () =>
    Array.isArray(s.scripts)
      ? s.scripts.map((c) => satisfies(c, tx, depth + 1))
      : null;
  switch (s.type) {
    case 'sig':
      return (
        typeof s.keyHash === 'string' && tx.signers.has(s.keyHash.toLowerCase())
      );
    case 'all': {
      const results = children();
      return results !== null && results.every(Boolean);
    }
    case 'any': {
      const results = children();
      return results !== null && results.some(Boolean);
    }
    case 'atLeast': {
      const results = children();
      const required = s.required;
      return (
        results !== null &&
        typeof required === 'number' &&
        Number.isSafeInteger(required) &&
        required >= 0 &&
        results.filter(Boolean).length >= required
      );
    }
    case 'before': {
      // Valid only before the slot: the transaction must expire by then.
      const limit = slot(s.slot);
      return (
        limit !== null &&
        tx.invalidHereafter !== null &&
        tx.invalidHereafter <= limit
      );
    }
    case 'after': {
      const limit = slot(s.slot);
      return (
        limit !== null && tx.invalidBefore !== null && tx.invalidBefore >= limit
      );
    }
    default:
      return false;
  }
}
