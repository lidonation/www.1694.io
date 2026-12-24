import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { GOVERNANCE_COOKIE } from '../auth/governance-session.contract';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { DrepReplies1796425800000 } from '../migrations/1796425800000-DrepReplies';
import { VotingCenterNotices1796426000000 } from '../migrations/1796426000000-VotingCenterNotices';
import { NotificationSubscriptions1797001006000 } from '../migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../migrations/1797001007000-AdderNotifications';
import { NotificationPreferences1797001015000 } from '../migrations/1797001015000-NotificationPreferences';
import { DiscordNotifications1797001016754 } from '../migrations/1797001016754-DiscordNotifications';
import { GovernanceActionNotices1797001101000 } from '../migrations/1797001101000-GovernanceActionNotices';
import { SignalNotifications1797001107000 } from '../migrations/1797001107000-SignalNotifications';
import { PushNotifications1798100769000 } from '../migrations/1798100769000-PushNotifications';
import { NotificationLanguage1797100001000 } from '../migrations/1797100001000-NotificationLanguage';
import { DRepReplyNotices1797400773000 } from '../migrations/1797400773000-DRepReplyNotices';
import { EmailNotifications1798092000000 } from '../migrations/1798092000000-EmailNotifications';
import { VotingCenterNotices } from '../notifications/voting-center-notices';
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
  { query: () => Promise.resolve([]) } as never,
);
const url =
  process.env.VOTING_FEE_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const schema = `test_drep_reply_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
// The gateway's vote record: only the author voted on the action.
const chain = {
  readGatewayGovernance: (_route: string, query: { voter: string }) =>
    Promise.resolve({
      data: query.voter === author.to_bech32(true) ? [{ vote: 'No' }] : [],
    }),
};
const gateway = { byIds: () => Promise.resolve(new Map()) };
const notices = new VotingCenterNotices(
  db,
  new ConfigService({ NOTIFICATION_TELEGRAM_BOT_TOKEN: 'unit-test' }),
);
const controller = new DrepReplyController(
  sessions,
  new DrepReplyService(db, chain as never, gateway as never, notices),
);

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
  const runner = db.createQueryRunner();
  try {
    await runner.query(`CREATE TABLE notification (id serial PRIMARY KEY, recipient text,
      title text NOT NULL, message text NOT NULL, type text NOT NULL DEFAULT 'info',
      "createdAt" timestamp NOT NULL DEFAULT now(), "isRead" boolean NOT NULL DEFAULT false,
      "isArchived" boolean NOT NULL DEFAULT false, "deletedAt" timestamp)`);
    for (const migration of [
      new VotingCenterNotices1796426000000(),
      new NotificationSubscriptions1797001006000(),
      new AdderNotifications1797001007000(),
      new NotificationPreferences1797001015000(),
      new DiscordNotifications1797001016754(),
      new GovernanceActionNotices1797001101000(),
      new SignalNotifications1797001107000(),
      new PushNotifications1798100769000(),
      new NotificationLanguage1797100001000(),
      new EmailNotifications1798092000000(),
      new DrepReplies1796425800000(),
    ])
      await migration.up(runner);
    await runner.query(
      `INSERT INTO voting_center_drep_reply (id, author, action, text)
      VALUES ($1, 'drep-before-release', $2, 'Posted before')`,
      [randomUUID(), action],
    );
    await new DRepReplyNotices1797400773000().up(runner);
  } finally {
    await runner.release();
  }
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

test.skipIf(!url)(
  'waits to tell delegators about new replies only, not those from before the release',
  async () => {
    const authorKey = author.to_bech32(false);
    const session = await signedIn('drep', authorKey);
    const { id } = await controller.post(
      action,
      { text: 'New' },
      authorKey,
      session,
    );
    expect(
      await db.query(
        'SELECT id FROM voting_center_drep_reply WHERE delegators_done_at IS NULL',
      ),
    ).toEqual([{ id }]);
    await controller.remove(action, id, authorKey, session);
  },
);

test.skipIf(!url)(
  'takes back read and unread notices and unsent chat messages when a reply is removed',
  async () => {
    const authorKey = author.to_bech32(false);
    const session = await signedIn('drep', authorKey);
    const reader = { role: 'delegator', credential: 'stake_reader' } as const;
    const unread = { role: 'delegator', credential: 'stake_unread' } as const;
    const told = { role: 'delegator', credential: 'stake_told' } as const;
    const recipients = [reader, unread, told];
    for (const [i, { credential }] of recipients.entries())
      await db.query(
        'INSERT INTO notification_telegram_link (recipient, chat_id) VALUES ($1, $2)',
        [`voting-center:delegator:${credential}`, String(i)],
      );
    const { id } = await controller.post(
      action,
      { text: 'Withdrawn' },
      authorKey,
      session,
    );
    const tell = (replyId: string) =>
      notices.accept({
        kind: 'DRepReplyPosted',
        at: new Date(),
        action: { id: action, title: 'Fund it', type: 'info', expiry: 612 },
        replyId,
        drepId: author.to_bech32(true),
        drepName: 'Ada',
        text: 'Withdrawn',
        delegators: recipients.map((recipient) => ({
          recipient,
          answer: { choice: 'Yes', responseId: 'response' },
        })),
      });
    await tell(id);
    await tell('another');
    const inbox = (key: string): Promise<{ id: number; recipient: string }[]> =>
      db.query(
        'SELECT id, recipient FROM notification WHERE "dedupeKey" = $1 ORDER BY id',
        [`reply:${key}`],
      );
    const chats = (key: string) =>
      db.query(
        'SELECT recipient FROM notification_telegram_job WHERE notice_key = $1',
        [`reply:${key}`],
      );
    expect(await inbox(id)).toHaveLength(3);
    expect(await chats(id)).toHaveLength(3);
    const owner = { ...reader, delegatedTo: author.to_bech32(true) };
    const seen = (await inbox(id)).find(
      ({ recipient }) => recipient === 'voting-center:delegator:stake_reader',
    );
    await notices.mark(owner, String(seen.id), true);
    await db.query(
      'UPDATE notification_telegram_job SET sent_at = now() WHERE notice_key = $1 AND recipient = $2',
      [`reply:${id}`, 'voting-center:delegator:stake_told'],
    );

    // Someone else's attempt changes nothing.
    const otherKey = other.to_bech32(false);
    await expect(
      controller.remove(action, id, otherKey, await signedIn('drep', otherKey)),
    ).rejects.toMatchObject({ status: 404 });
    expect(await inbox(id)).toHaveLength(3);

    await controller.remove(action, id, authorKey, session);
    expect(await inbox(id)).toEqual([]);
    expect(await chats(id)).toEqual([
      { recipient: 'voting-center:delegator:stake_told' },
    ]);
    expect(await inbox('another')).toHaveLength(3);
    expect(await chats('another')).toHaveLength(3);
  },
);
