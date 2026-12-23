import { ConfigService } from '@nestjs/config';
import {
  DRep,
  Ed25519KeyHash,
  ScriptHash,
} from '@emurgo/cardano-serialization-lib-nodejs';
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
import { NotificationSubscriptions1797001006000 } from '../migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../migrations/1797001007000-AdderNotifications';
import { DelegatedDrepVoteNotices1797001104000 } from '../migrations/1797001104000-DelegatedDrepVoteNotices';
import { FollowedVoteLabels1797001105000 } from '../migrations/1797001105000-FollowedVoteLabels';
import { DiscordNotifications1797001016754 } from '../migrations/1797001016754-DiscordNotifications';
import { SignalNotifications1797001107000 } from '../migrations/1797001107000-SignalNotifications';
import { NotificationLanguage1797100001000 } from '../migrations/1797100001000-NotificationLanguage';
import { GovernanceActionNotices1797001101000 } from '../migrations/1797001101000-GovernanceActionNotices';
import { NotificationPreferences1797001015000 } from '../migrations/1797001015000-NotificationPreferences';
import { AdderNotifications } from './adder-notifications';
import { deliverVote } from './deliver-vote.fixture';
import { VotingCenterNotices1796426000000 } from '../migrations/1796426000000-VotingCenterNotices';
import { setNotificationLocale } from './notification-locale';
import { VotingCenterNotices } from './voting-center-notices';
import {
  MAX_NOTIFICATION_SUBSCRIPTIONS,
  NotificationSubscriptions,
} from './notification-subscriptions';
import { noticeRecipient } from './voting-center-notice.contract';

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_adder_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const settings = {
  ADDER_NOTIFICATIONS_ENABLED: 'true',
  ADDER_NETWORK_MAGIC: '2',
  NOTIFICATION_TELEGRAM_BOT_USERNAME: 'example_test_bot',
  NOTIFICATION_TELEGRAM_BOT_TOKEN: 'unit-test-not-a-real-token',
  NOTIFICATION_TELEGRAM_WEBHOOK_SECRET: 'test-secret',
};
const config = new ConfigService(settings);
const runtimeConfig = { isEnabled: vi.fn(() => true) };
const service = new AdderNotifications(
  db,
  config,
  runtimeConfig,
  new VotingCenterNotices(db, config),
);
const ingest = (id: string, input: unknown) =>
  deliverVote(service, db, config, id, input);
