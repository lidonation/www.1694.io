import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { claimSigner } from './fixtures/claim-proof';
import type { ClaimChallenge } from '../src/drep/claim.contract';

describe('DRep claims through the whole app, real cookie guards, SQL and key proofs', () => {
  let app: INestApplication, db: DataSource, jwt: JwtService;
  const stakes: string[] = [];
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.init();
    db = module.get(DataSource);
    jwt = module.get(JwtService);
  }, 60000);
  afterAll(async () => {
    if (db && stakes.length) {
      await db.query(
        'DELETE FROM drep_site_event WHERE actor_stake_key=ANY($1::text[])',
        [stakes],
      );
      await db.query(
        'DELETE FROM drep WHERE id IN (SELECT "drepId" FROM signature WHERE "stakeKey"=ANY($1::text[]))',
        [stakes],
      );
      await db.query('DELETE FROM signature WHERE "stakeKey"=ANY($1::text[])', [
        stakes,
      ]);
      await db.query(
        'DELETE FROM claim_challenge WHERE stake_key=ANY($1::text[])',
        [stakes],
      );
    }
    await app?.close();
  });
  const http = () => request(app.getHttpServer());
  const session = async () => {
    const stake = `isolated-claim-${randomUUID()}`;
    stakes.push(stake);
    const [signature]: { id: number }[] = await db.query(
      'INSERT INTO signature("stakeKey") VALUES($1) RETURNING id',
      [stake],
    );
    return {
      stake,
      cookie: `${SESSION_COOKIE}=${jwt.sign({ sub: signature.id, stakeKey: stake, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true, jti: randomUUID() })}`,
    };
  };
  const challenge = async (
    cookie: string,
    drepId: string,
  ): Promise<ClaimChallenge> => {
    const r = await http()
      .post('/dreps/claim-challenge')
      .set('Cookie', cookie)
      .send({ drepId })
      .expect(201);
    expect(r.headers['cache-control']).toBe('private, no-store');
    return r.body as ClaimChallenge;
  };
  it('refuses signed-out challenge and claim without a profile write', async () => {
    await http()
      .post('/dreps/claim-challenge')
      .send({ drepId: claimSigner(71).drep })
      .expect(401);
    await http().post('/dreps/new').send({}).expect(401);
  });
  it.each(['message', 'transaction'] as const)(
    'commits one valid %s claim and one event; refuses replay',
    async (kind) => {
      const signer = claimSigner(kind === 'message' ? 72 : 73);
      const s = await session();
      const c = await challenge(s.cookie, signer.drep);
      const proof =
        kind === 'message'
          ? await signer.signedMessage(c.message, c.challengeId)
          : signer.signedBody(c.message.replace('1694.io claim:', ''), {
              challengeId: c.challengeId,
            });
      const body = { drep_bech32: signer.drep, claimProof: proof };
      const result = await http()
        .post('/dreps/new')
        .set('Cookie', s.cookie)
        .send(body)
        .expect(201);
      expect(result.body.insertedDrep.identifiers).toHaveLength(1);
      await http()
        .post('/dreps/new')
        .set('Cookie', s.cookie)
        .send(body)
        .expect(400);
      expect(
        await db.query(
          'SELECT event_type FROM drep_site_event WHERE actor_stake_key=$1',
          [s.stake],
        ),
      ).toEqual([{ event_type: 'profile_claim' }]);
    },
  );
  it('rejects a static signature and a different session, writing no claimed profile', async () => {
    const signer = claimSigner(74),
      s = await session(),
      other = await session();
    const c = await challenge(s.cookie, signer.drep);
    const valid = await signer.signedMessage(c.message, c.challengeId);
    await http()
      .post('/dreps/new')
      .set('Cookie', other.cookie)
      .send({ drep_bech32: signer.drep, claimProof: valid })
      .expect(400);
    const staticProof = await signer.signedMessage(
      'Verify DRep',
      c.challengeId,
    );
    await http()
      .post('/dreps/new')
      .set('Cookie', s.cookie)
      .send({ drep_bech32: signer.drep, claimProof: staticProof })
      .expect(400);
    expect(
      await db.query(
        'SELECT id FROM drep_site_event WHERE actor_stake_key=ANY($1::text[])',
        [[s.stake, other.stake]],
      ),
    ).toEqual([]);
  });
  it('rejects an expired challenge and malformed bodies without hiding failed tests', async () => {
    const signer = claimSigner(75),
      s = await session();
    const c = await challenge(s.cookie, signer.drep);
    await db.query(
      "UPDATE claim_challenge SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [c.challengeId],
    );
    await http()
      .post('/dreps/new')
      .set('Cookie', s.cookie)
      .send({
        drep_bech32: signer.drep,
        claimProof: await signer.signedMessage(c.message, c.challengeId),
      })
      .expect(400);
    await http()
      .post('/dreps/new')
      .set('Cookie', s.cookie)
      .send({ drep_bech32: signer.drep })
      .expect(400);
    expect(
      await db.query(
        'SELECT id FROM drep_site_event WHERE actor_stake_key=$1',
        [s.stake],
      ),
    ).toEqual([]);
  });
});
