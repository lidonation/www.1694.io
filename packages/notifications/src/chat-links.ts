import type { DataSource, EntityManager } from 'typeorm';
import { CHAT_CHANNELS, type ChatChannel } from './chat-channels';
import type { NoticeContent } from './notice-content';
import { CHAT_MAX_ATTEMPTS, NOTIFICATION_LOCK } from './notification-lock';
import { preferenceAllows } from './preference-allows';

// A claimed job counts as pending until its lease ends, even on its final attempt.
const claimed = 'claimed_until > now()';
const followedVote = "'followed-drep-vote'";

/** One chat channel's verified destinations and the messages owed to them. */
export class ChatLinks {
  protected readonly table: (typeof CHAT_CHANNELS)[ChatChannel];

  constructor(
    protected readonly db: DataSource,
    readonly channel: ChatChannel,
  ) {
    this.table = CHAT_CHANNELS[channel];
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
}
