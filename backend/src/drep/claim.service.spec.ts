import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { AddSiteEventHistory1795991400000 } from '../migrations/1795991400000-AddSiteEventHistory';
import { ClaimChallenge1795710000000 } from '../migrations/1795710000000-ClaimChallenge';
import { claimSigner } from '../../test/fixtures/claim-proof';
import { ClaimService } from './claim.service';
import type { ClaimChallenge } from './claim.contract';

const owner = claimSigner(7);
const stranger = claimSigner(9);
const nonceOf = (challenge: ClaimChallenge) =>
  challenge.message.replace('1694.io claim:', '');
const testDatabaseUrl = () =>
  process.env.TIMELINE_TEST_DATABASE_URL ??
  process.env.METRICS_TEST_DATABASE_URL ??
  process.env.QUOTA_TEST_DB_URL;

// Isolated schema, not production credentials. Mandatory like existing SQL suites.
describe('ClaimService (PostgreSQL)', () => {
  const schema = `claim_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource;
  let claims: ClaimService;

  const proved = async (
    stakeKey = 'stake_owner',
    signer = owner,
    kind: 'transaction' | 'message' = 'transaction',
  ) => {
    const challenge = await claims.issue(stakeKey, owner.drep);
    return kind === 'message'
      ? signer.signedMessage(challenge.message, challenge.challengeId)
      : signer.signedBody(nonceOf(challenge), {
          challengeId: challenge.challengeId,
        });
  };
  const claim = (
    proof: Awaited<ReturnType<typeof proved>>,
    stakeKey = 'stake_owner',
    extra: Record<string, string> = {},
  ) =>
    claims.claim(stakeKey, {
      drep_bech32: owner.drep,
      claimProof: proof,
      ...extra,
    });
  const count = async (table: string) => {
    const [{ n }] = await db.query<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM ${table}`,
    );
    return n;
  };

  beforeAll(async () => {
    if (!testDatabaseUrl()) throw new Error('Set TIMELINE_TEST_DATABASE_URL');
    db = await new DataSource({
      type: 'postgres',
      url: testDatabaseUrl(),
      extra: { max: 1 },
    }).initialize();
    await db.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema};
      CREATE TABLE drep (id serial PRIMARY KEY,"createdAt" timestamptz DEFAULT now(),"updatedAt" timestamptz DEFAULT now(),"deletedAt" timestamptz);
      CREATE TABLE signature (id serial PRIMARY KEY,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text,"signatureKey" text,signature text,type text,"lastSignedIn" timestamptz);
      CREATE TABLE dreps (drep_id text PRIMARY KEY);`);
    const runner = { query: (sql: string) => db.query(sql) } as QueryRunner;
    await new AddSiteEventHistory1795991400000().up(runner);
    await new ClaimChallenge1795710000000().up(runner);
    claims = new ClaimService(db);
  });
  beforeEach(async () => {
    await db.query(
      'TRUNCATE drep,signature,dreps,drep_site_event,claim_challenge RESTART IDENTITY',
    );
  });
  afterAll(async () => {
    if (db?.isInitialized) {
      await db.query(`DROP SCHEMA ${schema} CASCADE`);
      await db.destroy();
    }
  });

  it('binds a challenge to the session claimant and the canonical DRep', async () => {
    const challenge = await claims.issue('stake_owner', owner.drep);
    expect(challenge).toMatchObject({
      drepId: owner.drep,
      message: expect.stringMatching(/^1694\.io claim:[0-9a-f]{64}$/),
    });
    expect(
      await db.query('SELECT stake_key,drep_id FROM claim_challenge'),
    ).toEqual([{ stake_key: 'stake_owner', drep_id: owner.drep }]);
    await expect(claims.issue('', owner.drep)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it.each(['transaction', 'message'] as const)(
    'a valid %s proof for the session DRep claims it once and records one profile_claim event',
    async (kind) => {
      const result = await claim(await proved('stake_owner', owner, kind));
      expect(result).toMatchObject({ profileId: 1, created: true });
      expect(
        await db.query(
          'SELECT "stakeKey","voterId",drep_bech32,"signatureKey" FROM signature',
        ),
      ).toEqual([
        {
          stakeKey: 'stake_owner',
          voterId: owner.drep,
          drep_bech32: owner.drep,
          signatureKey: expect.any(String),
        },
      ]);
      expect(
        await db.query(
          'SELECT event_type,actor_stake_key FROM drep_site_event',
        ),
      ).toEqual([
        { event_type: 'profile_claim', actor_stake_key: 'stake_owner' },
      ]);
      expect(await count('claim_challenge')).toBe(0);
    },
  );

  it('links both verified identities without another signature, once', async () => {
    await expect(claims.sessionClaimStatus(owner.drep)).resolves.toEqual({
      drepId: owner.drep,
      claimed: false,
    });
    await expect(
      claims.claimWithSession('stake_owner', owner.drep, stranger.drep),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      claims.claimWithSession('', owner.drep, owner.drep),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(await count('drep')).toBe(0);
    const link = { id: 1, drepId: owner.drep, stakeKey: 'stake_owner' };
    await expect(
      claims.claimWithSession('stake_owner', owner.drep, owner.drep),
    ).resolves.toMatchObject({ created: true });
    await expect(
      claims.claimWithSession('stake_owner', owner.drep, owner.drep),
    ).resolves.toMatchObject({ created: false });
    await expect(
      claims.claimWithSession('stake_other', owner.drep, owner.drep),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      claims.claimWithSession('stake_owner', stranger.drep, stranger.drep),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      claims.linkedAccount({ role: 'drep', credential: owner.drep }),
    ).resolves.toEqual(link);
    await expect(
      claims.linkedAccount({ role: 'stakeholder', credential: 'stake_owner' }),
    ).resolves.toEqual(link);
    await expect(claims.sessionClaimStatus(owner.drep)).resolves.toEqual({
      drepId: owner.drep,
      claimed: true,
    });
    expect(await count('drep_site_event')).toBe(1);
    expect(await count('signature')).toBe(1);
    expect(await count('claim_challenge')).toBe(0);
  });

  it('a reused challenge is rejected and writes nothing more', async () => {
    const proof = await proved();
    await claim(proof);
    await expect(claim(proof)).rejects.toBeInstanceOf(BadRequestException);
    expect(await count('drep_site_event')).toBe(1);
    expect(await count('signature')).toBe(1);
  });

  it('an expired challenge is rejected', async () => {
    const proof = await proved();
    await db.query(
      "UPDATE claim_challenge SET expires_at = now() - interval '1 second'",
    );
    await expect(claim(proof)).rejects.toThrow(/expired or is unavailable/);
    expect(await count('drep')).toBe(0);
  });

  it('a body stake_addr that differs from the session is rejected before any write', async () => {
    const proof = await proved();
    await expect(
      claim(proof, 'stake_owner', { stake_addr: 'stake_victim' }),
    ).rejects.toThrow(/does not match the session/);
    expect(await count('drep')).toBe(0);
    expect(await count('claim_challenge')).toBe(1);
  });

  it('fabricated signature strings are rejected and leave the challenge for a real retry', async () => {
    const proof = await proved();
    await expect(
      claim({ ...proof, key: 'a4010103272006', signature: '845846a201' }),
    ).rejects.toThrow(/does not match the DRep claim/);
    expect(await count('drep')).toBe(0);
    expect(await count('signature')).toBe(0);
    await expect(claim(proof)).resolves.toMatchObject({ created: true });
  });

  it('a challenge issued to another session cannot be redeemed', async () => {
    const proof = await proved('stake_owner');
    await expect(claim(proof, 'stake_intruder')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(await count('drep')).toBe(0);
  });

  it('a key that does not control the DRep cannot claim it', async () => {
    await expect(
      claim(await proved('stake_owner', stranger)),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await count('drep')).toBe(0);
  });

  it('records the proved DRep as controller whatever voter_id the body names', async () => {
    await claims.claim('stake_owner', {
      drep_bech32: owner.drep,
      claimProof: await proved(),
      voter_id: stranger.drep,
    } as never);
    expect(await db.query('SELECT "voterId" FROM signature')).toEqual([
      { voterId: owner.drep },
    ]);
  });

  it('a second wallet cannot take over a claimed DRep, even with a previously issued proof', async () => {
    const second = await proved('stake_second');
    await claim(await proved('stake_owner'));
    await expect(
      claims.issue('stake_second', owner.drep),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(claim(second, 'stake_second')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(await count('drep_site_event')).toBe(1);
    expect(await db.query('SELECT DISTINCT "stakeKey" FROM signature')).toEqual(
      [{ stakeKey: 'stake_owner' }],
    );
  });

  it('verify checks the proof without spending the challenge', async () => {
    const proof = await proved();
    await expect(
      claims.verify('stake_owner', owner.drep, proof),
    ).resolves.toEqual({ publicKeyMatch: true });
    await expect(
      claims.verify('stake_owner', owner.drep, {
        ...proof,
        signature: '00'.repeat(64),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await count('claim_challenge')).toBe(1);
  });
});
