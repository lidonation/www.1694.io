import * as C from '@emurgo/cardano-serialization-lib-nodejs';

const tag = 'Built with 1694.io';

/** Merge before CSL balances or measures the transaction. Never mutate a reusable intent. */
export function transactionMetadata(
  networkId: number,
  original?: C.GeneralTransactionMetadata,
) {
  if (networkId !== 0 || process.env.CARDANO_NETWORK !== 'preview')
    return original;
  const label = C.BigNum.from_str('674');
  const current = original?.get(label);
  const kind = C.TransactionMetadatumKind;
  if (current && current.kind() !== kind.MetadataMap) return original;
  const map = current ? current.as_map() : C.MetadataMap.new();
  const key = C.TransactionMetadatum.new_text('msg');
  if (current && (!map.has(key) || map.get(key).kind() !== kind.MetadataList))
    return original;
  const lines = current ? map.get(key).as_list() : C.MetadataList.new();
  for (let i = 0; i < lines.len(); i++) {
    const line = lines.get(i);
    if (
      line.kind() !== kind.Text ||
      line.as_text().toLowerCase().includes(tag.toLowerCase())
    )
      return original;
  }
  lines.add(C.TransactionMetadatum.new_text(tag));
  map.insert(key, C.TransactionMetadatum.new_list(lines));
  const result = original
    ? C.GeneralTransactionMetadata.from_bytes(original.to_bytes())
    : C.GeneralTransactionMetadata.new();
  result.insert(label, C.TransactionMetadatum.new_map(map));
  return result;
}
