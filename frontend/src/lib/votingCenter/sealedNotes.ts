import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { bytesToHex, hexToBytes } from '@noble/ciphers/utils.js';
import { x25519 } from '@noble/curves/ed25519';
import { blake2bHex } from 'blakejs';
import type { NoteKey } from '@/auth/noteKeys';
import {
  notePublicKey,
  SEALED_NOTE_KIND,
  SEALED_NOTE_LIMIT,
  SEALED_NOTE_MAX_BYTES,
  sealedNoteEnvelope,
  type SealedNoteEnvelope,
  type SealedNoteRole,
} from './sealedNoteContract';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const encode = (value: unknown) => encoder.encode(JSON.stringify(value));
const hashBytes = (bytes: Uint8Array) => blake2bHex(bytes, undefined, 32);
// XChaCha20-Poly1305 is not key-committing: without this, one ciphertext can
// authenticate under two content keys and show each recipient a different note.
const commitmentLabel = encoder.encode('1694-sealed-note/v1 key commitment');
const keyCommitment = (contentKey: Uint8Array) =>
  blake2bHex(commitmentLabel, contentKey, 32);
const random = (length: number) =>
  crypto.getRandomValues(new Uint8Array(length));

export function sealedNoteKeyId(publicKey: string) {
  return hashBytes(hexToBytes(notePublicKey.parse(publicKey)));
}

type Header = Pick<
  SealedNoteEnvelope,
  'kind' | 'version' | 'ephemeralPublicKey' | 'nonce' | 'keyCommitment'
>;
type Slot = SealedNoteEnvelope['recipients'][number];

const headerFields = (header: Header) => [
  header.kind,
  header.version,
  header.ephemeralPublicKey,
  header.nonce,
  header.keyCommitment,
];
const slotFields = (slot: Omit<Slot, 'wrappedKey'>) => [
  slot.role,
  slot.keyVersion,
  slot.keyId,
  slot.nonce,
];
const wrapAAD = (header: Header, slot: Omit<Slot, 'wrappedKey'>) =>
  encode(['wrap', ...headerFields(header), ...slotFields(slot)]);
const payloadAAD = (
  header: Header,
  recipients: SealedNoteEnvelope['recipients'],
) =>
  encode([
    'payload',
    ...headerFields(header),
    recipients.map((slot) => [...slotFields(slot), slot.wrappedKey]),
  ]);

async function deriveWrapKey(
  secret: Uint8Array,
  header: Header,
  aad: Uint8Array<ArrayBuffer>,
) {
  const material = Uint8Array.from(secret);
  try {
    const key = await crypto.subtle.importKey('raw', material, 'HKDF', false, [
      'deriveBits',
    ]);
    return new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: Uint8Array.from(hexToBytes(header.nonce)),
          info: aad,
        },
        key,
        256,
      ),
    );
  } finally {
    material.fill(0);
    secret.fill(0);
  }
}

const validText = (text: string) =>
  text.length > 0 &&
  text.length <= SEALED_NOTE_LIMIT * 2 &&
  text.isWellFormed() &&
  Array.from(text).length <= SEALED_NOTE_LIMIT;

