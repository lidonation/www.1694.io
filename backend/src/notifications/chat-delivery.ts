import { Logger } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { CHAT_CHANNELS, type ChatChannel } from './chat-channels';
import {
  CHAT_CLAIM_SECONDS,
  CHAT_MAX_ATTEMPTS,
  CHAT_SEND_TIMEOUT_MS,
  NOTIFICATION_LOCK,
  NOTIFICATION_TRY_LOCK,
} from './notification-lock';
import { preferenceAllows } from './notification-preferences';
import type { MessageLocale } from '../entity-messages/entity-message.contract';
import { renderNotice, type NoticeContent } from './notice-content';
import { chatText } from './chat-text';

type ChatJob = {
  id: string;
  destination: string;
  /** English, sent when the notice has no content or its kind is unknown here. */
  message: string;
  content: NoticeContent | null;
  locale: MessageLocale | null;
  attempts: number;
};

/**
 * Resolves true only when the remote service accepted the message, or
 * `{ retryAfterMs }` when it rate-limited the request (HTTP 429).
 */
export type ChatSend = (
  destination: string,
  message: string,
) => Promise<boolean | RateLimited>;

export type RateLimited = { retryAfterMs: number };

/** Per-channel throughput: jobs claimed per tick and sends started per second. */
export type ChatPace = { batch: number; perSecond: number };

// Kept below each provider's published bot limits. Telegram allows about 30 messages a
// second overall and one a second per chat; Discord allows 50 requests a second
// globally and each DM costs two requests (open channel, post message). A batch holds
// at most one job per destination, so no chat receives two messages in one batch.
export const CHAT_PACE: Record<ChatChannel, ChatPace> = {
  telegram: { batch: 100, perSecond: 20 },
  discord: { batch: 40, perSecond: 8 },
  // Signal publishes no limits and challenges accounts that send in bursts: a few messages
  // a second, and its rate-limit replies pause the channel for the delay they name.
  signal: { batch: 50, perSecond: 4 },
};

// A send may start only while its lease still covers it plus a full timeout (Discord
// makes two timed calls per send), so a live send is never claimed twice.
const SEND_WINDOW_MS = CHAT_CLAIM_SECONDS * 1000 - 3 * CHAT_SEND_TIMEOUT_MS;
const MAX_RETRY_AFTER_MS = 3600_000;

/** Reads a provider 429's retry delay from a JSON `retry_after` (seconds) or header. */
export async function rateLimited(
  response: Response,
): Promise<RateLimited | null> {
  if (response.status !== 429) return null;
  let seconds = Number(response.headers.get('retry-after'));
  try {
    const body = (await response.clone().json()) as {
      retry_after?: unknown;
      parameters?: { retry_after?: unknown };
    };
    const value = body?.parameters?.retry_after ?? body?.retry_after;
    if (typeof value === 'number') seconds = value;
  } catch {
    // Bodies are never logged; a missing delay falls back below.
  }
  const ms = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 5000;
  return { retryAfterMs: Math.min(MAX_RETRY_AFTER_MS, Math.ceil(ms)) };
}

const isRateLimited = (r: boolean | RateLimited): r is RateLimited =>
  typeof r === 'object' && r !== null;

// A claimed job counts as pending until its lease ends, even on its final attempt.
const claimed = 'claimed_until > now()';
const followedVote = "'followed-drep-vote'";
const delegatedVote = "'delegated-drep-vote'";
// How long a followed-vote message waits for the delegator notice about the same vote,
// which is written a tick later and says more. Counted from when the message was due.
const FOLLOWED_VOTE_HOLD_SECONDS = 120;

/** The verified-destination job queue shared by every personal chat channel. */
export class ChatDelivery {
  private readonly logger: Logger;
  private readonly table: (typeof CHAT_CHANNELS)[ChatChannel];
  private delivering = false;
  // Epoch ms before which this channel sends nothing after a provider 429.
  private pausedUntil = 0;

  constructor(
    private readonly db: DataSource,
    readonly channel: ChatChannel,
    private readonly pace: ChatPace = CHAT_PACE[channel],
    private readonly origin?: string,
  ) {
    this.table = CHAT_CHANNELS[channel];
    this.logger = new Logger(`${this.table.label}Delivery`);
  }

