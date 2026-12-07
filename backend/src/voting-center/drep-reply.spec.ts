import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { GOVERNANCE_COOKIE } from '../auth/governance-session.contract';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { DrepReplies1796425800000 } from '../migrations/1796425800000-DrepReplies';
import { DrepReplyController } from './drep-reply.controller';
import { replyInput } from './drep-reply.contract';
import { DrepReplyService } from './drep-reply.service';

const drep = (hex: string) =>
  DRep.new_key_hash(Ed25519KeyHash.from_hex(hex.repeat(56)));
const author = drep('a');
const other = drep('b');
const stake = 'stake_test1fixture';
const hash = '0'.repeat(64);
const action = `${hash}#0`;
let delegatedTo = author.to_bech32(true);
const sessions = new GovernanceSessionService(
  new JwtService({ secret: 'test-only-secret' }),
  {
    getStakeAddressInfo: () => Promise.resolve({ drep_id: delegatedTo }),
    getDRepInfo: () => Promise.resolve({ retired: false }),
  } as never,
  {
    verifyGovernanceChallenge: (identity: object) =>
      Promise.resolve({ ...identity, networkId: 0 }),
    configuredNetworkId: () => 0,
  } as never,
);
const url = process.env.VOTING_FEE_TEST_DATABASE_URL;
const schema = `test_drep_reply_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const controller = new DrepReplyController(sessions, new DrepReplyService(db));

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

beforeAll(async () => {
  if (!url) return;
  await db.initialize();
  await db.query(`CREATE SCHEMA ${schema}`);
  await db.query(`CREATE TABLE proposals (id text PRIMARY KEY, tx_hash text, cert_index int);
    CREATE TABLE proposal_metadata (proposal_id text PRIMARY KEY, anchor_check text, error text, json_metadata jsonb);
    CREATE TABLE proposal_votes (id bigserial PRIMARY KEY, proposal_id text, tx_hash text, voter_role text,
      voter text, vote text, vote_epoch int, block_time timestamptz, block_slot bigint, tx_index int);`);
  const runner = db.createQueryRunner();
  try {
    await new DrepReplies1796425800000().up(runner);
  } finally {
    await runner.release();
  }
  await db.query('INSERT INTO proposals VALUES ($1, $2, 0)', ['action', hash]);
  await db.query(
    `INSERT INTO proposal_votes (proposal_id, tx_hash, voter_role, voter, vote, block_slot, tx_index)
    VALUES ('action', $1, 'drep', $2, 'No', 1, 0)`,
    [hash, author.to_bech32(true)],
  );
});

afterAll(async () => {
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

test('enforces the textarea boundary and rejects blank or non-text payloads', () => {
  expect(replyInput.parse({ text: 'a'.repeat(500) }).text).toHaveLength(500);
  expect(replyInput.safeParse({ text: 'a'.repeat(501) }).success).toBe(false);
  expect(replyInput.safeParse({ text: '  \n' }).error?.issues[0].message).toBe(
    'Reply cannot be blank',
  );
  expect(
    replyInput.safeParse({ text: 'a'.repeat(501) }).error?.issues[0].message,
  ).toBe('Reply cannot exceed 500 characters');
  expect(
    replyInput.safeParse({ text: 'x\u0000' }).error?.issues[0].message,
  ).toBe('Reply cannot contain null characters');
  expect(replyInput.safeParse({ text: 10 }).success).toBe(false);
  expect(replyInput.safeParse({ text: 'invalid\u0000' }).success).toBe(false);
  expect(replyInput.safeParse({ text: '😀'.repeat(250) }).success).toBe(true);
  expect(replyInput.safeParse({ text: '😀'.repeat(250) + 'x' }).success).toBe(
    false,
  );
});

test.skipIf(!url)(
  'keeps the reply off chain, scoped to the author and current delegators',
  async () => {
    const authorKey = author.to_bech32(false);
    const otherKey = other.to_bech32(false);
    const drepSession = await signedIn('drep', authorKey);
    const otherSession = await signedIn('drep', otherKey);
    const delegator = await signedIn('delegator', stake);
    const anonymous = { headers: {} } as Request;
    const input = { text: 'a'.repeat(500) };
    await expect(
      controller.post(action, input, authorKey, anonymous),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      controller.post(action, input, stake, delegator),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      controller.post(action, input, authorKey, otherSession),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      controller.post(action, input, otherKey, otherSession),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      controller.read(action, authorKey, drepSession),
    ).resolves.toEqual({ reply: null });
    const posted = await controller.post(action, input, authorKey, drepSession);
    await expect(
      controller.post(action, input, authorKey, drepSession),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      controller.read(action, authorKey, drepSession),
    ).resolves.toEqual({ reply: posted });
    await expect(
      controller.read(action, otherKey, otherSession),
    ).resolves.toEqual({ reply: null });
    await expect(controller.record(1, stake, anonymous)).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      controller.record(1, authorKey, drepSession),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      controller.record(1, 'stake_test1different', delegator),
    ).rejects.toMatchObject({ status: 403 });
    await expect(controller.record(1, stake, delegator)).resolves.toMatchObject(
      { replies: [{ ...posted, action }], hasMore: false },
    );
    await expect(
      controller.edit(
        action,
        posted.id,
        { text: 'not mine' },
        otherKey,
        otherSession,
      ),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      controller.remove(action, posted.id, otherKey, otherSession),
    ).rejects.toMatchObject({ status: 404 });
    delegatedTo = other.to_bech32(true);
    await expect(controller.record(1, stake, delegator)).resolves.toEqual({
      replies: [],
      hasMore: false,
    });
    delegatedTo = author.to_bech32(true);
    await expect(
      controller.edit(
        action,
        posted.id,
        { text: 'edited' },
        authorKey,
        drepSession,
      ),
    ).resolves.toEqual({ ...posted, text: 'edited' });
    await controller.remove(action, posted.id, authorKey, drepSession);
    await expect(
      controller.edit(action, posted.id, input, authorKey, drepSession),
    ).rejects.toMatchObject({ status: 404 });
    await expect(controller.record(1, stake, delegator)).resolves.toEqual({
      replies: [],
      hasMore: false,
    });
  },
);
