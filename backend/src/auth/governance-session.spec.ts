import { DRep, PrivateKey } from '@emurgo/cardano-serialization-lib-nodejs';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  GOVERNANCE_COOKIE,
  type GovernanceIdentity,
  type GovernanceLogin,
} from './governance-session.contract';
import { GovernanceSessionService } from './governance-session.service';

const drepId = DRep.new_key_hash(
  PrivateKey.from_normal_bytes(Buffer.alloc(32, 13)).to_public().hash(),
).to_bech32(true);
const drep: GovernanceIdentity = { role: 'drep', credential: drepId };
const delegator: GovernanceIdentity = {
  role: 'delegator',
  credential: 'stake_test1fixture',
};
const chain = { getStakeAddressInfo: vi.fn(), getDRepInfo: vi.fn() };
const signer = {
  verifyGovernanceChallenge: vi.fn((identity: GovernanceIdentity) =>
    Promise.resolve({ ...identity, networkId: 0 }),
  ),
  configuredNetworkId: () => 0,
};
const jwt = new JwtService({
  secret: 'test-only-secret',
  signOptions: { expiresIn: '1d' },
});
const service = new GovernanceSessionService(
  jwt,
  chain as never,
  signer as never,
);
const proof = (identity: GovernanceIdentity): GovernanceLogin => ({
  ...identity,
  challengeId: 'fixture',
  signature: '84',
  signatureKey: 'a4',
});
const request = (token: string) =>
  ({ headers: { cookie: `${GOVERNANCE_COOKIE}=${token}` } }) as Request;
beforeEach(() => {
  vi.clearAllMocks();
  chain.getDRepInfo.mockResolvedValue({ retired: false });
  chain.getStakeAddressInfo.mockResolvedValue({ drep_id: drepId });
});

it('keeps DRep and delegator proofs independent and refuses the other role', async () => {
  const drepLogin = await service.login(proof(drep));
  expect(chain.getStakeAddressInfo).not.toHaveBeenCalled();
  await expect(
    service.require(request(drepLogin.token), 'delegator'),
  ).rejects.toMatchObject({ response: { code: 'wrong_governance_role' } });
  await expect(
    service.require(request(drepLogin.token), 'drep'),
  ).resolves.toMatchObject(drep);
  const delegatorLogin = await service.login(proof(delegator));
  await expect(
    service.require(request(delegatorLogin.token), 'drep'),
  ).rejects.toMatchObject({ response: { code: 'wrong_governance_role' } });
  await expect(
    service.require(request(delegatorLogin.token), 'delegator'),
  ).resolves.toMatchObject({ ...delegator, delegatedTo: drepId });
});

it.each([
  [null, 'not_delegated'],
  ['drep_always_abstain', 'always_abstain'],
  ['drep_always_no_confidence', 'always_no_confidence'],
])('refuses delegation %s with %s', async (value, code) => {
  chain.getStakeAddressInfo.mockResolvedValue({ drep_id: value });
  await expect(service.login(proof(delegator))).rejects.toMatchObject({
    response: { code },
  });
  expect(chain.getDRepInfo).not.toHaveBeenCalled();
});

it('re-checks a delegator session when the DRep retires', async () => {
  const login = await service.login(proof(delegator));
  chain.getDRepInfo.mockResolvedValue({ retired: true });
  await expect(
    service.require(request(login.token), 'delegator'),
  ).rejects.toMatchObject({ response: { code: 'drep_retired' } });
});

it('fails closed on unavailable ledger data and ordinary account tokens', async () => {
  chain.getStakeAddressInfo.mockResolvedValue({});
  await expect(service.login(proof(delegator))).rejects.toMatchObject({
    response: { code: 'chain_unavailable' },
  });
  await expect(
    service.require(
      request(jwt.sign({ ...drep, networkId: 0 }, { expiresIn: '1h' })),
    ),
  ).rejects.toMatchObject({
    response: { code: 'governance_sign_in_required' },
  });
});

it('refuses a missing, repeated or malformed role cookie', async () => {
  const { token } = await service.login(proof(drep));
  for (const cookie of [
    '',
    `${GOVERNANCE_COOKIE}=`,
    `${GOVERNANCE_COOKIE}=%E0%A4%A`,
    `${GOVERNANCE_COOKIE}=${token}; ${GOVERNANCE_COOKIE}=${token}`,
  ]) {
    await expect(
      service.require({ headers: { cookie } } as Request),
    ).rejects.toMatchObject({
      response: { code: 'governance_sign_in_required' },
    });
  }
  await expect(service.require(request(token))).resolves.toMatchObject(drep);
});
