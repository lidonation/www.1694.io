// @vitest-environment node

import { createHash } from 'node:crypto';
import { x25519 } from '@noble/curves/ed25519';
import { blake2bHex } from 'blakejs';
import { expect, test } from 'vitest';
import type { NoteKey } from '@/auth/noteKeys';
import {
  openSealedNote,
  readSealedNote,
  sealNote,
} from '@/lib/votingCenter/sealedNotes';
import { SEALED_NOTE_MAX_BYTES } from '@/lib/votingCenter/sealedNoteContract';

function key(seed: number, version: NoteKey['version'] = 1): NoteKey {
  const secret = new Uint8Array(32).fill(seed);
  return {
    version,
    publicKey: Buffer.from(x25519.getPublicKey(secret)).toString('hex'),
    sharedSecret: (peer) =>
      x25519.getSharedSecret(secret, Buffer.from(peer, 'hex')),
  };
}
const drep = key(1);
const author = key(2);
const nextDrep = key(3, 2);
const note = 'Please consider the costs. 🌱';

const open = (
  file: Awaited<ReturnType<typeof sealNote>>,
  role: 'drep' | 'author',
  recipient: NoteKey,
) => openSealedNote(file.bytes, file.hash, role, recipient);

test('both recipients can read; other keys and roles cannot', async () => {
  const file = await sealNote(note, drep, author);
  expect(Buffer.from(file.bytes).toString()).not.toContain(note);
  expect(Buffer.from(file.bytes).toString()).not.toContain(author.publicKey);
  await expect(open(file, 'drep', drep)).resolves.toBe(note);
  await expect(open(file, 'author', author)).resolves.toBe(note);
  await expect(open(file, 'author', drep)).rejects.toThrow(
    'sealed_note_not_recipient',
  );
  await expect(open(file, 'drep', nextDrep)).rejects.toThrow(
    'sealed_note_not_recipient',
  );
});

test('each seal uses fresh material and records the recipient versions', async () => {
  const old = await sealNote(note, drep, author);
  const rotated = await sealNote(note, nextDrep, author);
  const again = await sealNote(note, nextDrep, author);
  const a = readSealedNote(rotated.bytes, rotated.hash);
  const b = readSealedNote(again.bytes, again.hash);
  expect(a.recipients.map((slot) => slot.keyVersion)).toEqual([2, 1]);
  expect(a.ephemeralPublicKey).not.toBe(b.ephemeralPublicKey);
  expect(a.nonce).not.toBe(b.nonce);
  expect(a.ciphertext).not.toBe(b.ciphertext);
  await expect(open(old, 'drep', drep)).resolves.toBe(note);
  await expect(open(rotated, 'drep', nextDrep)).resolves.toBe(note);
  await expect(open(rotated, 'author', author)).resolves.toBe(note);
});

test('the anchor commits to the exact upload bytes; oversized documents are refused', async () => {
  const file = await sealNote(note, drep, author);
  const bytes = Uint8Array.from([...file.bytes, 0x20]);
  expect(file.hash).toBe(blake2bHex(file.bytes, undefined, 32));
  expect(file.hash).not.toBe(
    createHash('blake2b512').update(file.bytes).digest('hex').slice(0, 64),
  );
  expect(() => readSealedNote(bytes, file.hash)).toThrow(
    'sealed_note_hash_mismatch',
  );
  expect(() =>
    readSealedNote(new Uint8Array(SEALED_NOTE_MAX_BYTES + 1), file.hash),
  ).toThrow('sealed_note_invalid');
});

test.each(['ciphertext', 'other recipient wrap', 'key commitment'] as const)(
  'rejects tampered %s even with the new hash',
  async (field) => {
    const file = await sealNote(note, drep, author);
    const wire = readSealedNote(file.bytes, file.hash);
    const flip = (hex: string) =>
      (hex.startsWith('0') ? '1' : '0') + hex.slice(1);
    if (field === 'ciphertext') wire.ciphertext = flip(wire.ciphertext);
    else if (field === 'key commitment')
      wire.keyCommitment = flip(wire.keyCommitment);
    else wire.recipients[1].wrappedKey = flip(wire.recipients[1].wrappedKey);
    const bytes = new TextEncoder().encode(JSON.stringify(wire));
    await expect(
      open({ bytes, hash: blake2bHex(bytes, undefined, 32) }, 'drep', drep),
    ).rejects.toThrow('sealed_note_authentication_failed');
  },
);

test('refuses invalid recipients and enforces the Unicode note limit', async () => {
  const large = '🌱'.repeat(5000);
  await expect(
    open(await sealNote(large, drep, author), 'author', author),
  ).resolves.toBe(large);
  await expect(sealNote(large + 'a', drep, author)).rejects.toThrow(
    'sealed_note_invalid_text',
  );
  await expect(sealNote('', drep, author)).rejects.toThrow(
    'sealed_note_invalid_text',
  );
  await expect(sealNote('\ud800', drep, author)).rejects.toThrow(
    'sealed_note_invalid_text',
  );
  await expect(sealNote(note, drep, drep)).rejects.toThrow(
    'sealed_note_invalid_recipients',
  );
  await expect(
    sealNote(note, { ...drep, publicKey: '0'.repeat(64) }, author),
  ).rejects.toThrow('sealed_note_invalid_recipients');
});

const rehash = (wire: object) => {
  const bytes = new TextEncoder().encode(JSON.stringify(wire));
  return { bytes, hash: blake2bHex(bytes, undefined, 32) };
};

test('commits to one content key and refuses files without the commitment', async () => {
  const file = await sealNote(note, drep, author);
  const { keyCommitment, ...legacy } = readSealedNote(file.bytes, file.hash);
  expect(keyCommitment).toMatch(/^[0-9a-f]{64}$/);
  const stripped = rehash(legacy);
  expect(() => readSealedNote(stripped.bytes, stripped.hash)).toThrow(
    'sealed_note_invalid',
  );
});

test('a low-order ephemeral key is a forged file; session errors stay actionable', async () => {
  const file = await sealNote(note, drep, author);
  const forged = rehash({
    ...readSealedNote(file.bytes, file.hash),
    ephemeralPublicKey: '0'.repeat(64),
  });
  await expect(open(forged, 'drep', drep)).rejects.toThrow(
    'sealed_note_authentication_failed',
  );
  const ended: NoteKey = {
    ...drep,
    sharedSecret: () => {
      throw new Error('note_key_session_ended');
    },
  };
  await expect(open(file, 'drep', ended)).rejects.toThrow(
    'note_key_session_ended',
  );
});

test('accepts an upper-case indexed anchor hash and refuses a rotated author key', async () => {
  const file = await sealNote(note, drep, author);
  await expect(
    openSealedNote(file.bytes, file.hash.toUpperCase(), 'drep', drep),
  ).resolves.toBe(note);
  await expect(sealNote(note, drep, { ...author, version: 2 })).rejects.toThrow(
    'sealed_note_invalid_recipients',
  );
});
