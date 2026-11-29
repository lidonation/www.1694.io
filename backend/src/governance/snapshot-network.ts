export type SnapshotNetwork = 'preview' | 'mainnet';

/** Preview reads need only the network; mainnet also needs closing-epoch sign-off. */
export function snapshotReadNetwork(
  networkVar: string,
  semanticsVar: string,
): SnapshotNetwork | undefined {
  const network = process.env[networkVar];
  if (network === 'preview') return network;
  if (network === 'mainnet' && process.env[semanticsVar] === 'closing_epoch')
    return network;
  return undefined;
}
