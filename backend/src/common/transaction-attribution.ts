import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import {
  ATTRIBUTION_LABEL,
  ATTRIBUTION_PAYLOAD,
  attributionEnabled,
} from './transaction-attribution.contract';

/** Merge before CSL balances or measures the transaction. Never mutate a reusable intent. */
export function transactionMetadata(
  networkId: number,
  original?: C.GeneralTransactionMetadata,
) {
  if (
    !attributionEnabled(
      process.env.CARDANO_NETWORK,
      networkId,
      process.env.TRANSACTION_ATTRIBUTION_MAINNET,
    )
  )
    return original;
  const label = C.BigNum.from_str(String(ATTRIBUTION_LABEL));
  if (original?.get(label)) return original;
  const result = original
    ? C.GeneralTransactionMetadata.from_bytes(original.to_bytes())
    : C.GeneralTransactionMetadata.new();
  result.insert(
    label,
    C.encode_json_str_to_metadatum(
      JSON.stringify(ATTRIBUTION_PAYLOAD),
      C.MetadataJsonSchema.BasicConversions,
    ),
  );
  return result;
}
