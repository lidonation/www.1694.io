import type { DataSource, EntityManager } from 'typeorm';
import { ChatLinks } from './chat-links';
import { emailHash, unsubscribeIdOf } from './email';
import { CHAT_MAX_ATTEMPTS, NOTIFICATION_LOCK } from './notification-lock';

export const EMAIL_CONFIRM_SECONDS = 24 * 60 * 60;
/** Confirmations a day, per person and per address, and an hour for the whole site. */
export const EMAIL_CONFIRMATIONS = { daily: 5, hourlyForAll: 100 };
const CONFIRMATION_LOCK = 'SELECT pg_advisory_xact_lock(1694, 768)';

export type EmailDisabled = 'bounced' | 'complained';
export type PendingEmail = { unsubscribeId: string };

const noPending = `pending_address = NULL, pending_unsubscribe_id = NULL,
  token_hash = NULL, expires_at = NULL`;

/** Deletes addresses whose confirmation expired: they may belong to someone who never asked. */
export async function forgetUnconfirmed(db: DataSource) {
  return db.transaction(async (db) => {
    await db.query(NOTIFICATION_LOCK);
    const expired: { recipient: string }[] = await db.query(
      `WITH expired AS (UPDATE notification_email_link SET ${noPending}
        WHERE expires_at <= now() RETURNING recipient)
      SELECT recipient FROM expired`,
    );
    await dropEmpty(db, expired);
    return expired.length;
  });
}

/** An empty row says nothing, unless it explains why email was switched off. */
const dropEmpty = (db: EntityManager, rows: { recipient: string }[]) =>
  db.query(
    `DELETE FROM notification_email_link WHERE recipient = ANY($1::text[])
    AND address IS NULL AND disabled_reason IS NULL`,
    [rows.map(({ recipient }) => recipient)],
  );

/** The verified email addresses, and the messages owed to them. */
export class EmailLinks extends ChatLinks {
  constructor(
    db: DataSource,
    private readonly secret: () => string | undefined,
  ) {
    super(db, 'email');
  }

  private key() {
    const secret = this.secret();
    if (!secret) throw new Error('Email is not configured');
    return secret;
  }

  async status(recipient: string) {
    const [link] = await this.db.query<
      {
        address: string | null;
        pendingAddress: string | null;
        daily: boolean;
        disabled: EmailDisabled | null;
      }[]
    >(
      `SELECT address, daily, disabled_reason AS disabled,
        CASE WHEN expires_at > now() THEN pending_address END AS "pendingAddress"
      FROM notification_email_link WHERE recipient = $1`,
      [recipient],
    );
    // A summary counts as the messages in it, and fails with them.
    const [counts] = await this.db.query<{ pending: number; failed: number }[]>(
      `SELECT count(*) FILTER (WHERE NOT failed)::int AS pending,
        count(*) FILTER (WHERE failed)::int AS failed
      FROM (SELECT o.attempts >= $2 AND NOT coalesce(o.claimed_until > now(), false) AS failed
        FROM notification_email_job j
        JOIN notification_email_job o ON o.id = coalesce(j.digest_id, j.id)
        WHERE j.recipient = $1 AND j.event <> 'digest' AND j.sent_at IS NULL AND o.sent_at IS NULL) owed`,
      [recipient, CHAT_MAX_ATTEMPTS],
    );
    return {
      connected: Boolean(link?.address),
      ...counts,
      address: link?.address ?? null,
      pendingAddress: link?.pendingAddress ?? null,
      consentPending: Boolean(link?.pendingAddress),
      daily: link?.daily ?? false,
      disabled: link?.disabled ?? null,
    };
  }

