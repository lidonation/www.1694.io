import {
  BadRequestException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import { DataSource } from 'typeorm';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { noticeRecipient } from './voting-center-notice.contract';
import { NOTIFICATION_LOCK } from './shared/notification-lock';
import { rememberNotificationLocale } from './notification-locale';
import type { MessageLocale } from '../entity-messages/entity-message.contract';

// Bounds the rows one verified identity can write; re-saving an existing DRep is allowed.
export const MAX_NOTIFICATION_SUBSCRIPTIONS = 100;

export function canonicalSubscribedDrep(value: unknown): string {
  if (typeof value !== 'string' || value.length > 128)
    throw new BadRequestException('Invalid DRep identifier');
  try {
    const drep = DRep.from_bech32(value.trim());
    if (!drep.to_key_hash() && !drep.to_script_hash())
      throw new Error('not a DRep credential');
    return drep.to_bech32(true);
  } catch {
    throw new BadRequestException('Invalid DRep identifier');
  }
}

@Injectable()
export class NotificationSubscriptions {
  constructor(private readonly db: DataSource) {}

  async list(owner: GovernanceIdentity): Promise<{ drep: string }[]> {
    return this.db.query(
      'SELECT drep FROM notification_subscription WHERE recipient = $1 ORDER BY drep',
      [noticeRecipient(owner)],
    );
  }

  async add(
    owner: GovernanceIdentity,
    input: unknown,
    locale?: MessageLocale,
  ): Promise<void> {
    const drep = canonicalSubscribedDrep(input);
    const recipient = noticeRecipient(owner);
    await this.db.transaction(async (db) => {
      // Match the projection's subscription snapshot across inbox and Telegram.
      await db.query(NOTIFICATION_LOCK);
      const usage: { count: number; subscribed: boolean | null }[] =
        await db.query(
          `SELECT count(*)::int AS count, bool_or(drep = $2) AS subscribed
          FROM notification_subscription WHERE recipient = $1`,
          [recipient, drep],
        );
      if (
        !usage[0]?.subscribed &&
        (usage[0]?.count ?? 0) >= MAX_NOTIFICATION_SUBSCRIPTIONS
      )
        throw new UnprocessableEntityException(
          'Notification subscription limit reached',
        );
      await db.query(
        'INSERT INTO notification_subscription (recipient, drep) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [recipient, drep],
      );
      await rememberNotificationLocale(db, owner, locale);
    });
  }

  async remove(
    owner: GovernanceIdentity,
    input: unknown,
    locale?: MessageLocale,
  ): Promise<void> {
    const drep = canonicalSubscribedDrep(input);
    await this.db.transaction(async (db) => {
      // Serialize cancellation with the delivery worker's bounded external send.
      await db.query(NOTIFICATION_LOCK);
      await db.query(
        'DELETE FROM notification_subscription WHERE recipient = $1 AND drep = $2',
        [noticeRecipient(owner), drep],
      );
      await db.query(
        `DELETE FROM notification_telegram_job j USING notification_adder_vote v
        WHERE j.event_id = v.id AND j.recipient = $1 AND v.drep = $2 AND j.sent_at IS NULL`,
        [noticeRecipient(owner), drep],
      );
      await rememberNotificationLocale(db, owner, locale);
    });
  }
}
