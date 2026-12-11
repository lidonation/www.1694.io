import { DRep, PrivateKey } from '@emurgo/cardano-serialization-lib-nodejs';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { expect, test, vi } from 'vitest';
import { GOVERNANCE_COOKIE } from '../auth/governance-session.contract';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { DrepQueueController } from './drep-queue.controller';
import type { DrepQueueService } from './drep-queue.service';

const drepId = DRep.new_key_hash(
  PrivateKey.from_normal_bytes(Buffer.alloc(32, 7)).to_public().hash(),
).to_bech32(true);
const sessions = new GovernanceSessionService(
  new JwtService({ secret: 'test-only-secret' }),
  {
    getDRepInfo: () => Promise.resolve({ retired: false }),
    getStakeAddressInfo: () => Promise.resolve({ drep_id: drepId }),
  } as never,
  {
    verifyGovernanceChallenge: (identity: object) =>
      Promise.resolve({ ...identity, networkId: 0 }),
    configuredNetworkId: () => 0,
  } as never,
  { query: () => Promise.resolve([]) } as never,
);
const queue = {
  queue: vi.fn(() => Promise.resolve('queue')),
  review: vi.fn(() => Promise.resolve('review')),
};
const controller = new DrepQueueController(
  sessions,
  queue as unknown as DrepQueueService,
);
const action = `${'a'.repeat(64)}#0`;
const signedIn = async (role: 'drep' | 'delegator', credential: string) => {
  const { token } = await sessions.login({
    role,
    credential,
    challengeId: 'fixture',
    signature: '84',
    signatureKey: 'a4',
  });
  return { headers: { cookie: `${GOVERNANCE_COOKIE}=${token}` } } as Request;
};

test('a DRep session reads its own queue and reviews', async () => {
  const request = await signedIn('drep', drepId);
  await expect(controller.read(request)).resolves.toBe('queue');
  await expect(controller.review(action, request)).resolves.toBe('review');
  expect(queue.queue).toHaveBeenCalledWith(drepId);
  expect(queue.review).toHaveBeenCalledWith(drepId, action);
});

test('a delegator session and no session are refused before anything is read', async () => {
  queue.queue.mockClear();
  queue.review.mockClear();
  const delegator = await signedIn('delegator', 'stake_test1fixture');
  await expect(controller.read(delegator)).rejects.toMatchObject({
    status: 403,
    response: { code: 'wrong_governance_role' },
  });
  await expect(controller.review(action, delegator)).rejects.toMatchObject({
    status: 403,
  });
  await expect(
    controller.read({ headers: {} } as Request),
  ).rejects.toMatchObject({
    status: 401,
    response: { code: 'governance_sign_in_required' },
  });
  expect(queue.queue).not.toHaveBeenCalled();
  expect(queue.review).not.toHaveBeenCalled();
});
