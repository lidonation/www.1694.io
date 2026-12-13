import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { bech32 } from 'bech32';
import { expect, test, vi } from 'vitest';
import { resolveCommitteeTeam } from './committee-team-chain';
const cold = bech32.encode(
  'cc_cold',
  bech32.toWords(Buffer.from('12' + '11'.repeat(28), 'hex')),
  128,
);
const script = C.NativeScript.new_script_pubkey(
  C.ScriptPubkey.new(C.Ed25519KeyHash.from_hex('22'.repeat(28))),
);
const hot = bech32.encode(
  'cc_hot',
  bech32.toWords(Buffer.from('03' + script.hash().to_hex(), 'hex')),
  128,
);
const seat = {
  cold_id: cold,
  cold_has_script: false,
  hot_id: hot,
  hot_has_script: true,
  expiration_epoch: 12,
  status: 'authorized',
};
const gateway = (member = seat, freshness = 'current') => ({
  readGatewayGovernance: vi.fn().mockImplementation((path: string) =>
    Promise.resolve({
      epoch: 10,
      freshness,
      data:
        path === 'tip'
          ? { network: 'preview' }
          : { epoch: 10, no_confidence: false, members: [member] },
    }),
  ),
  getScript: vi.fn().mockResolvedValue({ type: 'timelock' }),
  getNativeScript: vi
    .fn()
    .mockResolvedValue({ json: { type: 'sig', keyHash: '22'.repeat(28) } }),
});
test('resolves a cold team to its freshly authorized native hot script on each request', async () => {
  const chain = gateway();
  const found = await resolveCommitteeTeam(chain, cold, 'preview');
  expect(found).toMatchObject({
    credential: cold,
    voterCredential: hot,
    kind: 'native',
    script: script.to_hex(),
    retired: false,
  });
  await resolveCommitteeTeam(chain, cold, 'preview');
  expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(4);
});
test.each([
  ['resigned', 'resigned'],
  ['expired', 'term-expired'],
  ['not_authorized', 'no-hot-credential'],
])('denies %s without losing cold identity', async (status, reason) => {
  const result = await resolveCommitteeTeam(
    gateway({ ...seat, status }),
    cold,
    'preview',
  );
  expect(result).toMatchObject({ credential: cold, retired: true, reason });
});
test('fails closed on network mismatch and malformed cold credentials', async () => {
  await expect(
    resolveCommitteeTeam(gateway(), cold, 'preprod'),
  ).rejects.toMatchObject({ status: 503 });
  await expect(
    resolveCommitteeTeam(gateway(), hot, 'preview'),
  ).rejects.toMatchObject({ status: 400 });
});
test('fails closed while the gateway tip is stale: a resignation or key rotation may be missing', async () => {
  const chain = gateway(seat, 'stale');
  await expect(
    resolveCommitteeTeam(chain, cold, 'preview'),
  ).rejects.toMatchObject({ status: 503 });
  expect(chain.getScript).not.toHaveBeenCalled();
});
