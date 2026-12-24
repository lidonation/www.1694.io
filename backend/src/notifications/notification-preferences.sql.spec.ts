import { ConfigService } from '@nestjs/config';
import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { VotingCenterNotices1796426000000 } from '../migrations/1796426000000-VotingCenterNotices';
import { NotificationSubscriptions1797001006000 } from '../migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../migrations/1797001007000-AdderNotifications';
import { DelegatedDrepVoteNotices1797001104000 } from '../migrations/1797001104000-DelegatedDrepVoteNotices';
import { FollowedVoteLabels1797001105000 } from '../migrations/1797001105000-FollowedVoteLabels';
import { DiscordNotifications1797001016754 } from '../migrations/1797001016754-DiscordNotifications';
import { SignalNotifications1797001107000 } from '../migrations/1797001107000-SignalNotifications';
import { EmailNotifications1798092000000 } from '../migrations/1798092000000-EmailNotifications';
import { PushNotifications1798100769000 } from '../migrations/1798100769000-PushNotifications';
import { NotificationLanguage1797100001000 } from '../migrations/1797100001000-NotificationLanguage';
import { GovernanceActionNotices1797001101000 } from '../migrations/1797001101000-GovernanceActionNotices';
import { NotificationPreferences1797001015000 } from '../migrations/1797001015000-NotificationPreferences';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { AdderNotifications } from './adder-notifications';
import { deliverVote } from './deliver-vote.fixture';
import { NotificationPreferences } from './notification-preferences';
import { NotificationSubscriptions } from './notification-subscriptions';
import { noticeRecipient } from './voting-center-notice.contract';
import { VotingCenterNotices } from './voting-center-notices';

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_prefs_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const config = new ConfigService({ ADDER_NETWORK_MAGIC: '2' });
const notices = new VotingCenterNotices(db, config);
const adder = new AdderNotifications(
  db,
  config,
  { isEnabled: () => true },
  notices,
);
const subscriptions = new NotificationSubscriptions(db);
const preferences = new NotificationPreferences(db);
const owner = { role: 'delegator', credential: 'stake1owner' } as const;
const other = { role: 'delegator', credential: 'stake1other' } as const;
const drep = DRep.new_key_hash(
  Ed25519KeyHash.from_hex('c'.repeat(56)),
).to_bech32(true);
const vote = (tx: string) => ({
  type: 'input.governance',
  timestamp: '2026-07-17T21:40:00Z',
  context: { transactionHash: tx.repeat(64), slotNumber: 10, networkMagic: 2 },
  payload: {
    blockHash: 'b'.repeat(64),
    votingProcedures: [
      {
        voterType: 'DRep',
        voterHash: 'c'.repeat(56),
        voterId: drep,
        govActionTxId: 'd'.repeat(64),
        govActionIndex: 0,
        vote: 'Yes',
      },
    ],
  },
});
const action = { id: 'action-1', title: 'Budget', type: 'Info', expiry: 9 };
const recipients = async (table: string) =>
  (
    await db.query<{ recipient: string }[]>(
      `SELECT recipient FROM ${table} ORDER BY recipient`,
    )
  ).map((row) => row.recipient);
