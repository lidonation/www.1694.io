/**
 * A stake address in bech32, or in hex: one header byte (key or script, test
 * network or mainnet) and a 28-byte hash. Longer hex, such as a transaction hash,
 * is something else.
 */
const STAKE_ADDRESS =
  /stake(?:_test)?1[02-9ac-hj-np-z]{53}|(?<![0-9a-f])[ef][01][0-9a-f]{56}(?![0-9a-f])/gi;

export const REMOVED_STAKE_ADDRESS = '[stake address removed]';

const removeFrom = (text: string) =>
  text.replace(STAKE_ADDRESS, REMOVED_STAKE_ADDRESS);

export const hasStakeAddress = (text: string) => removeFrom(text) !== text;

/** The same value with every stake address in its texts replaced. */
export function withoutStakeAddresses<T>(value: T): T {
  if (typeof value === 'string') return removeFrom(value) as T;
  if (Array.isArray(value)) return value.map(withoutStakeAddresses) as T;
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        withoutStakeAddresses<unknown>(entry),
      ]),
    ) as T;
  return value;
}
