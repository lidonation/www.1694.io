import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { VotingCenterNotices1796426000000 } from '../../../backend/src/migrations/1796426000000-VotingCenterNotices';
import { NotificationSubscriptions1797001006000 } from '../../../backend/src/migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../../../backend/src/migrations/1797001007000-AdderNotifications';
import { NotificationPreferences1797001015000 } from '../../../backend/src/migrations/1797001015000-NotificationPreferences';
import { DiscordNotifications1797001016754 } from '../../../backend/src/migrations/1797001016754-DiscordNotifications';
import { GovernanceActionNotices1797001101000 } from '../../../backend/src/migrations/1797001101000-GovernanceActionNotices';
import { DelegatedDrepVoteNotices1797001104000 } from '../../../backend/src/migrations/1797001104000-DelegatedDrepVoteNotices';
import { FollowedVoteLabels1797001105000 } from '../../../backend/src/migrations/1797001105000-FollowedVoteLabels';
import { SignalNotifications1797001107000 } from '../../../backend/src/migrations/1797001107000-SignalNotifications';
import { EmailNotifications1798092000000 } from '../../../backend/src/migrations/1798092000000-EmailNotifications';
import { PushNotifications1798100769000 } from '../../../backend/src/migrations/1798100769000-PushNotifications';
import { NotificationLanguage1797100001000 } from '../../../backend/src/migrations/1797100001000-NotificationLanguage';
import { FOLLOWER_BATCH } from '../governance-core/notifications/followed-vote-writer';
import { noticeRecipient } from '../governance-core/notifications/voting-center-notice.contract';
import { FollowedVoteNotices } from './followed-vote-notices';

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_followed_vote_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const config = new ConfigService({
  NOTIFICATION_SITE_ORIGIN: 'https://preview.1694.io',
  NOTIFICATION_TELEGRAM_BOT_TOKEN: 'unit-test-not-a-real-token',
  NOTIFICATION_DISCORD_BOT_TOKEN: 'unit-test-not-a-real-token',
  NOTIFICATION_DISCORD_CLIENT_ID: '123456789012345678',
  NOTIFICATION_DISCORD_CLIENT_SECRET: 'unit-test-secret',
  NOTIFICATION_DISCORD_REDIRECT_URI: 'https://preview.1694.io/discord',
});
const runtime = { isEnabled: vi.fn(() => true) };
const read = vi.fn();
const job = new FollowedVoteNotices(db, config, runtime, { read });

const owner = noticeRecipient({ role: 'delegator', credential: 'stake1' });
const drep = DRep.new_key_hash(
  Ed25519KeyHash.from_hex('c'.repeat(56)),
).to_bech32(true);
const action = `${'d'.repeat(64)}#0`;
const href = `/cardano-governance-actions/${'d'.repeat(64)}%230`;

const store = (count = 1) =>
  db.query(
    `INSERT INTO notification_adder_vote (id, block_hash, slot, drep, action_id, vote, block_at)
    SELECT 'b:tx' || n || ':' || $1 || ':' || $2, 'b', n, $1, $2, 'Yes', now()
    FROM generate_series(1, $3::int) n`,
    [drep, action, count],
  );
const messages = (table: string): Promise<{ message: string }[]> =>
  db.query(`SELECT message FROM ${table}`);
const pending = async () =>
  (
    await db.query<{ n: number }[]>(
      'SELECT count(*)::int AS n FROM notification_adder_vote WHERE followers_done_at IS NULL',
    )
  )[0].n;

