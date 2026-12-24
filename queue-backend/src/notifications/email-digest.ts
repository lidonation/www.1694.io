import type { DataSource, EntityManager } from 'typeorm';
import { coveredBy } from './chat-delivery';
import { CHAT_CHANNELS } from './shared/chat-channels';
import { chatNotice } from './shared/chat-text';
import type { MessageLocale } from './shared/message-locale';
import { fixedNoticeText, type NoticeContent } from './shared/notice-content';
import { CHAT_MAX_ATTEMPTS } from './shared/notification-lock';

/** Daily summaries go out from this hour (UTC) and hold everything queued before it. */
export const DIGEST_HOUR_UTC = 9;
/** A summary writes out this many notices at most; the inbox has them all. */
export const DIGEST_ITEMS = 50;

const DIGEST = 'digest';

/**
 * SQL: the job `j` waits for a summary instead of going out on its own. Someone who
 * switched back to single messages still gets what was waiting in one last summary. A
 * summary left without messages waits to be deleted.
 */
export const waitsForDigest = (j: string) =>
  `(${j}.digest_id IS NOT NULL OR CASE WHEN ${j}.event = '${DIGEST}'
    THEN NOT EXISTS (SELECT 1 FROM notification_email_job m WHERE m.digest_id = ${j}.id)
    ELSE EXISTS (SELECT 1 FROM notification_email_link d WHERE d.recipient = ${j}.recipient
      AND (d.daily OR ${j}.created_at <= d.daily_until)) END)`;

/**
 * Puts the messages due for a summary under one job, which is then claimed, retried and
 * parked like any other. They stay rows of their own until it is sent, so unsubscribing,
 * switching an event off or a rollback still takes them out.
 */
export async function foldDigests(db: EntityManager) {
  await db.query(`UPDATE notification_email_job j SET sent_at = d.sent_at
      FROM notification_email_job d
      WHERE j.digest_id = d.id AND j.sent_at IS NULL AND d.sent_at IS NOT NULL`);
  // Nothing is left to say when every message in a summary was cancelled.
  await db.query(`DELETE FROM notification_email_job d
      WHERE d.event = '${DIGEST}' AND d.sent_at IS NULL
      AND (d.claimed_until IS NULL OR d.claimed_until <= now())
      AND NOT EXISTS (SELECT 1 FROM notification_email_job j WHERE j.digest_id = d.id)`);
  await db.query(
    `WITH due AS (
        SELECT j.id, j.recipient, j.address FROM notification_email_job j
        JOIN notification_email_link l ON l.recipient = j.recipient AND l.address = j.address
        WHERE j.sent_at IS NULL AND j.digest_id IS NULL AND j.event <> '${DIGEST}'
        AND j.attempts < $1 AND (j.claimed_until IS NULL OR j.claimed_until <= now())
        AND CASE WHEN l.daily THEN j.created_at < (
            date_trunc('day', now() AT TIME ZONE 'UTC' - make_interval(hours => $2))
            + make_interval(hours => $2)) AT TIME ZONE 'UTC'
          ELSE j.created_at <= l.daily_until END
      ), made AS (
        INSERT INTO notification_email_job (recipient, notice_key, event, address, message)
        SELECT recipient, '${DIGEST}:' || recipient || ':' || extract(epoch FROM now()), '${DIGEST}', address, '${DIGEST}'
        FROM due GROUP BY recipient, address RETURNING id, recipient
      )
      UPDATE notification_email_job j SET digest_id = made.id
      FROM due JOIN made USING (recipient) WHERE j.id = due.id`,
    [CHAT_MAX_ATTEMPTS, DIGEST_HOUR_UTC],
  );
}

/** The text of the summary `id`, as a chat message; null when everything in it was cancelled. */
export async function digestText(
  db: DataSource,
  id: string,
  locale: MessageLocale,
  origin: string,
): Promise<string | null> {
  const notices: { message: string; content: NoticeContent | null }[] =
    await db.query(
      `SELECT j.message, j.content FROM notification_email_job j
      WHERE j.digest_id = $1 AND NOT ${coveredBy(CHAT_CHANNELS.email, 'j', 'k.digest_id = j.digest_id')}
      ORDER BY j.id`,
      [id],
    );
  if (!notices.length) return null;
  const parts = notices.slice(0, DIGEST_ITEMS).map(({ message, content }) => {
    if (!content) return message;
    try {
      return chatNotice(content, locale, 'email', origin);
    } catch {
      // A kind this build has no wording for keeps its stored English.
      return message;
    }
  });
  const more = notices.length - parts.length;
  return [
    fixedNoticeText('emailDigestTitle', locale, { count: notices.length }),
    parts.join('\n\n* * *\n\n'),
    ...(more
      ? [fixedNoticeText('emailDigestMore', locale, { count: more })]
      : []),
  ].join('\n\n');
}

/** What a job still needs to be sent, or null when it was cancelled after it was claimed. */
export async function emailJob(db: DataSource, id: string) {
  const [job] = await db.query<{ unsubscribeId: string; digest: boolean }[]>(
    `SELECT l.unsubscribe_id AS "unsubscribeId", j.event = '${DIGEST}' AS digest
    FROM notification_email_job j
    JOIN notification_email_link l ON l.recipient = j.recipient AND l.address = j.address
    WHERE j.id = $1 AND j.sent_at IS NULL`,
    [id],
  );
  return job ?? null;
}
