import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { expect, test, vi } from 'vitest';
import { TeamMembershipService } from './team-membership.service';

const key = C.PrivateKey.generate_ed25519().to_public().hash();
const drep = C.DRep.new_key_hash(key).to_bech32(true);
const session = {
  stakeKey: C.RewardAddress.new(0, C.Credential.from_keyhash(key))
    .to_address()
    .to_bech32(),
  sessionId: 'session',
};
const service = (getDRepInfo: ReturnType<typeof vi.fn>) =>
  new TeamMembershipService(
    {} as never,
    { getDRepInfo } as never,
    new ConfigService({ CARDANO_NETWORK: 'preview' }),
  );

test('reuses a DRep resolution and a not-found answer instead of reading the gateway on every team request', async () => {
  const getDRepInfo = vi.fn().mockResolvedValue({ retired: false });
  const teams = service(getDRepInfo);
  await teams.context(drep, session, false);
  await teams.context(drep, session, true);
  expect(getDRepInfo).toHaveBeenCalledTimes(1);

  const missing = vi.fn().mockRejectedValue(new HttpException('missing', 404));
  const unknown = service(missing);
  await expect(unknown.context(drep, session, false)).rejects.toMatchObject({
    status: 404,
  });
  await expect(unknown.context(drep, session, false)).rejects.toMatchObject({
    status: 404,
  });
  expect(missing).toHaveBeenCalledTimes(1);
});

test('retries after a gateway failure instead of caching it', async () => {
  const getDRepInfo = vi
    .fn()
    .mockRejectedValueOnce(new HttpException('down', 503))
    .mockResolvedValue({ retired: false });
  const teams = service(getDRepInfo);
  await expect(teams.context(drep, session, false)).rejects.toMatchObject({
    status: 503,
  });
  await expect(teams.context(drep, session, false)).resolves.toMatchObject({
    team: { credential: drep },
  });
  expect(getDRepInfo).toHaveBeenCalledTimes(2);
});