beforeAll(async () => {
  if (!url) return;
  await db.initialize();
  await db.query(`CREATE SCHEMA ${schema}`);
  await db.query(`CREATE TABLE notification (id serial PRIMARY KEY, recipient text,
    title text NOT NULL, message text NOT NULL, type text NOT NULL DEFAULT 'info',
    "createdAt" timestamp NOT NULL DEFAULT now(), "isRead" boolean NOT NULL DEFAULT false,
    "isArchived" boolean NOT NULL DEFAULT false, "deletedAt" timestamp)`);
  const runner = db.createQueryRunner();
  try {
    await new VotingCenterNotices1796426000000().up(runner);
    await new NotificationSubscriptions1797001006000().up(runner);
    await new AdderNotifications1797001007000().up(runner);
    await new DelegatedDrepVoteNotices1797001104000().up(runner);
    await new FollowedVoteLabels1797001105000().up(runner);
    await new DiscordNotifications1797001016754().up(runner);
    await new GovernanceActionNotices1797001101000().up(runner);
    await new SignalNotifications1797001107000().up(runner);
    await new EmailNotifications1798092000000().up(runner);
    await new PushNotifications1798100769000().up(runner);
    await new NotificationPreferences1797001015000().up(runner);
    await new NotificationLanguage1797100001000().up(runner);
  } finally {
    await runner.release();
  }
});
beforeEach(async () => {
  runtime.isEnabled.mockReturnValue(true);
  read.mockReset().mockResolvedValue({ names: new Map(), titles: new Map() });
  if (!db.isInitialized) return;
  await db.query(
    'TRUNCATE notification, notification_recipient, notification_subscription, notification_adder_vote, notification_telegram_link, notification_telegram_job, notification_discord_link, notification_discord_job CASCADE',
  );
  await db.query(
    `INSERT INTO notification_recipient (recipient, role, credential) VALUES ($1, 'delegator', 'stake1')`,
    [owner],
  );
  await db.query(
    'INSERT INTO notification_subscription (recipient, drep) VALUES ($1, $2)',
    [owner, drep],
  );
});
afterAll(async () => {
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

describe.skipIf(!url)('Followed DRep vote notices (real PostgreSQL)', () => {
  it('fails while a notice cannot be written, keeps the vote, and tells it once later', async () => {
    await store();
    await db.query(
      'ALTER TABLE notification ADD CONSTRAINT force_failure CHECK (false) NOT VALID',
    );
    try {
      await expect(job.process()).rejects.toThrow();
    } finally {
      await db.query('ALTER TABLE notification DROP CONSTRAINT force_failure');
    }
    expect(await pending()).toBe(1);
    expect(await messages('notification')).toHaveLength(0);
    expect(await job.process()).toEqual({ votes: 1 });
    expect(await job.process()).toEqual({ votes: 0 });
    expect(await messages('notification')).toHaveLength(1);
  });

  it('tells a vote once when two runs overlap', async () => {
    await store(3);
    await Promise.all([job.process(), job.process()]);
    expect(await messages('notification')).toHaveLength(3);
  });

  it('drains full batches within one run', async () => {
    await store(FOLLOWER_BATCH * 2 + 3);
    expect(await job.process()).toEqual({ votes: FOLLOWER_BATCH * 2 + 3 });
    expect(await pending()).toBe(0);
  });

  it('fails with what it already told when a later batch fails', async () => {
    await store(FOLLOWER_BATCH + 1);
    read
      .mockResolvedValueOnce({ names: new Map(), titles: new Map() })
      .mockRejectedValueOnce(new Error('text that must not be stored'));
    await expect(job.process()).rejects.toThrow(
      `1 held (Error: 1); done (votes: ${FOLLOWER_BATCH})`,
    );
    expect(await pending()).toBe(1);
  });

  it('does nothing while notifications are switched off', async () => {
    await store();
    runtime.isEnabled.mockReturnValue(false);
    expect(await job.process()).toEqual({
      skipped: 'notifications are switched off',
    });
    expect(await pending()).toBe(1);
  });

  it('names the DRep and the action on every channel', async () => {
    read.mockResolvedValue({
      names: new Map([[drep, 'Ada [Lovelace]']]),
      titles: new Map([[action, 'Fund *Catalyst*']]),
    });
    await db.query(
      `INSERT INTO notification_telegram_link (recipient, chat_id) VALUES ($1, '123')`,
      [owner],
    );
    await db.query(
      `INSERT INTO notification_discord_link (recipient, user_id) VALUES ($1, '42')`,
      [owner],
    );
    await store();
    // Chat messages wait for the delegator job; here it has already run.
    await db.query(
      'UPDATE notification_adder_vote SET delegators_done_at = now()',
    );
    await job.process();
    expect(read).toHaveBeenCalledWith([drep], [action]);
    expect(await messages('notification')).toEqual([
      {
        message: `Ada \\[Lovelace\\] voted Yes on “Fund \\*Catalyst\\*”.\n\n[Open the action](${href})`,
      },
    ]);
    expect(await messages('notification_telegram_job')).toEqual([
      {
        message: `A DRep you follow voted\n\nAda [Lovelace] voted Yes on “Fund *Catalyst*”.\n\nOpen the action: https://preview.1694.io${href}`,
      },
    ]);
    expect(await messages('notification_discord_job')).toEqual([
      {
        message: `**A DRep you follow voted**\nAda \\[Lovelace\\] voted Yes on “Fund \\*Catalyst\\*”.\n\n[Open the action](<https://preview.1694.io${href}>)`,
      },
    ]);
  });

  it('tells a vote whose name or title PostgreSQL could not store as written', async () => {
    read.mockResolvedValue({
      names: new Map([[drep, 'Ada\ud800']]),
      titles: new Map([[action, 'Fund\0 it']]),
    });
    await store();
    await job.process();
    expect(await messages('notification')).toEqual([
      { message: expect.stringMatching(/^Ada voted Yes on “Fund it”\./) },
    ]);
  });

  it('falls back to IDs when the name and title are unknown', async () => {
    await store();
    await job.process();
    expect(await messages('notification')).toEqual([
      {
        message: `${drep} voted Yes on ${'d'.repeat(64)}\\#0.\n\n[Open the action](${href})`,
      },
    ]);
  });
});
