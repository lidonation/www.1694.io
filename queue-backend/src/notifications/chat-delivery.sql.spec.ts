import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { VotingCenterNotices1796426000000 } from '../../../backend/src/migrations/1796426000000-VotingCenterNotices';
import { NotificationSubscriptions1797001006000 } from '../../../backend/src/migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../../../backend/src/migrations/1797001007000-AdderNotifications';
import { DelegatedDrepVoteNotices1797001104000 } from '../../../backend/src/migrations/1797001104000-DelegatedDrepVoteNotices';
import { NotificationPreferences1797001015000 } from '../../../backend/src/migrations/1797001015000-NotificationPreferences';
import { DiscordNotifications1797001016754 } from '../../../backend/src/migrations/1797001016754-DiscordNotifications';
import { SignalNotifications1797001107000 } from '../../../backend/src/migrations/1797001107000-SignalNotifications';
import { NotificationLanguage1797100001000 } from '../../../backend/src/migrations/1797100001000-NotificationLanguage';
import { GovernanceActionNotices1797001101000 } from '../../../backend/src/migrations/1797001101000-GovernanceActionNotices';
import { ChatJobDestinations1797001113000 } from '../../../backend/src/migrations/1797001113000-ChatJobDestinations';
import { ChatChannelPause1797300000000 } from '../../../backend/src/migrations/1797300000000-ChatChannelPause';
import {
  CHAT_PACE,
  ChatDelivery,
  type ChatPace,
  type ChatSend,
} from './chat-delivery';
import { ChatLinks } from './shared/chat-links';
import {
  CHAT_MAX_ATTEMPTS,
  NOTIFICATION_LOCK,
} from './shared/notification-lock';

const url =
  process.env.ADDER_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
// A database of its own: advisory locks are per database, so this spec's busy ticks
// never make other notification specs skip theirs.
const name = `test_chat_${randomUUID().replaceAll('-', '')}`;
const admin = new DataSource({ type: 'postgres', url });
const db = new DataSource({
  type: 'postgres',
  url: url && Object.assign(new URL(url), { pathname: `/${name}` }).toString(),
});

beforeAll(async () => {
  if (!url) return;
  await admin.initialize();
  await admin.query(`CREATE DATABASE ${name}`);
  await db.initialize();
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
    await new DiscordNotifications1797001016754().up(runner);
    await new GovernanceActionNotices1797001101000().up(runner);
    await new SignalNotifications1797001107000().up(runner);
    await new NotificationPreferences1797001015000().up(runner);
    await new ChatJobDestinations1797001113000().up(runner);
    await new NotificationLanguage1797100001000().up(runner);
    await new ChatChannelPause1797300000000().up(runner);
  } finally {
    await runner.release();
  }
});
beforeEach(async () => {
  if (db.isInitialized)
    await db.query(
      'TRUNCATE notification_telegram_link, notification_telegram_job, notification_chat_pause CASCADE',
    );
});
afterAll(async () => {
  if (db.isInitialized) await db.destroy();
  if (!admin.isInitialized) return;
  await admin.query(`DROP DATABASE IF EXISTS ${name}`);
  await admin.destroy();
});

/** Links `destinations` chats and queues `perChat` notice jobs for each. */
async function seed(destinations: number, perChat = 1) {
  await db.query(
    `INSERT INTO notification_telegram_link (recipient, chat_id)
     SELECT 'r' || n, 'c' || n FROM generate_series(1, $1) n`,
    [destinations],
  );
  await db.query(
    `INSERT INTO notification_telegram_job (recipient, chat_id, message, notice_key, event)
     SELECT 'r' || n, 'c' || n, 'm' || n || '-' || k, 'k' || n || '-' || k, 'new-action'
     FROM generate_series(1, $2) k, generate_series(1, $1) n ORDER BY k, n`,
    [destinations, perChat],
  );
}

const jobs = (): Promise<
  {
    chat_id: string;
    attempts: number;
    sent_at: Date | null;
    claimed_until: Date | null;
    next_attempt_at: Date;
  }[]
> =>
  db.query(
    'SELECT chat_id, attempts, sent_at, claimed_until, next_attempt_at FROM notification_telegram_job ORDER BY id',
  );

async function tick(delivery: ChatDelivery, send: ChatSend) {
  await delivery.deliver(() => true, send);
}

