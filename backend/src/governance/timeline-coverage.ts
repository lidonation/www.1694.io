/** Figures and the Timeline name their network; anything but an exact supported value reads none. */
export function timelineCoverageNetwork(
  value = process.env.CARDANO_NETWORK,
): 'mainnet' | 'preview' | null {
  return value === 'mainnet' || value === 'preview' ? value : null;
}
