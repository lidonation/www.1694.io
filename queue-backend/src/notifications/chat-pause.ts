import type { DataSource, EntityManager } from 'typeorm';
import type { ChatChannel } from './shared/chat-channels';

/** Whether a rate limit still holds `channel`, in any pod. */
export async function isChatPaused(
  db: DataSource | EntityManager,
  channel: ChatChannel,
): Promise<boolean> {
  const paused: unknown[] = await db.query(
    'SELECT 1 FROM notification_chat_pause WHERE channel = $1 AND paused_until > now()',
    [channel],
  );
  return paused.length > 0;
}

/**
 * A provider 429 limits the whole bot, so the channel waits out the delay in every pod,
 * for the messages already queued and for any that arrive meanwhile.
 */
export async function pauseChat(
  db: DataSource,
  channel: ChatChannel,
  delayMs: number,
) {
  await db.query(
    `INSERT INTO notification_chat_pause AS saved (channel, paused_until)
     VALUES ($1, now() + ($2 * interval '1 millisecond'))
     ON CONFLICT (channel) DO UPDATE
     SET paused_until = greatest(saved.paused_until, EXCLUDED.paused_until)`,
    [channel, delayMs],
  );
}