  /**
   * Starts or replaces a pending confirmation, keeping any verified address. `limited` when
   * too many were sent lately, `blocked` when the address bounced or complained before.
   */
  async beginAddress(
    recipient: string,
    address: string,
    tokenHash: string,
  ): Promise<PendingEmail | 'limited' | 'blocked'> {
    const hash = emailHash(this.key(), address);
    return this.db.transaction(async (db) => {
      await db.query(CONFIRMATION_LOCK);
      const blocked: unknown[] = await db.query(
        'SELECT 1 FROM notification_email_block WHERE address_hash = $1',
        [hash],
      );
      if (blocked.length) return 'blocked';
      await db.query(
        "DELETE FROM notification_email_confirmation WHERE sent_at <= now() - interval '1 day'",
      );
      const [sent] = await db.query<
        { person: number; address: number; recent: number; all: number }[]
      >(
        `SELECT count(*) FILTER (WHERE recipient = $1)::int AS person,
          count(*) FILTER (WHERE address_hash = $2)::int AS address,
          count(*) FILTER (WHERE (recipient = $1 OR address_hash = $2)
            AND sent_at > now() - interval '1 minute')::int AS recent,
          count(*) FILTER (WHERE sent_at > now() - interval '1 hour')::int AS all
        FROM notification_email_confirmation`,
        [recipient, hash],
      );
      if (
        sent.recent ||
        sent.person >= EMAIL_CONFIRMATIONS.daily ||
        sent.address >= EMAIL_CONFIRMATIONS.daily ||
        sent.all >= EMAIL_CONFIRMATIONS.hourlyForAll
      )
        return 'limited';
      await db.query(
        'INSERT INTO notification_email_confirmation (recipient, address_hash) VALUES ($1, $2)',
        [recipient, hash],
      );
      const unsubscribeId = unsubscribeIdOf(this.key(), recipient, address);
      await db.query(
        `INSERT INTO notification_email_link
          (recipient, pending_address, pending_unsubscribe_id, token_hash, expires_at)
        VALUES ($1, $2, $3, $4, now() + ($5 * interval '1 second'))
        ON CONFLICT (recipient) DO UPDATE SET pending_address = EXCLUDED.pending_address,
          pending_unsubscribe_id = EXCLUDED.pending_unsubscribe_id,
          token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at`,
        [recipient, address, unsubscribeId, tokenHash, EMAIL_CONFIRM_SECONDS],
      );
      return { unsubscribeId };
    });
  }

  /** Names the connected address of `recipient` in its unsubscribe links. */
  async unsubscribeId(recipient: string): Promise<string | null> {
    const [link] = await this.db.query<{ id: string | null }[]>(
      'SELECT unsubscribe_id AS id FROM notification_email_link WHERE recipient = $1',
      [recipient],
    );
    return link?.id ?? null;
  }

  /** Forgets a confirmation that was never sent, so it does not count towards the limits. */
  async abandon(recipient: string, tokenHash: string) {
    await this.db.transaction(async (db) => {
      await db.query(CONFIRMATION_LOCK);
      const dropped = await this.dropPending(db, 'token_hash = $1', tokenHash);
      if (dropped)
        await db.query(
          `DELETE FROM notification_email_confirmation WHERE id = (
            SELECT max(id) FROM notification_email_confirmation WHERE recipient = $1)`,
          [recipient],
        );
    });
  }

