import type { DataSource, EntityManager } from 'typeorm';
import { messageLocaleSchema, type MessageLocale } from './message-locale';

/** The language chosen for a recipient's notifications; null until one is saved. */
export async function notificationLocale(
  db: DataSource | EntityManager,
  recipient: string,
): Promise<MessageLocale | null> {
  const [row] = await db.query<{ locale: string | null }[]>(
    'SELECT locale FROM notification_recipient WHERE recipient = $1',
    [recipient],
  );
  return messageLocaleSchema.safeParse(row?.locale).data ?? null;
}