  /** Queues one job per linked subscriber; runs inside the ingest transaction. */
  queue(
    db: EntityManager,
    ids: string[],
    dreps: string[],
    messages: string[],
    contents: NoticeContent[],
  ) {
    const { job, link, destination } = this.table;
    return db.query(
      `INSERT INTO ${job} (recipient, event_id, ${destination}, message, content)
      SELECT s.recipient, v.id, l.${destination}, v.message, v.content
      FROM unnest($1::text[], $2::text[], $3::text[], $4::jsonb[]) AS v(id, drep, message, content)
      JOIN notification_subscription s ON s.drep = v.drep
      JOIN ${link} l ON l.recipient = s.recipient
      WHERE l.${destination} IS NOT NULL
      AND ${preferenceAllows('s.recipient', followedVote, this.channel)}
      ON CONFLICT DO NOTHING`,
      [ids, dreps, messages, contents.map((c) => JSON.stringify(c))],
    );
  }

  async status(recipient: string) {
    const { job } = this.table;
    const row = await this.readLink(recipient);
    const counts: { pending: number; failed: number }[] = await this.db.query(
      `SELECT
      count(*) FILTER (WHERE sent_at IS NULL AND (attempts < $2 OR ${claimed}))::int AS pending,
      count(*) FILTER (WHERE sent_at IS NULL AND attempts >= $2 AND NOT coalesce(${claimed}, false))::int AS failed
      FROM ${job} WHERE recipient = $1`,
      [recipient, CHAT_MAX_ATTEMPTS],
    );
    return {
      connected: Boolean(row?.destination),
      ...(this.table.consent && {
        consentPending: Boolean(row?.pending),
      }),
      pending: counts[0]?.pending ?? 0,
      failed: counts[0]?.failed ?? 0,
    };
  }

  /** The verified destination of `recipient`, if linked. */
  async destination(recipient: string): Promise<string | null> {
    return (await this.readLink(recipient))?.destination ?? null;
  }

  private async readLink(recipient: string) {
    const { link, destination, secret } = this.table;
    const rows: { destination: string | null; pending: boolean }[] =
      await this.db.query(
        `SELECT ${destination} AS destination, ${secret} IS NOT NULL AS pending FROM ${link} WHERE recipient = $1`,
        [recipient],
      );
    return rows[0];
  }

  async retry(recipient: string) {
    const jobs: { id: string }[] = await this.db.query(
      `WITH retried AS (UPDATE ${this.table.job}
      SET attempts = 0, last_error = NULL, next_attempt_at = now(), claimed_until = NULL
      WHERE recipient = $1 AND sent_at IS NULL AND attempts >= $2
      AND NOT coalesce(${claimed}, false) RETURNING id) SELECT id FROM retried`,
      [recipient, CHAT_MAX_ATTEMPTS],
    );
    return { retried: jobs.length };
  }

  /** Starts or replaces a pending verification, keeping any verified destination. */
  async begin(recipient: string, secretHash: string) {
    await this.db.query(
      `INSERT INTO ${this.table.link} (recipient, ${this.table.secret}, expires_at)
      VALUES ($1,$2,now() + interval '10 minutes') ON CONFLICT (recipient)
      DO UPDATE SET ${this.table.secret} = EXCLUDED.${this.table.secret}, expires_at = EXCLUDED.expires_at`,
      [recipient, secretHash],
    );
  }

  /** Spends an unexpired single-use secret issued to `recipient`, without linking yet. */
  async consume(recipient: string, secretHash: string) {
    const { link, secret } = this.table;
    // A spent digest cannot be replayed. A new consent replaces the marker,
    // preventing an older exchange from overwriting the new destination.
    const marker = `spent:${secretHash}`;
    const rows: { recipient: string }[] = await this.db.query(
      `WITH used AS (UPDATE ${link} SET ${secret} = $3
      WHERE recipient = $1 AND ${secret} = $2 AND expires_at > now() RETURNING recipient)
      SELECT recipient FROM used`,
      [recipient, secretHash, marker],
    );
    return rows.length ? marker : null;
  }

