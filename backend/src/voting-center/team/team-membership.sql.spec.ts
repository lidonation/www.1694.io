import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { ConfigService } from '@nestjs/config';
import * as cbor from 'cbor';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { VotingCenterTeams1797000100000 } from '../../migrations/1797000100000-VotingCenterTeams';
import { VotingCenterTeamMembership1797000200000 } from '../../migrations/1797000200000-VotingCenterTeamMembership';
import { TeamMembershipService } from './team-membership.service';
import { verifyTeamSignerProof } from './team-signer-proof';

const url = process.env.TEAM_TEST_DB_URL;
const schema = `membership_${randomUUID().replaceAll('-', '')}`;
const stake = (key = C.PrivateKey.generate_ed25519()) =>
  C.RewardAddress.new(
    0,
    C.Credential.from_keyhash(key.to_public().hash()),
  ).to_address();
const owner = { stakeKey: stake().to_bech32(), sessionId: 'owner-session' };
const invitee = { stakeKey: stake().to_bech32(), sessionId: 'invitee-session' };
const outsider = {
  stakeKey: stake().to_bech32(),
  sessionId: 'outsider-session',
};
const signer = C.PrivateKey.generate_ed25519();
const paymentAddress = C.EnterpriseAddress.new(
  0,
  C.Credential.from_keyhash(signer.to_public().hash()),
).to_address();
const drep = C.DRep.new_key_hash(signer.to_public().hash()).to_bech32(true);
let admin: DataSource, db: DataSource, teams: TeamMembershipService;

beforeAll(async () => {
  if (!url) return;
  admin = await new DataSource({ type: 'postgres', url }).initialize();
  await admin.query(`CREATE SCHEMA ${schema}`);
  db = await new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  }).initialize();
  const runner = db.createQueryRunner();
  try {
    await new VotingCenterTeams1797000100000().up(runner);
    await new VotingCenterTeamMembership1797000200000().up(runner);
  } finally {
    await runner.release();
  }
  teams = new TeamMembershipService(
    db,
    { getDRepInfo: () => Promise.resolve({ retired: false }) } as never,
    new ConfigService({ CARDANO_NETWORK: 'preview' }),
  );
});
afterAll(async () => {
  if (db?.isInitialized) await db.destroy();
  if (admin?.isInitialized) {
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.destroy();
  }
});

async function proof(id: string, dataHex: string, key = signer) {
  const header = await cbor.encodeAsync(
    new Map<string | number, unknown>([
      [1, -8],
      ['address', Buffer.from(paymentAddress.to_bytes())],
    ]),
  );
  const payload = Buffer.from(dataHex, 'hex');
  const signature = key.sign(
    await cbor.encodeAsync(['Signature1', header, Buffer.alloc(0), payload]),
  );
  const keyBytes = await cbor.encodeAsync(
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
  return { id, key: keyBytes.toString('hex'), signature: cose.toString('hex') };
}

test.skipIf(!url)(
  'bootstraps once with an authentic payment key then accepts only valid invites for the bound wallet',
  async () => {
    const input = {
      kind: 'payment',
      identifier: paymentAddress.to_bech32(),
    } as const;
    const challenge = await teams.challenge(drep, owner, input);
    expect(await teams.challenge(drep, owner, input)).toEqual(challenge);
    const signed = await proof(challenge.id, challenge.dataHex);
    await expect(
      verifyTeamSignerProof(
        input,
        signed,
        Buffer.from(challenge.dataHex, 'hex').toString(),
        0,
      ),
    ).resolves.toBe(signer.to_public().hash().to_hex());
    await expect(
      teams.join(drep, { ...owner, sessionId: 'different' }, signed),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      teams.join(
        drep,
        owner,
        await proof(
          challenge.id,
          challenge.dataHex,
          C.PrivateKey.generate_ed25519(),
        ),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(teams.join(drep, owner, signed)).resolves.toMatchObject({
      keyHash: signer.to_public().hash().to_hex(),
    });
    await expect(teams.join(drep, owner, signed)).rejects.toMatchObject({
      status: 401,
    });
    const second = await teams.challenge(drep, outsider, input);
    await expect(
      teams.join(drep, outsider, await proof(second.id, second.dataHex)),
    ).rejects.toMatchObject({ status: 409 });
    const invitation = {
      stakeAddress: invitee.stakeKey,
      roles: ['drafter', 'approver'],
    } as const;
    const body = { ...invitation, roles: [...invitation.roles] };
    await expect(teams.invite(drep, outsider, body)).rejects.toMatchObject({
      status: 403,
    });
    const { id, expiresAt } = await teams.invite(drep, owner, body);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 13.99 * 86400_000);
    await expect(teams.accept(drep, outsider, id)).rejects.toMatchObject({
      status: 410,
    });
    await expect(teams.accept(drep, invitee, id)).resolves.toEqual({
      credential: drep,
    });
    await expect(teams.accept(drep, invitee, id)).rejects.toMatchObject({
      status: 410,
    });
    const replaced = await teams.invite(drep, owner, body);
    const expired = await teams.invite(drep, owner, body);
    await expect(
      teams.accept(drep, invitee, replaced.id),
    ).rejects.toMatchObject({ status: 410 });
    await db.query(
      `UPDATE voting_center_team_invitation SET expires_at=clock_timestamp() WHERE id=$1`,
      [expired.id],
    );
    await expect(teams.accept(drep, invitee, expired.id)).rejects.toMatchObject(
      { status: 410 },
    );
    await teams.invite(drep, owner, {
      stakeAddress: outsider.stakeKey,
      roles: ['drafter'],
    });
    const [{ pending }] = await db.query<{ pending: number }[]>(
      `SELECT count(*)::int AS pending FROM voting_center_team_invitation WHERE accepted_at IS NULL`,
    );
    expect(pending).toBe(1);
  },
);