const subscriptions = new NotificationSubscriptions(db);
const owner = { role: 'delegator', credential: 'stake1' } as const;
const other = { role: 'drep', credential: 'stake1' } as const;
const drep = DRep.new_key_hash(
  Ed25519KeyHash.from_hex('c'.repeat(56)),
).to_bech32(true);
const script = DRep.new_script_hash(
  ScriptHash.from_hex('c'.repeat(56)),
).to_bech32(true);
const event = (slot = 10, block = 'b'.repeat(64)) => ({
  type: 'input.governance',
  timestamp: '2026-07-17T21:40:00Z',
  context: {
    transactionHash: 'a'.repeat(64),
    slotNumber: slot,
    networkMagic: 2,
  },
  payload: {
    blockHash: block,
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
const rows = (
  table: string,
): Promise<
  {
    recipient: string;
    chat_id: string;
    attempts: number;
    sent_at: Date | null;
    last_error: string | null;
    claimed_until: Date | null;
  }[]
> => db.query(`SELECT * FROM ${table}`);
const update = (token: string, chat = 123) => ({
  message: {
    text: `/start ${token}`,
    chat: { id: chat, type: 'private' },
    from: { id: chat, is_bot: false },
  },
});
// A Telegram call that stays open until the test releases it.
function hangingSend() {
  let entered!: () => void;
  let release!: (response: Response) => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const response = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const fetch = vi.fn(() => {
    entered();
    return response;
  });
  vi.stubGlobal('fetch', fetch);
  return { entered: started, release, fetch };
}

const within = (work: Promise<unknown>, ms = 3000) =>
  Promise.race([
    work.then(() => 'done'),
    new Promise((resolve) => setTimeout(() => resolve('blocked'), ms)),
  ]);

const tokenFrom = (link: { url: string }) =>
  new URL(link.url).searchParams.get('start') ?? '';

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
    await new NotificationPreferences1797001015000().up(runner);
    await new NotificationLanguage1797100001000().up(runner);
  } finally {
    await runner.release();
  }
  // No delegator worker runs here; without this, followed-vote messages wait for it.
  await db.query(
    'ALTER TABLE notification_adder_vote ALTER delegators_done_at SET DEFAULT now()',
  );
});
beforeEach(async () => {
  runtimeConfig.isEnabled.mockReset().mockReturnValue(true);
  vi.unstubAllGlobals();
  if (db.isInitialized)
    await db.query(
      'TRUNCATE notification, notification_recipient, notification_subscription, notification_adder_delivery, notification_adder_vote, notification_telegram_link, notification_telegram_job, notification_discord_link, notification_discord_job CASCADE',
    );
});
afterAll(async () => {
  vi.unstubAllGlobals();
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

describe.skipIf(!url)(
  'Adder atomic notification flow (real PostgreSQL)',
  () => {
    it('scopes subscriptions by role/credential and distinguishes key and script DReps', async () => {
      await subscriptions.add(owner, drep);
      await subscriptions.add(other, script);
      await subscriptions.remove(other, drep);
      expect(await subscriptions.list(owner)).toEqual([{ drep }]);
      await ingest('delivery-1', event());
      expect(
        (await rows('notification')).map(
          (n: { recipient: string }) => n.recipient,
        ),
      ).toEqual([noticeRecipient(owner)]);
    });

    it('caps new subscriptions per identity but still accepts an existing DRep', async () => {
      const dreps = Array.from(
        { length: MAX_NOTIFICATION_SUBSCRIPTIONS },
        (_, index) =>
          DRep.new_key_hash(
            Ed25519KeyHash.from_hex(index.toString(16).padStart(56, '0')),
          ).to_bech32(true),
      );
      for (const id of dreps) await subscriptions.add(owner, id);
      await expect(subscriptions.add(owner, drep)).rejects.toMatchObject({
        status: 422,
      });
      await subscriptions.add(owner, dreps[0]);
      await subscriptions.add(other, drep);
      expect(await subscriptions.list(owner)).toHaveLength(
        MAX_NOTIFICATION_SUBSCRIPTIONS,
      );
      expect(await subscriptions.list(other)).toEqual([{ drep }]);
    });

    it('projects every subscriber of a multi-vote envelope in one pass and skips replays', async () => {
      await subscriptions.add(owner, drep);
      await subscriptions.add(other, drep);
      await subscriptions.add(other, script);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(other))),
      );
      const input = event();
      input.payload.votingProcedures.push(
        { ...input.payload.votingProcedures[0], govActionIndex: 1 },
        { ...input.payload.votingProcedures[0], voterId: script, vote: 'No' },
      );
      await ingest('multi-1', input);
      await ingest('multi-2', input);
      const notices: { recipient: string; createdAt: Date }[] = await db.query(
        'SELECT recipient, "createdAt" FROM notification',
      );
      expect(notices).toHaveLength(5);
      expect(notices[0].createdAt.toISOString()).toBe(
        '2026-07-17T21:40:00.000Z',
      );
      expect(
        notices.filter((n) => n.recipient === noticeRecipient(owner)),
      ).toHaveLength(2);
      expect(await rows('notification_telegram_job')).toHaveLength(3);
      expect(await rows('notification_adder_vote')).toHaveLength(3);
    });

    it('dedupes concurrent deliveries, rejects reused delivery IDs and creates a notice per DRep vote', async () => {
      await subscriptions.add(owner, drep);
      await Promise.all([
        ingest('delivery-1', event()),
        ingest('delivery-1', event()),
        ingest('delivery-2', event()),
      ]);
      expect(await rows('notification')).toHaveLength(1);
      expect(await new VotingCenterNotices(db, config).list(owner)).toEqual([
        expect.objectContaining({
          title: 'A DRep you follow voted',
          isRead: false,
          followedDrep: drep,
          followedAction: `${'d'.repeat(64)}#0`,
        }),
      ]);
      await expect(ingest('delivery-1', event(11))).rejects.toThrow('reused');
      expect(await rows('notification_adder_delivery')).toHaveLength(2);
    });

    it('rolls back inbox and pending sends, then correctly reapplies a vote', async () => {
      await subscriptions.add(owner, drep);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await ingest('delivery-1', event());
      expect(await rows('notification_telegram_job')).toHaveLength(1);
      await ingest('rollback-1', {
        type: 'input.rollback',
        payload: { slotNumber: 9, blockHash: 'e'.repeat(64) },
      });
      expect(await rows('notification')).toHaveLength(0);
      expect(await rows('notification_telegram_job')).toHaveLength(0);
      await ingest('delivery-2', event(11, 'f'.repeat(64)));
      expect(await rows('notification')).toHaveLength(1);
      expect(await rows('notification_telegram_job')).toHaveLength(1);
    });

    it('keeps canonical same-slot votes but removes competing forks at a rollback point', async () => {
      await subscriptions.add(owner, drep);
      await ingest('delivery-1', event());
      await ingest('rollback-1', {
        type: 'input.rollback',
        payload: { slotNumber: 10, blockHash: 'b'.repeat(64) },
      });
      expect(await rows('notification')).toHaveLength(1);
      await ingest('rollback-2', {
        type: 'input.rollback',
        payload: { slotNumber: 10, blockHash: 'e'.repeat(64) },
      });
      expect(await rows('notification')).toHaveLength(0);
    });

    it('only stores the vote; the queue job tells its followers', async () => {
      await subscriptions.add(owner, drep);
      await service.ingest('delivery-1', event());
      expect(await rows('notification')).toHaveLength(0);
      expect(
        await db.query('SELECT followers_done_at FROM notification_adder_vote'),
      ).toEqual([{ followers_done_at: null }]);
    });

    it('requires an unexpired single-use token and private chat possession', async () => {
      const token = tokenFrom(await service.beginTelegramLink(owner));
      await service.verifyTelegram({
        message: { ...update(token).message, from: { id: 999, is_bot: false } },
      });
      expect((await service.telegramStatus(owner)).connected).toBe(false);
      await service.verifyTelegram(update(token));
      await service.verifyTelegram(update(token, 999));
      expect((await rows('notification_telegram_link'))[0].chat_id).toBe('123');
      expect((await service.telegramStatus(other)).connected).toBe(false);
      const expired = tokenFrom(await service.beginTelegramLink(other));
      await db.query(
        "UPDATE notification_telegram_link SET expires_at = now() - interval '1 second' WHERE recipient = $1",
        [noticeRecipient(other)],
      );
      await service.verifyTelegram(update(expired, 999));
      expect((await service.telegramStatus(other)).connected).toBe(false);
    });

    it('rejects paused ingress and delivers an existing job only once after resume', async () => {
      await subscriptions.add(owner, drep);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await ingest('before-pause', event());
      const send = vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ ok: true })));
      vi.stubGlobal('fetch', send);

      runtimeConfig.isEnabled.mockReturnValue(false);
      await expect(ingest('during-pause', event())).rejects.toThrow('disabled');
      await service.deliverTelegram();
      expect(send).not.toHaveBeenCalled();
      expect(await rows('notification_adder_delivery')).toHaveLength(1);
      expect((await rows('notification_telegram_job'))[0]).toMatchObject({
        attempts: 0,
        sent_at: null,
      });

      // Enabled at tick entry and while claiming, but paused before fetch.
      runtimeConfig.isEnabled
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(true);
      await service.deliverTelegram();
      expect(send).not.toHaveBeenCalled();
      expect((await rows('notification_telegram_job'))[0]).toMatchObject({
        attempts: 0,
        sent_at: null,
        claimed_until: null,
      });

      runtimeConfig.isEnabled.mockReturnValue(true);
      await ingest('before-pause', event());
      await service.deliverTelegram();
      await service.deliverTelegram();
      expect(send).toHaveBeenCalledTimes(1);
      expect(await rows('notification_telegram_job')).toHaveLength(1);
      expect(
        (await rows('notification_telegram_job'))[0].sent_at,
      ).not.toBeNull();
    });

    it('queues only verified subscribers, retries failure, then records successful delivery', async () => {
      await subscriptions.add(owner, drep);
      await ingest('unverified', event());
      expect(await rows('notification_telegram_job')).toHaveLength(0);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await ingest('verified', event(11, 'f'.repeat(64)));
      const fetch = vi
        .fn<(url: string, init: RequestInit) => Promise<Response>>()
        .mockRejectedValueOnce(new Error('timeout'))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ ok: true }), { status: 200 }),
        );
      vi.stubGlobal('fetch', fetch);
      await service.deliverTelegram();
      expect((await rows('notification_telegram_job'))[0]).toMatchObject({
        attempts: 1,
        sent_at: null,
        last_error: 'Telegram delivery failed',
      });
      await db.query(
        'UPDATE notification_telegram_job SET next_attempt_at = now()',
      );
      await Promise.all([service.deliverTelegram(), service.deliverTelegram()]);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(JSON.parse(fetch.mock.calls[1][1]?.body as string)).toMatchObject({
        chat_id: '123',
      });
      expect(
        (await rows('notification_telegram_job'))[0].sent_at,
      ).not.toBeNull();
    });

    it('sends German to someone who chose it, English without a choice, and an older job as stored', async () => {
      await subscriptions.add(owner, drep);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      const texts: string[] = [];
      vi.stubGlobal('fetch', (_: string, init: RequestInit) => {
        texts.push((JSON.parse(init.body as string) as { text: string }).text);
        return Promise.resolve(new Response(JSON.stringify({ ok: true })));
      });
      const send = async (id: string, slot: number) => {
        const count = texts.length;
        await ingest(id, event(slot, String(slot % 10).repeat(64)));
        if (id === 'older')
          await db.query(
            "UPDATE notification_telegram_job SET content = NULL, message = 'Stored text' WHERE sent_at IS NULL",
          );
        for (let i = 0; i < 100 && texts.length === count; i++) {
          await service.deliverTelegram();
          await new Promise((resolve) => setTimeout(resolve, 5));
        }
        return texts.at(-1);
      };
      expect(await send('english', 11)).toMatch(/^A DRep you follow voted\n\n/);
      await setNotificationLocale(db, owner, 'de');
      expect(await send('german', 12)).toMatch(
        /^Ein DRep, dem du folgst, hat abgestimmt\n\n/,
      );
      expect(await send('older', 13)).toBe('Stored text');
    });

    it('unlink and unsubscribe both prevent future queued sends', async () => {
      await subscriptions.add(owner, drep);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await ingest('delivery-1', event());
      await service.unlinkTelegram(other);
      expect(await rows('notification_telegram_job')).toHaveLength(1);
      await subscriptions.remove(owner, drep);
      // Resubscription must not revive the cancelled backlog.
      await subscriptions.add(owner, drep);
      const fetch = vi.fn();
      vi.stubGlobal('fetch', fetch);
      await service.deliverTelegram();
      expect(fetch).not.toHaveBeenCalled();
      expect(await rows('notification_telegram_job')).toHaveLength(0);
      await subscriptions.add(owner, drep);
      await ingest('delivery-2', event(11, 'f'.repeat(64)));
      await service.unlinkTelegram(owner);
      expect(await rows('notification_telegram_job')).toHaveLength(0);
      expect((await service.telegramStatus(owner)).connected).toBe(false);
    });

    it('exposes exhausted deliveries and permits only their owner to retry', async () => {
      await subscriptions.add(owner, drep);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await ingest('delivery-1', event());
      await db.query('UPDATE notification_telegram_job SET attempts = 8');
      expect(await service.telegramStatus(owner)).toMatchObject({
        pending: 0,
        failed: 1,
      });
      expect(await service.retryTelegram(other)).toEqual({ retried: 0 });
      expect(await service.retryTelegram(owner)).toEqual({ retried: 1 });
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }))),
      );
      await service.deliverTelegram();
      expect(await service.telegramStatus(owner)).toMatchObject({
        pending: 0,
        failed: 0,
      });
    });

    it('serializes subscribe with the fanout lock', async () => {
      const runner = db.createQueryRunner();
      await runner.startTransaction();
      await runner.query('SELECT pg_advisory_xact_lock(1694, 557)');
      let complete = false;
      const added = subscriptions.add(owner, drep).then(() => {
        complete = true;
      });
      try {
        let waiting = 0;
        for (let attempt = 0; attempt < 100 && !waiting; attempt++) {
          const locks: { count: number }[] = await db.query(
            "SELECT count(*)::int AS count FROM pg_locks WHERE locktype = 'advisory' AND classid = 1694 AND objid = 557 AND NOT granted",
          );
          waiting = locks[0].count;
        }
        expect(waiting).toBeGreaterThan(0);
        expect(complete).toBe(false);
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
        await added;
      }
      expect(await subscriptions.list(owner)).toEqual([{ drep }]);
    });

    it('holds no lock or transaction while a Telegram send hangs', async () => {
      await subscriptions.add(owner, drep);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await ingest('delivery-1', event());
      const send = hangingSend();
      const delivery = service.deliverTelegram();
      await send.entered;
      try {
        // Neither a repeated tick nor a second process may claim the in-flight job.
        await service.deliverTelegram();
        await new AdderNotifications(
          db,
          config,
          runtimeConfig,
          new VotingCenterNotices(db, config),
        ).deliverTelegram();
        expect(send.fetch).toHaveBeenCalledTimes(1);
        const open: { count: number }[] = await db.query(
          `SELECT count(*)::int AS count FROM pg_stat_activity
          WHERE datname = current_database() AND pid <> pg_backend_pid()
          AND state LIKE 'idle in transaction%'`,
        );
        expect(open[0].count).toBe(0);
        expect(await within(subscriptions.add(other, drep))).toBe('done');
        expect(
          await within(ingest('delivery-2', event(11, 'f'.repeat(64)))),
        ).toBe('done');
        expect(await within(subscriptions.remove(owner, drep))).toBe('done');
        expect(await rows('notification_telegram_job')).toHaveLength(0);
      } finally {
        send.release(new Response(JSON.stringify({ ok: true })));
        await delivery;
      }
      // The cancelled job stays cancelled: the late result finds no row to mark.
      expect(await rows('notification_telegram_job')).toHaveLength(0);
      expect(await subscriptions.list(other)).toEqual([{ drep }]);
    });

    it('reports a claimed send as pending, keeps it from retry, then records it', async () => {
      await subscriptions.add(owner, drep);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await ingest('delivery-1', event());
      await db.query('UPDATE notification_telegram_job SET attempts = 7');
      const send = hangingSend();
      const delivery = service.deliverTelegram();
      await send.entered;
      try {
        expect(await service.telegramStatus(owner)).toMatchObject({
          pending: 1,
          failed: 0,
        });
        expect(await service.retryTelegram(owner)).toEqual({ retried: 0 });
      } finally {
        send.release(new Response(JSON.stringify({ ok: true })));
        await delivery;
      }
      const [job] = await rows('notification_telegram_job');
      expect(job).toMatchObject({
        attempts: 8,
        claimed_until: null,
        last_error: null,
      });
      expect(job.sent_at).not.toBeNull();
    });

    it('ignores a late result after the lease expired and another worker claimed the job', async () => {
      await subscriptions.add(owner, drep);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await ingest('delivery-1', event());
      const send = hangingSend();
      const delivery = service.deliverTelegram();
      await send.entered;
      try {
        await db.query(
          "UPDATE notification_telegram_job SET attempts = attempts + 1, claimed_until = now() + interval '30 seconds'",
        );
      } finally {
        send.release(new Response('{}', { status: 502 }));
        await delivery;
      }
      const [job] = await rows('notification_telegram_job');
      expect(job).toMatchObject({
        attempts: 2,
        sent_at: null,
        last_error: null,
      });
      expect(job.claimed_until).not.toBeNull();
    });

    it('reclaims a send whose worker died once its lease expires', async () => {
      await subscriptions.add(owner, drep);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await ingest('delivery-1', event());
      await db.query(
        "UPDATE notification_telegram_job SET attempts = 1, claimed_until = now() + interval '30 seconds'",
      );
      const fetch = vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ ok: true })));
      vi.stubGlobal('fetch', fetch);
      await service.deliverTelegram();
      expect(fetch).not.toHaveBeenCalled();
      await db.query(
        "UPDATE notification_telegram_job SET claimed_until = now() - interval '1 second'",
      );
      await service.deliverTelegram();
      expect(fetch).toHaveBeenCalledTimes(1);
      const [job] = await rows('notification_telegram_job');
      expect(job).toMatchObject({ attempts: 2, claimed_until: null });
      expect(job.sent_at).not.toBeNull();
    });

    it('does not conflate multiple key/script DRep votes in a single transaction', async () => {
      await subscriptions.add(owner, drep);
      await subscriptions.add(owner, script);
      const input = event();
      input.payload.votingProcedures.push({
        ...input.payload.votingProcedures[0],
        voterId: script,
        vote: 'No',
      });
      await ingest('multiple-dreps', input);
      expect(await rows('notification')).toHaveLength(2);
    });

    it('can link two verified roles to the same owned private chat without cross-account unlink', async () => {
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(other))),
      );
      expect((await service.telegramStatus(owner)).connected).toBe(true);
      expect((await service.telegramStatus(other)).connected).toBe(true);
      await service.unlinkTelegram(other);
      expect((await service.telegramStatus(owner)).connected).toBe(true);
      expect((await service.telegramStatus(other)).connected).toBe(false);
    });

    it('does not resurrect a fork from an old transport retry, but a new chain replay restores it', async () => {
      await subscriptions.add(owner, drep);
      await ingest('queue-1', event());
      await ingest('queue-2', {
        type: 'input.rollback',
        payload: { slotNumber: 9, blockHash: 'e'.repeat(64) },
      });
      await ingest('queue-1', event());
      expect(await rows('notification')).toHaveLength(0);
      await ingest('queue-3', event());
      expect(await rows('notification')).toHaveLength(1);
    });

    it('preserves pending jobs on same-chat verification and cancels them when destination changes', async () => {
      await subscriptions.add(owner, drep);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await ingest('delivery-1', event());
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      expect(await rows('notification_telegram_job')).toHaveLength(1);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner)), 999),
      );
      expect(await rows('notification_telegram_job')).toHaveLength(0);
      expect((await rows('notification_telegram_link'))[0].chat_id).toBe('999');
    });

    it('skips a busy worker tick instead of queuing an additional database connection', async () => {
      await subscriptions.add(owner, drep);
      await service.verifyTelegram(
        update(tokenFrom(await service.beginTelegramLink(owner))),
      );
      await ingest('delivery-1', event());
      const runner = db.createQueryRunner();
      await runner.startTransaction();
      await runner.query('SELECT pg_advisory_xact_lock(1694, 557)');
      const fetch = vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ ok: true })));
      vi.stubGlobal('fetch', fetch);
      try {
        await service.deliverTelegram();
        await new AdderNotifications(
          db,
          config,
          runtimeConfig,
          new VotingCenterNotices(db, config),
        ).deliverTelegram();
        expect(fetch).not.toHaveBeenCalled();
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
      await service.deliverTelegram();
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  },
);