/** Pass the returned bytes unchanged to IPFS; only the bytes and hash leave this function. */
export async function sealNote(
  text: string,
  drep: Pick<NoteKey, 'publicKey' | 'version'>,
  author: Pick<NoteKey, 'publicKey' | 'version'>,
) {
  if (!validText(text)) throw new Error('sealed_note_invalid_text');
  // Authors never rotate; the DRep version and distinct recipients are
  // enforced by parsing the output below.
  if (author.version !== 1) throw new Error('sealed_note_invalid_recipients');
  let drepKeyId: string;
  let authorKeyId: string;
  try {
    drepKeyId = sealedNoteKeyId(drep.publicKey);
    authorKeyId = sealedNoteKeyId(author.publicKey);
  } catch {
    throw new Error('sealed_note_invalid_recipients');
  }
  const ephemeralSecret = random(32);
  const contentKey = random(32);
  const plaintext = encoder.encode(text);
  try {
    const header = {
      kind: SEALED_NOTE_KIND,
      version: 1,
      ephemeralPublicKey: bytesToHex(x25519.getPublicKey(ephemeralSecret)),
      nonce: bytesToHex(random(24)),
      keyCommitment: keyCommitment(contentKey),
    } as const;
    async function wrap<T extends Omit<Slot, 'nonce' | 'wrappedKey'>>(
      recipient: T,
      publicKey: string,
    ) {
      const nonce = random(24);
      const slot = { ...recipient, nonce: bytesToHex(nonce) };
      let secret: Uint8Array;
      try {
        secret = x25519.getSharedSecret(ephemeralSecret, hexToBytes(publicKey));
      } catch {
        throw new Error('sealed_note_invalid_recipients');
      }
      const aad = wrapAAD(header, slot);
      const wrapKey = await deriveWrapKey(secret, header, aad);
      try {
        return {
          ...slot,
          wrappedKey: bytesToHex(
            xchacha20poly1305(wrapKey, nonce, aad).encrypt(contentKey),
          ),
        };
      } finally {
        wrapKey.fill(0);
      }
    }
    const recipients: SealedNoteEnvelope['recipients'] = [
      await wrap(
        {
          role: 'drep',
          keyVersion: drep.version,
          keyId: drepKeyId,
        },
        drep.publicKey,
      ),
      await wrap(
        {
          role: 'author',
          keyVersion: 1,
          keyId: authorKeyId,
        },
        author.publicKey,
      ),
    ];
    const encrypted = xchacha20poly1305(
      contentKey,
      hexToBytes(header.nonce),
      payloadAAD(header, recipients),
    ).encrypt(plaintext);
    // Never emit a file that readSealedNote would refuse.
    const envelope = sealedNoteEnvelope.safeParse({
      ...header,
      recipients,
      ciphertext: bytesToHex(encrypted),
    });
    if (!envelope.success) throw new Error('sealed_note_invalid_recipients');
    const bytes = encode(envelope.data);
    return { bytes, hash: hashBytes(bytes) };
  } finally {
    ephemeralSecret.fill(0);
    contentKey.fill(0);
    plaintext.fill(0);
  }
}

/** Use only the hash read from the indexed response, never one supplied by the gateway serving the file. */
export function readSealedNote(
  bytes: Uint8Array,
  anchorHash: string,
): SealedNoteEnvelope {
  if (bytes.length > SEALED_NOTE_MAX_BYTES)
    throw new Error('sealed_note_invalid');
  if (hashBytes(bytes) !== anchorHash.toLowerCase())
    throw new Error('sealed_note_hash_mismatch');
  try {
    return sealedNoteEnvelope.parse(JSON.parse(decoder.decode(bytes)));
  } catch {
    throw new Error('sealed_note_invalid');
  }
}

export async function openSealedNote(
  bytes: Uint8Array,
  anchorHash: string,
  role: SealedNoteRole,
  key: NoteKey,
) {
  const envelope = readSealedNote(bytes, anchorHash);
  const slot = envelope.recipients.find((recipient) => recipient.role === role);
  if (
    !slot ||
    slot.keyVersion !== key.version ||
    slot.keyId !== sealedNoteKeyId(key.publicKey)
  ) {
    throw new Error('sealed_note_not_recipient');
  }
  const aad = wrapAAD(envelope, slot);
  let secret: Uint8Array;
  try {
    secret = key.sharedSecret(envelope.ephemeralPublicKey);
  } catch (error) {
    // Session errors (note_key_*) stay actionable; a low-order ephemeral key is a forged file.
    if (error instanceof Error && error.message.startsWith('note_key_'))
      throw error;
    throw new Error('sealed_note_authentication_failed');
  }
  const wrapKey = await deriveWrapKey(secret, envelope, aad);
  let contentKey: Uint8Array | undefined;
  let plaintext: Uint8Array | undefined;
  try {
    contentKey = xchacha20poly1305(
      wrapKey,
      hexToBytes(slot.nonce),
      aad,
    ).decrypt(hexToBytes(slot.wrappedKey));
    if (keyCommitment(contentKey) !== envelope.keyCommitment)
      throw new Error('key commitment');
    plaintext = xchacha20poly1305(
      contentKey,
      hexToBytes(envelope.nonce),
      payloadAAD(envelope, envelope.recipients),
    ).decrypt(hexToBytes(envelope.ciphertext));
    const text = decoder.decode(plaintext);
    if (!validText(text)) throw new Error('invalid text');
    return text;
  } catch {
    throw new Error('sealed_note_authentication_failed');
  } finally {
    wrapKey.fill(0);
    contentKey?.fill(0);
    plaintext?.fill(0);
  }
}