  /** Spends an unexpired single-use token and connects the address it was sent to. */
  async confirm(tokenHash: string): Promise<boolean> {
    // Anyone may post a token, so a guess must not take the lock ingestion and sending share.
    const pending: unknown[] = await this.db.query(
      'SELECT 1 FROM notification_email_link WHERE token_hash = $1 AND expires_at > now()',
      [tokenHash],
    );
    if (!pending.length) return false;
    return this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const [linked] = await db.query<{ recipient: string; address: string }[]>(
        `WITH linked AS (UPDATE notification_email_link
          SET address = pending_address, unsubscribe_id = pending_unsubscribe_id,
            pending_address = NULL, pending_unsubscribe_id = NULL,
            token_hash = NULL, expires_at = NULL, disabled_reason = NULL
          WHERE token_hash = $1 AND expires_at > now() RETURNING recipient, address)
        SELECT recipient, address FROM linked`,
        [tokenHash],
      );
      if (!linked) return false;
      await db.query(
        'DELETE FROM notification_email_job WHERE recipient = $1 AND address <> $2 AND sent_at IS NULL',
        [linked.recipient, linked.address],
      );
      return true;
    });
  }

  /**
   * Stops all mail to the address this ID was issued for, whichever roles use it: several
   * may, and the mailbox would go on getting the same notices through the others. From a
   * confirmation it only drops the unconfirmed address.
   */
  async unsubscribe(unsubscribeId: string) {
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const [link] = await db.query<{ address: string }[]>(
        'SELECT address FROM notification_email_link WHERE unsubscribe_id = $1',
        [unsubscribeId],
      );
      if (!link) {
        await this.dropPending(
          db,
          'pending_unsubscribe_id = $1',
          unsubscribeId,
        );
        return;
      }
      await db.query(
        'DELETE FROM notification_email_job WHERE address = $1 AND sent_at IS NULL',
        [link.address],
      );
      await db.query('DELETE FROM notification_email_link WHERE address = $1', [
        link.address,
      ]);
      await this.dropPending(db, 'pending_address = $1', link.address);
    });
  }

  /** Disconnects an address the mail provider reported, wherever it is used, and blocks it. */
  async disable(address: string, reason: EmailDisabled) {
    const hash = emailHash(this.key(), address);
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const known: unknown[] = await db.query(
        `SELECT 1 FROM notification_email_link WHERE address = $1 OR pending_address = $1
        UNION ALL SELECT 1 FROM notification_email_job WHERE address = $1
        UNION ALL SELECT 1 FROM notification_email_confirmation WHERE address_hash = $2
        LIMIT 1`,
        [address, hash],
      );
      // The mail account is shared: other products' addresses are not ours to record. One we
      // wrote to is, also when it was disconnected before the report arrived.
      if (!known.length) return;
      await db.query(
        `UPDATE notification_email_link SET disabled_reason = CASE
            WHEN address IS NULL OR address = $1 THEN $2 ELSE disabled_reason END,
          address = nullif(address, $1),
          unsubscribe_id = CASE WHEN address <> $1 THEN unsubscribe_id END,
          pending_address = nullif(pending_address, $1),
          pending_unsubscribe_id = CASE WHEN pending_address <> $1 THEN pending_unsubscribe_id END,
          token_hash = CASE WHEN pending_address <> $1 THEN token_hash END,
          expires_at = CASE WHEN pending_address <> $1 THEN expires_at END
        WHERE address = $1 OR pending_address = $1`,
        [address, reason],
      );
      await db.query(
        'DELETE FROM notification_email_job WHERE address = $1 AND sent_at IS NULL',
        [address],
      );
      await db.query(
        `INSERT INTO notification_email_block (address_hash, reason) VALUES ($1, $2)
        ON CONFLICT DO NOTHING`,
        [hash, reason],
      );
    });
  }

  /**
   * One message per notice, or one a day. Messages already waiting for the daily summary go
   * out together in a last one, not one by one. False when no address is connected.
   */
  async setDaily(recipient: string, daily: boolean): Promise<boolean> {
    return this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const changed: unknown[] = await db.query(
        `WITH changed AS (UPDATE notification_email_link
          SET daily_until = CASE WHEN daily AND NOT $2 THEN now() ELSE daily_until END, daily = $2
          WHERE recipient = $1 AND address IS NOT NULL RETURNING recipient)
        SELECT recipient FROM changed`,
        [recipient, daily],
      );
      return changed.length > 0;
    });
  }

  private async dropPending(db: EntityManager, where: string, value: string) {
    const dropped: { recipient: string }[] = await db.query(
      `WITH dropped AS (UPDATE notification_email_link SET ${noPending}
        WHERE ${where} RETURNING recipient)
      SELECT recipient FROM dropped`,
      [value],
    );
    await dropEmpty(db, dropped);
    return dropped.length > 0;
  }
}