const link = (identity: GovernanceIdentity, chat: string) =>
  db.query(
    'INSERT INTO notification_telegram_link (recipient, chat_id) VALUES ($1, $2)',
    [noticeRecipient(identity), chat],
  );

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
  if (db.isInitialized)
    await db.query(
      'TRUNCATE notification, notification_recipient, notification_subscription, notification_preference, notification_adder_delivery, notification_adder_vote, notification_telegram_link, notification_telegram_job, notification_discord_link, notification_discord_job CASCADE',
    );
});
afterAll(async () => {
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

describe.skipIf(!url)('notification preferences (real PostgreSQL)', () => {
  it('defaults every available event on and lists only what the role receives', async () => {
    const on = {
      site: true,
      telegram: true,
      discord: true,
      signal: true,
      email: true,
      push: true,
    };
    expect(await preferences.list(owner)).toEqual([
      { event: 'followed-drep-vote', channels: on, fixed: [] },
      { event: 'delegated-drep-vote', channels: on, fixed: [] },
      { event: 'drep-reply', channels: on, fixed: [] },
      { event: 'new-action', channels: on, fixed: [] },
      { event: 'new-poll', channels: on, fixed: [] },
      { event: 'deadline', channels: on, fixed: [] },
      { event: 'note-hidden', channels: on, fixed: ['site'] },
      { event: 'report-decided', channels: on, fixed: ['site'] },
      { event: 'sponsorship-used-up', channels: on, fixed: ['site'] },
    ]);
    expect(
      (await preferences.list({ role: 'spo', credential: 'pool1' })).map(
        (row) => row.event,
      ),
    ).toEqual([
      'followed-drep-vote',
      'new-poll',
      'note-hidden',
      'report-decided',
      'sponsorship-used-up',
    ]);
    // Delegators joining or leaving, and epoch reports, reach only DReps.
    expect(
      (await preferences.list({ role: 'drep', credential: 'drep1x' })).map(
        (row) => row.event,
      ),
    ).toEqual(expect.arrayContaining(['drep-delegation', 'epoch-report']));
    const delegatorEvents = (await preferences.list(owner)).map(
      (row) => row.event,
    );
    expect(delegatorEvents).not.toContain('drep-delegation');
    expect(delegatorEvents).not.toContain('epoch-report');
  });

  it('saves a change for one identity only and can switch it back', async () => {
    await preferences.set(owner, 'followed-drep-vote', 'telegram', false);
    const telegram = async (identity: GovernanceIdentity) =>
      (await preferences.list(identity))[0].channels.telegram;
    expect(await telegram(owner)).toBe(false);
    expect(await telegram(other)).toBe(true);
    await preferences.set(owner, 'followed-drep-vote', 'telegram', true);
    expect(await telegram(owner)).toBe(true);
  });

  it('keeps one language per identity, only from the six supported', async () => {
    const drepRole = { role: 'drep', credential: owner.credential } as const;
    expect(await preferences.locale(owner)).toBeNull();
    await preferences.setLocale(owner, 'de');
    await preferences.setLocale(drepRole, 'ja');
    await preferences.setLocale(owner, 'vi');
    expect(await preferences.locale(owner)).toBe('vi');
    expect(await preferences.locale(drepRole)).toBe('ja');
    expect(await preferences.locale(other)).toBeNull();
    await expect(
      db.query("UPDATE notification_recipient SET locale = 'fr'"),
    ).rejects.toThrow('locale_check');
  });

  it('starts from the browsing language on the first save and never overrides a choice', async () => {
    await notices.register(owner);
    expect(await preferences.locale(owner)).toBeNull();
    await preferences.set(owner, 'new-action', 'site', false, 'sw');
    expect(await preferences.locale(owner)).toBe('sw');
    await preferences.set(owner, 'new-action', 'site', true, 'ja');
    await subscriptions.add(owner, drep, 'zh');
    expect(await preferences.locale(owner)).toBe('sw');
    await subscriptions.add(other, drep, 'zh');
    expect(await preferences.locale(other)).toBe('zh');
    await notices.register(other);
    expect(await preferences.locale(other)).toBe('zh');
  });

  it('refuses an always-on channel and an event the role never receives', async () => {
    await expect(
      preferences.set(owner, 'note-hidden', 'site', false),
    ).rejects.toThrow('not available');
    await expect(
      preferences.set(
        { role: 'spo', credential: 'pool1' },
        'drep-reply',
        'site',
        false,
      ),
    ).rejects.toThrow('not available');
    await expect(
      preferences.set(owner, 'drep-delegation', 'site', false),
    ).rejects.toThrow('not available');
    await expect(
      preferences.set(owner, 'epoch-report', 'site', false),
    ).rejects.toThrow('not available');
    expect(await db.query('SELECT 1 FROM notification_preference')).toEqual([]);
  });

  it('delivers a followed vote only to the channels each follower left on', async () => {
    await subscriptions.add(owner, drep);
    await subscriptions.add(other, drep);
    await link(owner, '1');
    await link(other, '2');
    await preferences.set(owner, 'followed-drep-vote', 'site', false);
    await preferences.set(other, 'followed-drep-vote', 'telegram', false);
    await deliverVote(adder, db, config, 'delivery-1', vote('a'));
    expect(await recipients('notification')).toEqual([noticeRecipient(other)]);
    expect(await recipients('notification_telegram_job')).toEqual([
      noticeRecipient(owner),
    ]);
  });

  it('cancels unsent Telegram jobs when Telegram is switched off, keeping sent ones', async () => {
    await subscriptions.add(owner, drep);
    await subscriptions.add(other, drep);
    await link(owner, '1');
    await link(other, '2');
    await deliverVote(adder, db, config, 'delivery-1', vote('a'));
    await deliverVote(adder, db, config, 'delivery-2', vote('e'));
    await db.query(
      `UPDATE notification_telegram_job SET sent_at = now()
      WHERE id = (SELECT min(id) FROM notification_telegram_job WHERE recipient = $1)`,
      [noticeRecipient(owner)],
    );
    await preferences.set(owner, 'followed-drep-vote', 'telegram', false);
    expect(
      await db.query(
        'SELECT recipient, sent_at IS NOT NULL AS sent FROM notification_telegram_job ORDER BY recipient, id',
      ),
    ).toEqual([
      { recipient: noticeRecipient(other), sent: false },
      { recipient: noticeRecipient(other), sent: false },
      { recipient: noticeRecipient(owner), sent: true },
    ]);
  });

  it('skips a Voting Center notice its recipient switched off and never mutes account notices', async () => {
    await preferences.set(owner, 'new-action', 'site', false);
    await preferences.set(owner, 'deadline', 'site', false);
    const at = new Date('2026-07-17T21:40:00Z');
    await notices.accept({
      kind: 'SurveySettled',
      at,
      recipients: [owner, other],
      action,
    });
    await notices.accept({
      kind: 'SponsoredTxConfirmed',
      at,
      wallet: owner,
      count: 10,
    });
    expect(
      await db.query(
        'SELECT recipient, "dedupeKey" FROM notification ORDER BY "dedupeKey"',
      ),
    ).toEqual([
      {
        recipient: noticeRecipient(other),
        dedupeKey: 'new-action:delegator:action-1',
      },
      { recipient: noticeRecipient(owner), dedupeKey: 'sponsored-used-up' },
    ]);
  });
});
