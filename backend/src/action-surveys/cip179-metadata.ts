import * as C from '@emurgo/cardano-serialization-lib-nodejs';

/** Transaction metadata label for CIP-179 surveys and responses. */
export const CIP179_LABEL = C.BigNum.from_str('17');

/** Cardano limits a metadata text value to 64 bytes. */
const TEXT_CHUNK = 64;

export const int = (value: number) =>
  C.TransactionMetadatum.new_int(C.Int.new_i32(value));
export const text = (value: string) => C.TransactionMetadatum.new_text(value);
export const bytes = (hex: string) =>
  C.TransactionMetadatum.new_bytes(Buffer.from(hex, 'hex'));
export const list = (...values: C.TransactionMetadatum[]) => {
  const out = C.MetadataList.new();
  for (const value of values) out.add(value);
  return C.TransactionMetadatum.new_list(out);
};

/** CIP-179 content anchor `[url, hash]`; an ASCII URL over 64 bytes becomes a list of chunks. */
export function anchor(uri: string, hashHex: string) {
  const chunks = uri.match(new RegExp(`.{1,${TEXT_CHUNK}}`, 'g')) ?? [];
  const url = chunks.length === 1 ? text(chunks[0]) : list(...chunks.map(text));
  return list(url, bytes(hashHex));
}
