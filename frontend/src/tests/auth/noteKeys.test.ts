// @vitest-environment node

import { ed25519 } from '@noble/curves/ed25519';
import { bech32 } from 'bech32';
import { blake2b } from 'blakejs';
import { encode } from 'cbor2';
import { expect, test, vi } from 'vitest';
import {
  createNoteKeySession,
  noteKeyMessage,
  checkNoteKeyDeterminism,
} from '@/auth/noteKeys';
import type { CardanoApiWallet } from '@/models/wallet';

const seed = new Uint8Array(32).fill(42);
const publicKey = ed25519.getPublicKey(seed);
const hash = blake2b(publicKey, undefined, 28);
const address = (prefix: number) => Buffer.from([prefix, ...hash]);
const stake = address(0xe0);
const drep = bech32.encode('drep', bech32.toWords(hash));
const delegator = {
  role: 'delegator',
  credential: bech32.encode('stake_test', bech32.toWords(stake)),
} as const;
const representative = { role: 'drep', credential: drep } as const;
const makeSign = (protectedAddress: Uint8Array) =>
  vi.fn(async (_address: string, data: string) => {
    const header = encode(
      new Map<number | string, unknown>([
        [1, -8],
        ['address', Uint8Array.from(protectedAddress)],
      ]),
    );
    const payload = Uint8Array.from(Buffer.from(data, 'hex'));
    const signature = ed25519.sign(
      encode(['Signature1', header, new Uint8Array(), payload]),
      seed,
    );
    return {
      signature: Buffer.from(
        encode([header, new Map([['hashed', false]]), payload, signature]),
      ).toString('hex'),
      key: Buffer.from(
        encode(
          new Map<number, unknown>([
            [1, 1],
            [3, -8],
            [-1, 6],
            [-2, publicKey],
          ]),
        ),
      ).toString('hex'),
    };
  });
function fixture() {
  const signData = makeSign(stake);
  const signDrep = makeSign(hash);
  const wallet = {
    getNetworkId: vi.fn(async () => 0),
    getRewardAddresses: vi.fn(async () => [stake.toString('hex')]),
    signData,
    cip95: {
      signData: signDrep,
      getPubDRepKey: async () => Buffer.from(publicKey).toString('hex'),
    },
  } as unknown as CardanoApiWallet;
  return { wallet, signData, signDrep };
}

test('matches the designed stake message and restores a stable key with one wallet prompt per session', async () => {
  const { wallet, signData } = fixture();
  const session = createNoteKeySession(wallet, 'preview', delegator);
  expect(noteKeyMessage('preview', delegator, 1)).toBe(
    `1694.io note key, version 1\nNetwork: preview\nStake: ${delegator.credential}\nSign this only on 1694.io.`,
  );
  const key = await session.unlock(1);
  expect(await session.unlock(1)).toBe(key);
  expect(signData).toHaveBeenCalledTimes(1);
  expect(key.publicKey).toBe(
    'f8ce18d9523a51d0a15673470e4af8c8feafa1fbd893dcd345ba11d0b18ac61f',
  );
  session.clear();
  expect(() => key.sharedSecret(key.publicKey)).toThrow(
    'note_key_session_ended',
  );
  expect(
    (await createNoteKeySession(wallet, 'preview', delegator).unlock(1))
      .publicKey,
  ).toBe(key.publicKey);
});

test('DRep rotation keeps v1 available and separates role and network domains', async () => {
  const { wallet, signDrep } = fixture();
  const session = createNoteKeySession(wallet, 'preview', representative);
  const v1 = await session.unlock(1);
  const v2 = await session.unlock(2);
  const preprod = await createNoteKeySession(
    wallet,
    'preprod',
    representative,
  ).unlock(1);
  const stakeKey = await createNoteKeySession(
    wallet,
    'preview',
    delegator,
  ).unlock(1);
  expect(
    new Set([v1.publicKey, v2.publicKey, preprod.publicKey, stakeKey.publicKey])
      .size,
  ).toBe(4);
  expect(await session.unlock(1)).toBe(v1);
  expect(v1.sharedSecret(v2.publicKey)).toEqual(v2.sharedSecret(v1.publicKey));
  expect(signDrep).toHaveBeenCalledTimes(3);
  expect(signDrep.mock.calls[0]?.[0]).toBe(Buffer.from(hash).toString('hex'));
});

test('does not expose wallet errors or cache a declined or changed account', async () => {
  const { wallet, signData } = fixture();
  const session = createNoteKeySession(wallet, 'preview', delegator);
  signData.mockRejectedValueOnce({ code: 3, info: 'sensitive wallet detail' });
  await expect(session.unlock(1)).rejects.toThrow('note_key_declined');
  const key = await session.unlock(1);
  vi.mocked(wallet.getRewardAddresses).mockResolvedValueOnce([]);
  await expect(session.unlock(1)).rejects.toThrow('note_key_account_changed');
  expect(() => key.sharedSecret(key.publicKey)).toThrow(
    'note_key_session_ended',
  );
});

test('certification refuses valid signatures that vary with the protected header', async () => {
  const { wallet, signDrep } = fixture();
  await expect(
    checkNoteKeyDeterminism(wallet, 'preview', representative, 1),
  ).resolves.toBeUndefined();
  signDrep
    .mockImplementationOnce(makeSign(hash))
    .mockImplementationOnce(makeSign(address(0x22)));
  await expect(
    checkNoteKeyDeterminism(wallet, 'preview', representative, 1),
  ).rejects.toThrow('note_key_nondeterministic');
});

test('refuses signatures for another message even if they came from the expected signer', async () => {
  const { wallet, signData } = fixture();
  signData.mockImplementationOnce((target) => makeSign(stake)(target, '00'));
  await expect(
    createNoteKeySession(wallet, 'preview', delegator).unlock(1),
  ).rejects.toThrow('note_key_unsupported');
});

test('refuses malformed credentials and unsupported versions with note-key codes', async () => {
  const { wallet, signData } = fixture();
  expect(() =>
    createNoteKeySession(wallet, 'preview', {
      role: 'delegator',
      credential: 'stake_test1notbech32',
    }),
  ).toThrow('note_key_invalid_credential');
  await expect(
    checkNoteKeyDeterminism(wallet, 'preview', delegator, 2),
  ).rejects.toThrow('note_key_invalid_version');
  expect(signData).not.toHaveBeenCalled();
});
