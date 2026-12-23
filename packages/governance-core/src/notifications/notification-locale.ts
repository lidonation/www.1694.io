import type { DataSource, EntityManager } from 'typeorm';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import {
  messageLocaleSchema,
  type MessageLocale,
} from '../entity-messages/entity-message.contract';
import { noticeRecipient } from './voting-center-notice.contract';

type Db = DataSource | EntityManager;

/** The language chosen for a recipient's notifications; null until one is saved. */
export async function notificationLocale(
  db: Db,
  recipient: string,
): Promise<MessageLocale | null> {
  const [row] = await db.query<{ locale: string | null }[]>(
    'SELECT locale FROM notification_recipient WHERE recipient = $1',
    [recipient],
  );
  return messageLocaleSchema.safeParse(row?.locale).data ?? null;
}

export async function setNotificationLocale(
  db: Db,
  owner: GovernanceIdentity,
  locale: MessageLocale,
) {
  await db.query(
    `INSERT INTO notification_recipient (recipient, role, credential, locale) VALUES ($1, $2, $3, $4)
    ON CONFLICT (recipient) DO UPDATE SET locale = EXCLUDED.locale`,
    [noticeRecipient(owner), owner.role, owner.credential, locale],
  );
}

/** Keeps the language someone is browsing in when they first save a setting or link a chat. */
export async function rememberNotificationLocale(
  db: Db,
  owner: GovernanceIdentity,
  locale?: MessageLocale,
) {
  if (!locale) return;
  await db.query(
    `INSERT INTO notification_recipient (recipient, role, credential, locale) VALUES ($1, $2, $3, $4)
    ON CONFLICT (recipient) DO UPDATE SET locale = EXCLUDED.locale
    WHERE notification_recipient.locale IS NULL`,
    [noticeRecipient(owner), owner.role, owner.credential, locale],
  );
}
