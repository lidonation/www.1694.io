import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { z } from 'zod';

export const publication = z.strictObject({
  credential: z.string().min(1).max(128),
  publicKey: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .refine((value) => !/^0+$/.test(value)),
  version: z.union([z.literal(1), z.literal(2)]),
});
export type Publication = z.infer<typeof publication>;

export const latestAnnouncement = z
  .array(
    z.object({
      key_version: z.number().int().positive(),
      signer_proof: z.literal(true),
      is_latest: z.literal(true),
      valid: z.literal(true),
      drep_registered: z.literal(true),
      credential: z.object({ kind: z.literal(0), hash: z.string() }),
    }),
  )
  .max(1);

export function encodeNoteKeyAnnouncement(
  signer: C.Ed25519KeyHash,
  publicKey: string,
  version: Publication['version'],
) {
  const number = (value: number) => C.Int.new_i32(value);
  const int = (value: number) => C.TransactionMetadatum.new_int(number(value));
  const bytes = (value: Uint8Array) => C.TransactionMetadatum.new_bytes(value);
  const credential = C.MetadataList.new();
  credential.add(int(0));
  credential.add(bytes(signer.to_bytes()));
  const record = C.MetadataMap.new();
  record.insert(int(0), int(1));
  record.insert(int(1), C.TransactionMetadatum.new_list(credential));
  record.insert(int(2), bytes(Buffer.from(publicKey, 'hex')));
  record.insert(int(3), int(version));
  const metadata = C.GeneralTransactionMetadata.new();
  metadata.insert(
    C.BigNum.from_str('16941'),
    C.TransactionMetadatum.new_map(record),
  );
  return metadata;
}
