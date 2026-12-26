import type { DataSource } from 'typeorm';
import { ChatLinks } from './chat-links';
import { NOTIFICATION_LOCK } from './notification-lock';
import type { RateLimited } from './rate-limited';
import {
  deviceId,
  openSubscription,
  type PushConfig,
  type PushSubscription,
  sealSubscription,
  sendPush,
} from './web-push';

/** Connecting one more browser removes the one connected longest ago. */
export const MAX_DEVICES = 10;

/** The browsers that receive each person's notices, and the messages owed to them. */
export class PushLinks extends ChatLinks {
  constructor(db: DataSource) {
    super(db, 'push');
  }

  async devices(recipient: string): Promise<string[]> {
    const rows: { id: string }[] = await this.db.query(
      `SELECT subscription_id AS id FROM notification_push_link
      WHERE recipient = $1 ORDER BY created_at, subscription_id`,
      [recipient],
    );
    return rows.map(({ id }) => id);
  }

  async add(
    push: PushConfig,
    recipient: string,
    subscription: PushSubscription,
  ) {
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      await db.query(
        `INSERT INTO notification_push_link (recipient, subscription_id, sealed)
        VALUES ($1, $2, $3) ON CONFLICT (recipient, subscription_id)
        DO UPDATE SET sealed = EXCLUDED.sealed, created_at = now()`,
        [
          recipient,
          deviceId(subscription.endpoint),
          sealSubscription(push, subscription),
        ],
      );
      const removed: { id: string }[] = await db.query(
        `WITH removed AS (DELETE FROM notification_push_link
        WHERE recipient = $1 AND subscription_id IN (
          SELECT subscription_id FROM notification_push_link WHERE recipient = $1
          ORDER BY created_at DESC, subscription_id OFFSET $2)
        RETURNING subscription_id) SELECT subscription_id AS id FROM removed`,
        [recipient, MAX_DEVICES],
      );
      await db.query(
        `DELETE FROM notification_push_job
        WHERE recipient = $1 AND subscription_id = ANY($2::text[]) AND sent_at IS NULL`,
        [recipient, removed.map(({ id }) => id)],
      );
    });
  }

  /** Disconnects a browser: for `recipient`, or for everyone when its subscription is dead. */
  async remove(device: string, recipient: string | null = null) {
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      await db.query(
        `DELETE FROM notification_push_job WHERE subscription_id = $1
        AND ($2::text IS NULL OR recipient = $2) AND sent_at IS NULL`,
        [device, recipient],
      );
      await db.query(
        `DELETE FROM notification_push_link WHERE subscription_id = $1
        AND ($2::text IS NULL OR recipient = $2)`,
        [device, recipient],
      );
    });
  }

  /** Sends to a connected browser, removing one that can no longer be reached. */
  async send(
    push: PushConfig,
    device: string,
    payload: string,
  ): Promise<boolean | RateLimited> {
    const rows: { sealed: string }[] = await this.db.query(
      `SELECT sealed FROM notification_push_link WHERE subscription_id = $1
      ORDER BY created_at DESC LIMIT 1`,
      [device],
    );
    if (!rows.length) return false;
    const subscription = openSubscription(push, device, rows[0].sealed);
    const result = subscription
      ? await sendPush(push, subscription, payload)
      : 'gone';
    if (result !== 'gone') return result;
    await this.remove(device);
    return false;
  }
}