/** Repeats `step` until `done`, allowing for ticks another process skipped. */
async function until(done: () => boolean, step: () => Promise<unknown>) {
  const end = Date.now() + 20_000;
  while (!done() && Date.now() < end) {
    await step();
    if (!done()) await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const fast: ChatPace = { batch: 100, perSecond: 2000 };

describe('chat delivery pace', () => {
  it('delivers 1,000 jobs within provider limits in minutes', () => {
    // Every channel needs ten or fewer five-second ticks' worth of sends per 1,000 jobs,
    // and never more than one job per destination per tick.
    for (const pace of Object.values(CHAT_PACE)) {
      const tickSeconds = Math.max(5, pace.batch / pace.perSecond);
      const seconds = Math.ceil(1000 / pace.batch) * tickSeconds;
      expect(seconds).toBeLessThan(5 * 60);
    }
    expect(CHAT_PACE.telegram.perSecond).toBeLessThanOrEqual(30);
    // Two Discord requests per DM, under the 50 a second global limit.
    expect(CHAT_PACE.discord.perSecond * 2).toBeLessThanOrEqual(50);
    // Signal publishes no limit; stay at a few a second and honour its rate-limit replies.
    expect(CHAT_PACE.signal.perSecond).toBeLessThanOrEqual(5);
  });
});

// Slow disks push 1,000 paced sends past the default limit, and a test that times out
// leaves its loop claiming the next test's jobs.
describe.skipIf(!url)(
  'Chat delivery batching (real PostgreSQL)',
  { timeout: 30_000 },
  () => {
    it('drains 1,000 queued jobs in batches, each sent once, paced per channel', async () => {
      await seed(1000);
      const sent: { chat: string; at: number }[] = [];
      const send: ChatSend = (chat) => {
        sent.push({ chat, at: performance.now() });
        return Promise.resolve(true);
      };
      const delivery = new ChatDelivery(db, 'telegram', undefined, fast);
      let ticks = 0;
      await until(
        () => sent.length >= 1000,
        () => {
          ticks++;
          return tick(delivery, send);
        },
      );
      expect(sent).toHaveLength(1000);
      expect(new Set(sent.map((s) => s.chat)).size).toBe(1000);
      // Ten full batches.
      expect(ticks).toBeGreaterThanOrEqual(10);
      const gaps = sent
        .slice(1)
        .map((s, i) => s.at - sent[i].at)
        .filter((_, i) => (i + 1) % fast.batch !== 0);
      // Sends within a batch start no faster than the configured rate (timer slack allowed).
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      expect(mean).toBeGreaterThanOrEqual((1000 / fast.perSecond) * 0.9);
      expect((await jobs()).every((j) => j.sent_at && j.attempts === 1)).toBe(
        true,
      );
    });

    it('keeps the pace after a slow claim instead of catching up in a burst', async () => {
      await seed(5);
      const delivery = new ChatDelivery(db, 'telegram', undefined, {
        batch: 5,
        perSecond: 20,
      });
      const claim = delivery['claim'].bind(delivery) as (
        enabled: () => boolean,
      ) => Promise<never>;
      delivery['claim'] = async (enabled) => {
        const jobs = await claim(enabled);
        await new Promise((resolve) => setTimeout(resolve, 400));
        return jobs;
      };
      const at: number[] = [];
      await delivery.deliver(
        () => true,
        () => {
          at.push(performance.now());
          return Promise.resolve(true);
        },
      );
      expect(at).toHaveLength(5);
      // Four gaps of 50 ms, allowing for timer slack.
      expect(at[4] - at[0]).toBeGreaterThan(150);
    });

    it('claims at most one job per destination in a batch', async () => {
      await seed(3, 2);
      const chats: string[][] = [];
      const delivery = new ChatDelivery(db, 'telegram', undefined, fast);
      for (let i = 0; i < 100 && chats.flat().length < 6; i++) {
        const batch: string[] = [];
        await tick(delivery, (chat) => {
          batch.push(chat);
          return Promise.resolve(true);
        });
        if (batch.length) chats.push(batch);
      }
      expect(chats.flat()).toHaveLength(6);
      for (const batch of chats) expect(new Set(batch).size).toBe(batch.length);
    });

    it('slows the channel on a 429 without spending attempts or parking jobs', async () => {
      await seed(5);
      // Park-adjacent: one job is a single attempt away from parking.
      await db.query(
        `UPDATE notification_telegram_job SET attempts = $1 WHERE chat_id = 'c1'`,
        [CHAT_MAX_ATTEMPTS - 1],
      );
      const delivery = new ChatDelivery(db, 'telegram', undefined, fast);
      const calls: string[] = [];
      await until(
        () => Boolean(calls.length),
        () =>
          tick(delivery, (chat) => {
            calls.push(chat);
            return Promise.resolve(
              calls.length === 2 ? { retryAfterMs: 60_000 } : true,
            );
          }),
      );
      // Sends stop at the rate-limited job; it and the rest of the batch are handed back.
      expect(calls).toEqual(['c1', 'c2']);
      const after = await jobs();
      expect(after[0]).toMatchObject({ attempts: CHAT_MAX_ATTEMPTS - 1 + 1 });
      expect(after[0].sent_at).not.toBeNull();
      for (const job of after.slice(1)) {
        expect(job).toMatchObject({
          attempts: 0,
          sent_at: null,
          claimed_until: null,
        });
      }
      const more: string[] = [];
      const accept: ChatSend = (chat) => {
        more.push(chat);
        return Promise.resolve(true);
      };
      expect(await delivery.deliver(() => true, accept)).toEqual({
        skipped: 'rate-limited',
      });
      expect(more).toEqual([]);
      // Its owner still sees a waiting message, not a failed one.
      const status = await new ChatLinks(db, 'telegram').status('r2');
      expect(status).toMatchObject({ pending: 1, failed: 0 });
    });

    it('does not starve other chats behind one chat with a long queue', async () => {
      await db.query(
        `INSERT INTO notification_telegram_link (recipient, chat_id)
       SELECT 'r' || n, 'c' || n FROM generate_series(1, 4) n`,
      );
      await db.query(
        `INSERT INTO notification_telegram_job (recipient, chat_id, message, notice_key, event)
       SELECT 'r1', 'c1', 'm' || k, 'k1-' || k, 'new-action' FROM generate_series(1, 500) k`,
      );
      await db.query(
        `INSERT INTO notification_telegram_job (recipient, chat_id, message, notice_key, event)
       SELECT 'r' || n, 'c' || n, 'm', 'k' || n, 'new-action' FROM generate_series(2, 4) n`,
      );
      const delivery = new ChatDelivery(db, 'telegram', undefined, fast);
      const batch: string[] = [];
      await until(
        () => Boolean(batch.length),
        () =>
          tick(delivery, (chat) => {
            batch.push(chat);
            return Promise.resolve(true);
          }),
      );
      expect(batch).toEqual(['c1', 'c2', 'c3', 'c4']);
    });

    it('makes the other pod wait after a 429, for queued and new messages alike', async () => {
      await seed(5);
      const a = new ChatDelivery(db, 'telegram', undefined, {
        batch: 2,
        perSecond: 2000,
      });
      expect(
        await a.deliver(
          () => true,
          () => Promise.resolve({ retryAfterMs: 60_000 }),
        ),
      ).toEqual({
        sent: 0,
        retrying: 0,
        parked: 0,
        unreachable: 0,
        returned: 2,
        reason: 'rate-limited',
      });
      await db.query(
        `INSERT INTO notification_telegram_job (recipient, chat_id, message, notice_key, event)
       VALUES ('r1', 'c1', 'later', 'later', 'new-action')`,
      );
      const b = new ChatDelivery(db, 'telegram', undefined, fast);
      const sent: string[] = [];
      const send: ChatSend = (chat) => {
        sent.push(chat);
        return Promise.resolve(true);
      };
      expect(await b.deliver(() => true, send)).toEqual({
        skipped: 'rate-limited',
      });
      // A shorter delay named later never cuts the pause short.
      await b['pause'](1);
      expect(await b.deliver(() => true, send)).toEqual({
        skipped: 'rate-limited',
      });
      // Another channel is not held back.
      expect(
        await new ChatDelivery(db, 'discord').deliver(() => true, send),
      ).toEqual({ skipped: 'nothing-due' });
      expect(sent).toEqual([]);

      await db.query(
        "UPDATE notification_chat_pause SET paused_until = now() - interval '1 second'",
      );
      expect(await b.deliver(() => true, send)).toMatchObject({ sent: 5 });
    });

    it('sends one batch at a time across processes', async () => {
      await seed(4);
      const a = new ChatDelivery(db, 'telegram', undefined, {
        batch: 2,
        perSecond: 2000,
      });
      const b = new ChatDelivery(db, 'telegram', undefined, fast);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let claimed!: () => void;
      const started = new Promise<void>((resolve) => (claimed = resolve));
      const inA: string[] = [];
      const running = until(
        () => inA.length > 0,
        () =>
          tick(a, async (chat) => {
            inA.push(chat);
            claimed();
            await gate;
            return true;
          }),
      );
      await started;
      const inB: string[] = [];
      for (let i = 0; i < 20; i++)
        await tick(b, (chat) => {
          inB.push(chat);
          return Promise.resolve(true);
        });
      release();
      await running;
      expect(inB).toEqual([]);
    });

    it('never sends a job twice when two processes deliver concurrently', async () => {
      await seed(300);
      const sent: string[] = [];
      const send: ChatSend = (chat) => {
        sent.push(chat);
        return new Promise((resolve) => setTimeout(() => resolve(true), 1));
      };
      const a = new ChatDelivery(db, 'telegram', undefined, fast);
      const b = new ChatDelivery(db, 'telegram', undefined, fast);
      await until(
        () => sent.length >= 300,
        () => Promise.all([tick(a, send), tick(b, send)]),
      );
      expect(sent).toHaveLength(300);
      expect(new Set(sent).size).toBe(300);
    });

    it('keeps failure backoff and parking for jobs the provider rejects', async () => {
      await seed(1);
      await db.query('UPDATE notification_telegram_job SET attempts = $1', [
        CHAT_MAX_ATTEMPTS - 1,
      ]);
      const delivery = new ChatDelivery(db, 'telegram', undefined, fast);
      let calls = 0;
      await until(
        () => Boolean(calls),
        () =>
          tick(delivery, () => {
            calls++;
            return Promise.resolve(false);
          }),
      );
      expect(await new ChatLinks(db, 'telegram').status('r1')).toMatchObject({
        pending: 0,
        failed: 1,
      });
    });

    it('tries the whole batch when the provider is out of reach for one message', async () => {
      await seed(3);
      await db.query(
        `UPDATE notification_telegram_job SET attempts = $1 WHERE chat_id = 'c3'`,
        [CHAT_MAX_ATTEMPTS - 1],
      );
      const run = await new ChatDelivery(
        db,
        'telegram',
        undefined,
        fast,
      ).deliver(
        () => true,
        (chat) =>
          chat === 'c2'
            ? Promise.resolve(true)
            : Promise.reject(new Error(`timeout for ${chat}`)),
      );
      expect(run).toEqual({
        sent: 1,
        retrying: 1,
        parked: 1,
        unreachable: 2,
        returned: 0,
      });
      const stored: { last_error: string | null }[] = await db.query(
        'SELECT last_error FROM notification_telegram_job ORDER BY id',
      );
      expect(stored.map(({ last_error }) => last_error)).toEqual([
        'Telegram delivery failed',
        null,
        'Telegram delivery failed',
      ]);
    });

    it('hands the rest back unspent when switched off during a batch', async () => {
      await seed(3);
      let on = true;
      const delivery = new ChatDelivery(db, 'telegram', undefined, fast);
      expect(
        await delivery.deliver(
          () => on,
          () => {
            on = false;
            return Promise.resolve(true);
          },
        ),
      ).toMatchObject({ sent: 1, returned: 2, reason: 'switched-off' });
      expect((await jobs()).map(({ attempts }) => attempts)).toEqual([1, 0, 0]);
      expect((await jobs()).every((job) => job.claimed_until === null)).toBe(
        true,
      );
    });

    it('ignores a late result after its lease passed to another worker', async () => {
      await seed(1);
      await new ChatDelivery(db, 'telegram', undefined, fast).deliver(
        () => true,
        async () => {
          await db.query(
            "UPDATE notification_telegram_job SET attempts = attempts + 1, claimed_until = now() + interval '30 seconds'",
          );
          return false;
        },
      );
      const [job] = await jobs();
      expect(job).toMatchObject({ attempts: 2, sent_at: null });
      expect(job.claimed_until).not.toBeNull();
    });

    it('reclaims a send whose worker died once its lease expires', async () => {
      await seed(1);
      await db.query(
        "UPDATE notification_telegram_job SET attempts = 1, claimed_until = now() + interval '30 seconds'",
      );
      const delivery = new ChatDelivery(db, 'telegram', undefined, fast);
      const send = () => Promise.resolve(true);
      expect(await delivery.deliver(() => true, send)).toEqual({
        skipped: 'nothing-due',
      });
      await db.query(
        "UPDATE notification_telegram_job SET claimed_until = now() - interval '1 second'",
      );
      expect(await delivery.deliver(() => true, send)).toMatchObject({
        sent: 1,
      });
      expect((await jobs())[0]).toMatchObject({ attempts: 2 });
    });

    it('holds no lock or transaction while a send hangs, and an unlink then wins', async () => {
      await seed(1);
      const links = new ChatLinks(db, 'telegram');
      await new ChatDelivery(db, 'telegram', undefined, fast).deliver(
        () => true,
        async () => {
          const [open]: { count: number }[] = await db.query(
            `SELECT count(*)::int AS count FROM pg_stat_activity
           WHERE datname = current_database() AND pid <> pg_backend_pid()
           AND state LIKE 'idle in transaction%'`,
          );
          expect(open.count).toBe(0);
          // Pending, not failed, and not open to retry while it is being sent.
          expect(await links.status('r1')).toMatchObject({
            pending: 1,
            failed: 0,
          });
          expect(await links.retry('r1')).toEqual({ retried: 0 });
          await links.unlink('r1');
          return true;
        },
      );
      expect(await jobs()).toEqual([]);
    });

    it('skips a busy run instead of queuing an additional database connection', async () => {
      await seed(1);
      const delivery = new ChatDelivery(db, 'telegram', undefined, fast);
      const send = () => Promise.resolve(true);
      const runner = db.createQueryRunner();
      await runner.startTransaction();
      try {
        await runner.query(NOTIFICATION_LOCK);
        expect(await delivery.deliver(() => true, send)).toEqual({
          skipped: 'busy',
        });
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
      expect(await delivery.deliver(() => true, send)).toMatchObject({
        sent: 1,
      });
    });
  },
);

describe.skipIf(!url)('One message per vote per chat (real PostgreSQL)', () => {
  const action = `${'a'.repeat(64)}#0`;
  const drep = 'voting-center:drep:d1';
  const delegator = 'voting-center:delegator:s1';

  beforeEach(() =>
    db.query(
      'TRUNCATE notification_adder_vote, notification_subscription, notification_recipient, notification_preference CASCADE',
    ),
  );

  /** Stores a vote; `delegatorsDone` says whether its delegator notices were decided. */
  const vote = async (id: string, voter: string, delegatorsDone: boolean) => {
    await db.query(
      `INSERT INTO notification_adder_vote (id, block_hash, slot, drep, action_id, vote, delegators_done_at)
       VALUES ($1, 'b', 1, $2, $3, 'No', CASE WHEN $4 THEN now() END)`,
      [id, voter, action, delegatorsDone],
    );
  };
  const link = async (recipient: string, chat: string) => {
    await db.query(
      'INSERT INTO notification_telegram_link (recipient, chat_id) VALUES ($1, $2)',
      [recipient, chat],
    );
    await db.query(
      `INSERT INTO notification_recipient (recipient, role, credential)
       VALUES ($1, split_part($1, ':', 2), split_part($1, ':', 3))`,
      [recipient],
    );
  };
  const follow = async (
    recipient: string,
    chat: string,
    event: string,
    voter = 'drep1a',
  ) => {
    await db.query(
      'INSERT INTO notification_subscription VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [recipient, voter],
    );
    await db.query(
      `INSERT INTO notification_telegram_job (recipient, chat_id, message, event_id)
       VALUES ($1, $2, $3, $4)`,
      [recipient, chat, `followed ${voter}`, event],
    );
  };
  const notice = (recipient: string, chat: string, message: string) =>
    db.query(
      `INSERT INTO notification_telegram_job (recipient, chat_id, message, notice_key, event)
       VALUES ($1, $2, $3, $4, 'delegated-drep-vote')`,
      [recipient, chat, message, `drep-vote:tx1:${action}`],
    );
  const drain = async () => {
    const sent: string[] = [];
    const delivery = new ChatDelivery(db, 'telegram', undefined, fast);
    for (let i = 0; i < 5; i++)
      await tick(delivery, (chat, message) => {
        sent.push(`${chat}: ${message}`);
        return Promise.resolve(true);
      });
    return sent;
  };
  const id = `b1:tx1:drep1a:${action}`;

  it('tells two identities sharing a chat once, and separate chats each', async () => {
    await vote(id, 'drep1a', true);
    await link(drep, 'shared');
    await link(delegator, 'shared');
    await link('voting-center:spo:p1', 'other');
    await follow(drep, 'shared', id);
    await follow(delegator, 'shared', id);
    await follow('voting-center:spo:p1', 'other', id);
    expect((await drain()).sort()).toEqual([
      'other: followed drep1a',
      'shared: followed drep1a',
    ]);
  });

  it('does not repeat a vote queued after the chat was already told', async () => {
    await vote(id, 'drep1a', true);
    await link(drep, 'shared');
    await link(delegator, 'shared');
    await follow(drep, 'shared', id);
    expect(await drain()).toHaveLength(1);
    await follow(delegator, 'shared', id);
    expect(await drain()).toEqual([]);
  });

  it('holds the follower message until the delegator notice is decided, then sends only that notice', async () => {
    await vote(id, 'drep1a', false);
    await link(drep, 'shared');
    await link(delegator, 'shared');
    await follow(drep, 'shared', id);
    expect(await drain()).toEqual([]);
    await notice(delegator, 'shared', 'your DRep voted');
    await db.query(
      'UPDATE notification_adder_vote SET delegators_done_at = now()',
    );
    expect(await drain()).toEqual(['shared: your DRep voted']);
  });

  it('sends the follower message when no delegator notice came', async () => {
    await vote(id, 'drep1a', false);
    await link(delegator, 'shared');
    await follow(delegator, 'shared', id);
    expect(await drain()).toEqual([]);
    await db.query(
      'UPDATE notification_adder_vote SET delegators_done_at = now()',
    );
    expect(await drain()).toEqual(['shared: followed drep1a']);
  });

  it('stops holding after two minutes', async () => {
    await vote(id, 'drep1a', false);
    await link(delegator, 'shared');
    await follow(delegator, 'shared', id);
    await db.query(
      "UPDATE notification_telegram_job SET next_attempt_at = now() - interval '3 minutes'",
    );
    expect(await drain()).toEqual(['shared: followed drep1a']);
  });

  it('holds nothing for a chat that takes no delegator notices', async () => {
    await vote(id, 'drep1a', false);
    await link(drep, 'plain');
    await follow(drep, 'plain', id);
    await link(delegator, 'muted');
    await db.query(
      `INSERT INTO notification_preference (recipient, event, channel, enabled)
       VALUES ($1, 'delegated-drep-vote', 'telegram', false)`,
      [delegator],
    );
    await follow(delegator, 'muted', id);
    expect((await drain()).sort()).toEqual([
      'muted: followed drep1a',
      'plain: followed drep1a',
    ]);
  });

  it('keeps delegator notices that say different things, and drops identical ones', async () => {
    await vote(id, 'drep1a', true);
    for (const n of [1, 2, 3])
      await link(`voting-center:delegator:s${n}`, 'shared');
    await notice('voting-center:delegator:s1', 'shared', 'as you answered');
    await notice('voting-center:delegator:s2', 'shared', 'as you answered');
    await notice('voting-center:delegator:s3', 'shared', 'against your answer');
    expect(await drain()).toEqual([
      'shared: as you answered',
      'shared: against your answer',
    ]);
  });

  it('keeps a followed vote when another DRep voted in the same transaction', async () => {
    const other = `b1:tx1:drep1b:${action}`;
    await vote(id, 'drep1a', true);
    await vote(other, 'drep1b', true);
    await link(delegator, 'shared');
    await notice(delegator, 'shared', 'your DRep voted');
    await follow(delegator, 'shared', other, 'drep1b');
    expect(await drain()).toEqual([
      'shared: your DRep voted',
      'shared: followed drep1b',
    ]);
  });

  it('sends the follower message when the delegator notice covering it parks', async () => {
    await vote(id, 'drep1a', true);
    await link(delegator, 'shared');
    await follow(delegator, 'shared', id);
    await notice(delegator, 'shared', 'your DRep voted');
    const delivery = new ChatDelivery(db, 'telegram', undefined, fast);
    const sent: string[] = [];
    for (let i = 0; i < 2 * CHAT_MAX_ATTEMPTS + 2; i++) {
      await tick(delivery, (_chat, message) => {
        if (message === 'your DRep voted') return Promise.resolve(false);
        sent.push(message);
        return Promise.resolve(true);
      });
      await db.query(
        'UPDATE notification_telegram_job SET next_attempt_at = now(), claimed_until = NULL WHERE sent_at IS NULL',
      );
    }
    expect(sent).toEqual(['followed drep1a']);
  });

  it('still sends from the second identity when the first one is parked', async () => {
    await vote(id, 'drep1a', true);
    await link(drep, 'shared');
    await link(delegator, 'shared');
    await follow(drep, 'shared', id);
    await db.query('UPDATE notification_telegram_job SET attempts = $1', [
      CHAT_MAX_ATTEMPTS,
    ]);
    await follow(delegator, 'shared', id);
    expect(await drain()).toEqual(['shared: followed drep1a']);
  });
});
