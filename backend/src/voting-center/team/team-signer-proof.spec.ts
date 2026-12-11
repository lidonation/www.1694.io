import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import * as cbor from 'cbor';
import { expect, test } from 'vitest';
import { verifyTeamSignerProof } from './team-signer-proof';

const signer = C.PrivateKey.generate_ed25519();
const address = (key: C.PrivateKey) =>
  C.EnterpriseAddress.new(
    0,
    C.Credential.from_keyhash(key.to_public().hash()),
  ).to_address();
const message = '{"purpose":"team signer"}';

async function signData(key: C.PrivateKey, signedAddress = address(key)) {
  const header = await cbor.encodeAsync(
    new Map<string | number, unknown>([
      [1, -8],
      ['address', Buffer.from(signedAddress.to_bytes())],
    ]),
  );
  const payload = Buffer.from(message);
  const signature = key.sign(
    await cbor.encodeAsync(['Signature1', header, Buffer.alloc(0), payload]),
  );
  const coseKey = await cbor.encodeAsync(
    new Map<number, unknown>([
      [1, 1],
      [3, -8],
      [-1, 6],
      [-2, Buffer.from(key.to_public().as_bytes())],
    ]),
  );
  const cose = await cbor.encodeAsync([
    header,
    new Map(),
    payload,
    Buffer.from(signature.to_bytes()),
  ]);
  return { key: coseKey.toString('hex'), signature: cose.toString('hex') };
}

const input = {
  kind: 'payment',
  identifier: address(signer).to_bech32(),
} as const;

test('accepts a payment-key signData proof and returns the signer key hash', async () => {
  await expect(
    verifyTeamSignerProof(input, await signData(signer), message, 0),
  ).resolves.toBe(signer.to_public().hash().to_hex());
});

test('rejects another key, another signed address, another message or network', async () => {
  const other = C.PrivateKey.generate_ed25519();
  await expect(
    verifyTeamSignerProof(input, await signData(other), message, 0),
  ).rejects.toThrow('Wrong key');
  await expect(
    verifyTeamSignerProof(
      input,
      await signData(signer, address(other)),
      message,
      0,
    ),
  ).rejects.toThrow('Wrong address');
  await expect(
    verifyTeamSignerProof(input, await signData(signer), `${message} `, 0),
  ).rejects.toThrow('Invalid signature');
  await expect(
    verifyTeamSignerProof(input, await signData(signer), message, 1),
  ).rejects.toThrow('Wrong network');
});
