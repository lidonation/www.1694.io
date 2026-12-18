import { Logger } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { CHAT_CHANNELS, type ChatChannel } from './chat-channels';
import {
  CHAT_CLAIM_SECONDS,
  CHAT_MAX_ATTEMPTS,
  NOTIFICATION_LOCK,
  NOTIFICATION_TRY_LOCK,
} from './notification-lock';
import { preferenceAllows } from './notification-preferences';

type ChatJob = {
  id: string;
  destination: string;
  message: string;
  attempts: number;
};

/** Resolves true only when the remote service accepted the message. */
export type ChatSend = (
  destination: string,
  message: string,
) => Promise<boolean>;

// A claimed job counts as pending until its lease ends, even on its final attempt.
const claimed = 'claimed_until > now()';
const followedVote = "'followed-drep-vote'";

/** The verified-destination job queue shared by every personal chat channel. */
export class ChatDelivery {
  private readonly logger: Logger;
  private readonly table: (typeof CHAT_CHANNELS)[ChatChannel];
  private delivering = false;

  constructor(
    private readonly db: DataSource,
    readonly channel: ChatChannel,
  ) {
    this.table = CHAT_CHANNELS[channel];
    this.logger = new Logger(`${this.table.label}Delivery`);
  }

  /** Queues one job per linked subscriber; runs inside the ingest transaction. */
  queue(db: EntityManager, ids: string[], dreps: string[], messages: string[]) {
    const { job, link, destination } = this.table;
    return db.query(
      `INSERT INTO ${job} (recipient, event_id, ${destination}, message)
      SELECT s.recipient, v.id, l.${destination}, v.message
      FROM unnest($1::text[], $2::text[], $3::text[]) AS v(id, drep, message)
      JOIN notification_subscription s ON s.drep = v.drep
      JOIN ${link} l ON l.recipient = s.recipient
      WHERE l.${destination} IS NOT NULL
      AND ${preferenceAllows('s.recipient', followedVote, this.channel)}
      ON CONFLICT DO NOTHING`,
      [ids, dreps, messages],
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
      ...(this.channel === 'discord' && {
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
   * and cancels unsent jobs addressed to an older destination.
   */
  async verify(secretHash: string, destination: string, recipient?: string) {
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
      return linked.length > 0;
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

  /** Sends at most one due job. Overlapping ticks in this process are skipped. */
  async deliver(enabled: () => boolean, send: ChatSend) {
    if (this.delivering) return;
    this.delivering = true;
    try {
      const job = await this.claim(enabled);
      if (job) await this.send(enabled, send, job);
    } finally {
      this.delivering = false;
    }
  }

  // A short transaction under the shared lock: drop jobs whose destination or
  // subscription is gone, then lease one job. The attempt counts at claim time, so a
  // worker that dies mid-send still moves the job towards parking.
  private async claim(enabled: () => boolean): Promise<ChatJob | undefined> {
    const { job, link, destination } = this.table;
    return this.db.transaction(async (db) => {
      // Skip busy ticks across processes rather than accumulating pool waiters.
      const locks: { acquired: boolean }[] = await db.query(
        NOTIFICATION_TRY_LOCK,
      );
      if (!locks[0].acquired || !enabled()) return undefined;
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
      if (!enabled()) return undefined;
      const jobs: ChatJob[] = await db.query(
        `WITH claimed AS (UPDATE ${job}
        SET attempts = attempts + 1, claimed_until = now() + ($2 * interval '1 second')
        WHERE id = (SELECT id FROM ${job}
          WHERE sent_at IS NULL AND next_attempt_at <= now() AND attempts < $1
          AND (claimed_until IS NULL OR claimed_until <= now())
          ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id, ${destination} AS destination, message, attempts)
        SELECT id, destination, message, attempts FROM claimed`,
        [CHAT_MAX_ATTEMPTS, CHAT_CLAIM_SECONDS],
      );
      return jobs[0];
    });
  }

  // Runs with no transaction or lock held. Unsubscribe and unlink cancel jobs while a
  // send is in flight; the result then finds no row. The attempt number is the claim
  // token, so a result that arrives after the lease passed to another worker is ignored.
  private async send(enabled: () => boolean, send: ChatSend, job: ChatJob) {
    const { job: table, label } = this.table;
    if (!enabled()) {
      // This lease has not reached the remote service. Release only this attempt, never
      // one that was reclaimed or cancelled by another worker.
      await this.db.query(
        `UPDATE ${table}
         SET attempts = attempts - 1, claimed_until = NULL
         WHERE id = $1 AND attempts = $2 AND sent_at IS NULL
           AND claimed_until > now()`,
        [job.id, job.attempts],
      );
      return;
    }
    let delivered = false;
    try {
      delivered = await send(job.destination, job.message);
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
