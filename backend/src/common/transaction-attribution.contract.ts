/**
 * App attribution shared by the frontend (Mesh) and backend (CSL) builders.
 * Label 16940 is registered to 1694.io in CIP-10 (cardano-foundation/CIPs#1365)
 * and mapped to the app listing on the cardano.org leaderboard. The payload
 * names the app and schema version only: never user, wallet or account data.
 */
export const ATTRIBUTION_LABEL = 16940;

export const ATTRIBUTION_PAYLOAD: Readonly<{ app: string; v: number }> =
  Object.freeze({ app: '1694.io', v: 1 });

/**
 * Preview transactions are always attributed. Mainnet ones only when the
 * deployment opts in, so the tag can be checked on Preview first. The network
 * must agree with the transaction's own network id. Values may be tokens
 * substituted after the build, so they are matched with patterns a minifier
 * cannot fold against the build-time placeholder.
 */
export function attributionEnabled(
  network: string | undefined,
  networkId: number,
  mainnetOptIn: string | undefined,
): boolean {
  if (/^preview$/.test(network ?? '')) return networkId === 0;
  if (/^mainnet$/.test(network ?? ''))
    return networkId === 1 && /^true$/.test(mainnetOptIn ?? '');
  return false;
}