  /**
   * Records a destination only for the current unexpired token or exchange marker
   * and cancels unsent jobs addressed to an older destination. Returns the linked
   * recipient, or null when nothing was linked.
   */
  async verify(
    secretHash: string,
    destination: string,
    recipient?: string,
  ): Promise<string | null> {
    const { job, link, secret } = this.table;
    return this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const linked: { recipient: string }[] = await db.query(
        `WITH linked AS (UPDATE ${link}
        SET ${this.table.destination} = $1, ${secret} = NULL, expires_at = NULL
        WHERE ${secret} = $2 AND expires_at > now()
        AND ($3::text IS NULL OR recipient = $3) RETURNING recipient)
        SELECT recipient FROM linked`,
        [destination, secretHash, recipient ?? null],
      );
      if (linked.length)
        await db.query(
          `DELETE FROM ${job} WHERE recipient = $1 AND ${this.table.destination} <> $2 AND sent_at IS NULL`,
          [linked[0].recipient, destination],
        );
      return linked[0]?.recipient ?? null;
    });
  }

  async unlink(recipient: string) {
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      await this.cancelUnsent(db, recipient);
      await db.query(`DELETE FROM ${this.table.link} WHERE recipient = $1`, [
        recipient,
      ]);
    });
  }

  cancelUnsent(db: EntityManager, recipient: string) {
    return db.query(
      `DELETE FROM ${this.table.job} WHERE recipient = $1 AND sent_at IS NULL`,
      [recipient],
    );
  }

  /**
   * Claims up to one batch of due jobs (one per destination) and sends them paced
   * within the provider's limits. Overlapping ticks in this process are skipped, and a
   * 429 pauses the whole channel until the provider's retry delay has passed.
   */
  async deliver(enabled: () => boolean, send: ChatSend) {
    if (this.delivering || Date.now() < this.pausedUntil) return;
    this.delivering = true;
    try {
      const started = Date.now();
      const jobs = await this.claim(enabled);
      const gap = 1000 / this.pace.perSecond;
      for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i];
        if (i > 0) await sleep(started + i * gap - Date.now());
        // Out of lease budget or paused: hand the rest back without spending attempts.
        if (Date.now() - started > SEND_WINDOW_MS || !enabled()) {
          await this.release(jobs.slice(i));
          return;
        }
        const limited = await this.send(send, job);
        if (limited) {
          this.pausedUntil = Date.now() + limited.retryAfterMs;
          this.logger.warn(
            `${this.table.label} rate limited; pausing ${limited.retryAfterMs}ms`,
          );
          await this.release(jobs.slice(i), limited.retryAfterMs);
          await this.defer(limited.retryAfterMs);
          return;
        }
      }
    } finally {
      this.delivering = false;
    }
  }

  // Several identities (a DRep and a delegator role, or two wallets) may link the same
  // chat. Drops every unsent job that would tell a chat something it was already told or
  // is about to be: the same vote, the same notice (compared by its
  // stored English text, whatever language each is sent in), or a followed vote
  // that a delegator notice covers. That notice's key (`voteKey`) names no DRep, so it
  // covers nothing when another DRep voted on the action in the same transaction.
  // A job is only dropped once the job covering it was sent; while that one is still
  // pending, claim() skips the repeat instead, so it goes out if the other one parks.
  private dropRepeats(db: EntityManager) {
    const { job } = this.table;
    return db.query(
      `DELETE FROM ${job} j WHERE j.sent_at IS NULL
      AND (j.claimed_until IS NULL OR j.claimed_until <= now())
      AND ${this.coveredBy('j', 'k.sent_at IS NOT NULL')}`,
    );
  }

  /** SQL: another job `k` of the same chat, matching `kState`, tells what `j` would. */
  private coveredBy(j: string, kState: string) {
    const { job, destination } = this.table;
    return `EXISTS (SELECT 1 FROM ${job} k
        WHERE k.${destination} = ${j}.${destination} AND k.id <> ${j}.id AND (${kState})
        AND (((k.sent_at IS NOT NULL OR k.id < ${j}.id) AND (k.event_id = ${j}.event_id
            OR (k.notice_key = ${j}.notice_key AND k.message = ${j}.message)))
          OR (k.notice_key = 'drep-vote:' || split_part(${j}.event_id, ':', 2) || ':' || split_part(${j}.event_id, ':', 4)
            AND NOT EXISTS (SELECT 1 FROM notification_adder_vote v
              JOIN notification_adder_vote o ON o.slot = v.slot AND o.action_id = v.action_id AND o.drep <> v.drep
              WHERE v.id = ${j}.event_id AND split_part(o.id, ':', 2) = split_part(v.id, ':', 2)))))`;
  }

  // A short transaction under the shared lock: drop jobs whose destination or
  // subscription is gone and repeats of another job, then lease a batch with at most one job per destination.
  // Attempts count at claim time, so a worker that dies mid-send still moves its jobs
  // towards parking.
  private async claim(enabled: () => boolean): Promise<ChatJob[]> {
    const { job, link, destination } = this.table;
    return this.db.transaction(async (db) => {
      // Skip busy ticks across processes rather than accumulating pool waiters.
      const locks: { acquired: boolean }[] = await db.query(
        NOTIFICATION_TRY_LOCK,
      );
      if (!locks[0].acquired || !enabled()) return [];
      // Vote jobs need the subscription that queued them; notice jobs only the link.
      await db.query(`DELETE FROM ${job} j WHERE sent_at IS NULL AND (CASE
        WHEN j.event_id IS NOT NULL THEN NOT EXISTS (
          SELECT 1 FROM ${link} l
          JOIN notification_subscription s ON s.recipient = l.recipient
          JOIN notification_adder_vote v ON v.drep = s.drep
          WHERE l.recipient = j.recipient AND l.${destination} = j.${destination} AND v.id = j.event_id)
        ELSE NOT EXISTS (
          SELECT 1 FROM ${link} l
          WHERE l.recipient = j.recipient AND l.${destination} = j.${destination})
        END)`);
      await this.dropRepeats(db);
      if (!enabled()) return [];
      // One batch is in flight per channel across processes, so provider limits hold
      // however many processes deliver. Take the oldest due job of each destination
      // over the whole queue, so one long chat queue never shrinks the batch; the
      // try-lock serialises claims and the update re-checks each row it leases.
      const jobs: ChatJob[] = await db.query(
        `WITH picked AS (SELECT id FROM (SELECT DISTINCT ON (${destination}) id
          FROM ${job} due WHERE sent_at IS NULL AND next_attempt_at <= now()
          AND attempts < $1 AND (claimed_until IS NULL OR claimed_until <= now())
          AND NOT EXISTS (SELECT 1 FROM ${job} live
            WHERE live.sent_at IS NULL AND live.claimed_until > now())
          AND NOT ${this.coveredBy('due', 'k.sent_at IS NULL AND k.attempts < $1')}
          AND NOT (due.next_attempt_at > now() - ($4 * interval '1 second')
            AND EXISTS (SELECT 1 FROM notification_adder_vote v
              WHERE v.id = due.event_id AND v.delegators_done_at IS NULL)
            AND EXISTS (SELECT 1 FROM ${link} l
              JOIN notification_recipient r ON r.recipient = l.recipient AND r.role = 'delegator'
              WHERE l.${destination} = due.${destination}
              AND ${preferenceAllows('l.recipient', delegatedVote, this.channel)}))
          ORDER BY ${destination}, id) first ORDER BY id LIMIT $3),
        claimed AS (UPDATE ${job} j
          SET attempts = attempts + 1, claimed_until = now() + ($2 * interval '1 second')
          FROM picked WHERE j.id = picked.id AND j.sent_at IS NULL AND j.attempts < $1
          AND (j.claimed_until IS NULL OR j.claimed_until <= now())
          RETURNING j.id, j.${destination} AS destination, j.message, j.content, j.attempts,
            (SELECT r.locale FROM notification_recipient r WHERE r.recipient = j.recipient) AS locale)
        SELECT id, destination, message, content, locale, attempts FROM claimed ORDER BY id`,
        [
          CHAT_MAX_ATTEMPTS,
          CHAT_CLAIM_SECONDS,
          this.pace.batch,
          FOLLOWED_VOTE_HOLD_SECONDS,
        ],
      );
      return jobs;
    });
  }

  // Returns leases that never reached the remote service, undoing their attempt. Only
  // this worker's live lease is released, never one reclaimed or cancelled elsewhere.
  private async release(jobs: ChatJob[], delayMs = 0) {
    if (!jobs.length) return;
    await this.db.query(
      `UPDATE ${this.table.job} j
       SET attempts = j.attempts - 1, claimed_until = NULL,
       next_attempt_at = greatest(j.next_attempt_at, now() + ($3 * interval '1 millisecond'))
       FROM unnest($1::bigint[], $2::int[]) AS r(id, attempts)
       WHERE j.id = r.id AND j.attempts = r.attempts AND j.sent_at IS NULL
         AND j.claimed_until > now()`,
      [jobs.map((j) => j.id), jobs.map((j) => j.attempts), delayMs],
    );
  }

  // A provider 429 limits the whole bot, so every unleased pending job waits out the
  // delay, in every process, not only the batch that hit it.
  private async defer(delayMs: number) {
    await this.db.query(
      `UPDATE ${this.table.job}
       SET next_attempt_at = now() + ($1 * interval '1 millisecond')
       WHERE sent_at IS NULL AND attempts < $2
         AND next_attempt_at < now() + ($1 * interval '1 millisecond')
         AND (claimed_until IS NULL OR claimed_until <= now())`,
      [delayMs, CHAT_MAX_ATTEMPTS],
    );
  }

  /** The message in the recipient's language, chosen when it is sent. */
  private text({ id, content, locale, message }: ChatJob) {
    if (!content) return message;
    try {
      return chatText(
        renderNotice(content, locale ?? 'en'),
        this.channel,
        this.origin,
      );
    } catch {
      this.logger.warn(
        `${this.table.label} job ${id}: no ${locale ?? 'en'} wording for ${content.kind}; sending the stored English`,
      );
      return message;
    }
  }

  // Runs with no transaction or lock held. Unsubscribe and unlink cancel jobs while a
  // send is in flight; the result then finds no row. The attempt number is the claim
  // token, so a result that arrives after the lease passed to another worker is ignored.
  // A 429 is returned to the caller, which releases this job without spending the attempt.
  private async send(
    send: ChatSend,
    job: ChatJob,
  ): Promise<RateLimited | undefined> {
    const { job: table, label } = this.table;
    let delivered = false;
    try {
      const result = await send(job.destination, this.text(job));
      if (isRateLimited(result)) return result;
      delivered = result;
    } catch {
      // Never persist or log response bodies or request URLs: they may contain credentials.
    }
    if (delivered) {
      await this.db.query(
        `UPDATE ${table} SET sent_at = now(), last_error = NULL, claimed_until = NULL
        WHERE id = $1 AND attempts = $2 AND sent_at IS NULL`,
        [job.id, job.attempts],
      );
      return;
    }
    const failed: { id: string }[] = await this.db.query(
      `WITH failed AS (UPDATE ${table}
      SET last_error = $4, claimed_until = NULL,
      next_attempt_at = now() + ($3 * interval '1 second')
      WHERE id = $1 AND attempts = $2 AND sent_at IS NULL RETURNING id)
      SELECT id FROM failed`,
      [
        job.id,
        job.attempts,
        Math.min(3600, 5 * 2 ** (job.attempts - 1)),
        `${label} delivery failed`,
      ],
    );
    if (!failed.length) return;
    if (job.attempts >= CHAT_MAX_ATTEMPTS)
      this.logger.error(
        `${label} job ${job.id} parked after ${job.attempts} failed attempts`,
      );
    else
      this.logger.warn(
        `${label} job ${job.id} failed (attempt ${job.attempts}/${CHAT_MAX_ATTEMPTS})`,
      );
  }
}

const sleep = (ms: number) =>
  ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : undefined;
