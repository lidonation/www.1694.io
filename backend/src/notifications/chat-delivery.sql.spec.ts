import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { VotingCenterNotices1796426000000 } from '../migrations/1796426000000-VotingCenterNotices';
import { NotificationSubscriptions1797001006000 } from '../migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../migrations/1797001007000-AdderNotifications';
import { DelegatedDrepVoteNotices1797001104000 } from '../migrations/1797001104000-DelegatedDrepVoteNotices';
import { NotificationPreferences1797001015000 } from '../migrations/1797001015000-NotificationPreferences';
import { DiscordNotifications1797001016754 } from '../migrations/1797001016754-DiscordNotifications';
import { SignalNotifications1797001107000 } from '../migrations/1797001107000-SignalNotifications';
import { GovernanceActionNotices1797001101000 } from '../migrations/1797001101000-GovernanceActionNotices';
import {
  CHAT_PACE,
  ChatDelivery,
  type ChatPace,
  type ChatSend,
} from './chat-delivery';
import { CHAT_MAX_ATTEMPTS } from './notification-lock';

const url = process.env.ADDER_TEST_DATABASE_URL;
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
  } finally {
    await runner.release();
  }
});
beforeEach(async () => {
  if (db.isInitialized)
    await db.query(
      'TRUNCATE notification_telegram_link, notification_telegram_job CASCADE',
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

describe.skipIf(!url)('Chat delivery batching (real PostgreSQL)', () => {
  it('drains 1,000 queued jobs in batches, each sent once, paced per channel', async () => {
    await seed(1000);
    const sent: { chat: string; at: number }[] = [];
    const send: ChatSend = (chat) => {
      sent.push({ chat, at: performance.now() });
      return Promise.resolve(true);
    };
    const delivery = new ChatDelivery(db, 'telegram', fast);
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

  it('claims at most one job per destination in a batch', async () => {
    await seed(3, 2);
    const chats: string[][] = [];
    const delivery = new ChatDelivery(db, 'telegram', fast);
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
    const delivery = new ChatDelivery(db, 'telegram', fast);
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
      expect(job.next_attempt_at.getTime()).toBeGreaterThan(
        Date.now() + 50_000,
      );
    }
    // The channel stays paused, even for jobs another process makes due.
    await db.query(
      'UPDATE notification_telegram_job SET next_attempt_at = now()',
    );
    const more: string[] = [];
    await tick(delivery, (chat) => {
      more.push(chat);
      return Promise.resolve(true);
    });
    expect(more).toEqual([]);
    // Another process honours the deferred jobs until their delay passes.
    const status = await delivery.status('r2');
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
    const delivery = new ChatDelivery(db, 'telegram', fast);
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

  it('pauses every process on a 429, not only the claimed batch', async () => {
    await seed(5);
    const a = new ChatDelivery(db, 'telegram', { batch: 2, perSecond: 2000 });
    let limited = false;
    await until(
      () => Boolean(limited),
      () =>
        tick(a, () => {
          limited = true;
          return Promise.resolve({ retryAfterMs: 60_000 });
        }),
    );
    for (const job of await jobs())
      expect(job.next_attempt_at.getTime()).toBeGreaterThan(
        Date.now() + 50_000,
      );
    const b = new ChatDelivery(db, 'telegram', fast);
    const sent: string[] = [];
    await tick(b, (chat) => {
      sent.push(chat);
      return Promise.resolve(true);
    });
    expect(sent).toEqual([]);
  });

  it('sends one batch at a time across processes', async () => {
    await seed(4);
    const a = new ChatDelivery(db, 'telegram', { batch: 2, perSecond: 2000 });
    const b = new ChatDelivery(db, 'telegram', fast);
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
    const a = new ChatDelivery(db, 'telegram', fast);
    const b = new ChatDelivery(db, 'telegram', fast);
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
    const delivery = new ChatDelivery(db, 'telegram', fast);
    let calls = 0;
    await until(
      () => Boolean(calls),
      () =>
        tick(delivery, () => {
          calls++;
          return Promise.resolve(false);
        }),
    );
    expect(await delivery.status('r1')).toMatchObject({
      pending: 0,
      failed: 1,
    });
  });
});
