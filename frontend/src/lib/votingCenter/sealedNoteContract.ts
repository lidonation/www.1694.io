import { z } from 'zod';

export const SEALED_NOTE_KIND = '1694-sealed-note';
export const SEALED_NOTE_LIMIT = 5000;
// UTF-8 needs at most four bytes per code point; v1 represents bytes as hex.
export const SEALED_NOTE_MAX_BYTES = 42_000;

const isHex = (value: string) => !/[^0-9a-f]/.test(value);
const hex = (length: number) =>
  z
    .string()
    .length(2 * length)
    .refine(isHex);
// Require the canonical little-endian field element, not an X25519 alias.
export const notePublicKey = hex(32).refine((value) => {
  const high = Number.parseInt(value.slice(62), 16);
  return (
    high < 127 ||
    (high === 127 &&
      (value.slice(2, 62) !== 'ff'.repeat(30) ||
        Number.parseInt(value.slice(0, 2), 16) < 237))
  );
});
const nonce = hex(24);
const recipientFields = { keyId: hex(32), nonce, wrappedKey: hex(48) };
const drepSlot = z.strictObject({
  role: z.literal('drep'),
  keyVersion: z.union([z.literal(1), z.literal(2)]),
  ...recipientFields,
});
const authorSlot = z.strictObject({
  role: z.literal('author'),
  keyVersion: z.literal(1),
  ...recipientFields,
});

export const sealedNoteEnvelope = z
  .strictObject({
    kind: z.literal(SEALED_NOTE_KIND),
    version: z.literal(1),
    ephemeralPublicKey: notePublicKey,
    nonce,
    keyCommitment: hex(32),
    recipients: z
      .array(z.discriminatedUnion('role', [drepSlot, authorSlot]))
      .length(2),
    ciphertext: z
      .string()
      .min(34)
      .max(2 * (SEALED_NOTE_LIMIT * 4 + 16))
      .refine((value) => value.length % 2 === 0 && isHex(value)),
  })
  .refine(
    ({ recipients: [drep, author] }) =>
      drep?.role === 'drep' &&
      author?.role === 'author' &&
      drep.keyId !== author.keyId,
  );

export type SealedNoteEnvelope = z.infer<typeof sealedNoteEnvelope>;
export type SealedNoteRole = SealedNoteEnvelope['recipients'][number]['role'];
