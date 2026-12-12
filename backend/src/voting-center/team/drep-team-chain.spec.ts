import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException } from '@nestjs/common';
import { expect, test, vi } from 'vitest';
import { resolveDrepTeam } from './drep-team-chain';

const signers = ['11', '22', '33'].map((byte) => byte.repeat(28));
const children = C.NativeScripts.new();
for (const key of signers)
  children.add(
    C.NativeScript.new_script_pubkey(
      C.ScriptPubkey.new(C.Ed25519KeyHash.from_hex(key)),
    ),
  );
const native = C.NativeScript.new_script_n_of_k(C.ScriptNOfK.new(2, children));
const credential = C.DRep.new_script_hash(native.hash()).to_bech32(true);
const chain = () => ({
  getDRepInfo: vi.fn().mockResolvedValue({ retired: false }),
  getScript: vi.fn().mockResolvedValue({ type: 'timelock' }),
  getNativeScript: vi.fn().mockResolvedValue({
    json: {
      type: 'atLeast',
      required: 2,
      scripts: signers.map((keyHash) => ({ type: 'sig', keyHash })),
    },
  }),
});

test('canonicalises the credential and resolves the actual registered script and signer keys', async () => {
  const gateway = chain();
  expect(await resolveDrepTeam(gateway, credential)).toEqual({
    credential,
    kind: 'native',
    retired: false,
    script: native.to_hex(),
    signerKeyHashes: signers,
  });
  expect(gateway.getDRepInfo).toHaveBeenCalledWith(credential);
  expect(gateway.getNativeScript).toHaveBeenCalledWith(native.hash().to_hex());
});

test('rejects a gateway script with a different hash, even if it is valid JSON', async () => {
  const gateway = chain();
  gateway.getNativeScript.mockResolvedValue({
    json: { type: 'sig', keyHash: signers[0] },
  });
  await expect(resolveDrepTeam(gateway, credential)).rejects.toMatchObject({
    status: 503,
  });
});

test('distinguishes a retired key DRep, Plutus without asserted keys, and a missing registration', async () => {
  const gateway = chain();
  const keyDrep = C.DRep.new_key_hash(
    C.Ed25519KeyHash.from_hex(signers[0]),
  ).to_bech32(true);
  gateway.getDRepInfo.mockResolvedValueOnce({ retired: true });
  expect(await resolveDrepTeam(gateway, keyDrep)).toEqual({
    credential: keyDrep,
    kind: 'key',
    retired: true,
    signerKeyHashes: [signers[0]],
  });
  expect(gateway.getScript).not.toHaveBeenCalled();
  gateway.getScript.mockResolvedValueOnce({ type: 'plutusV3' });
  expect(await resolveDrepTeam(gateway, credential)).toEqual({
    credential,
    kind: 'plutus',
    retired: false,
    language: 'plutusV3',
  });
  gateway.getDRepInfo.mockRejectedValueOnce(new HttpException('missing', 404));
  await expect(resolveDrepTeam(gateway, credential)).rejects.toMatchObject({
    status: 404,
  });
});
