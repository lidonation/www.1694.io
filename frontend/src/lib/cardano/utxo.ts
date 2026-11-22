import type { UTxO } from '@meshsdk/common';

/** True when the UTxO holds ADA only (no native tokens/NFTs). */
export const isAdaOnlyUtxo = (utxo: UTxO): boolean =>
  utxo.output.amount.every((asset) => asset.unit === 'lovelace');
