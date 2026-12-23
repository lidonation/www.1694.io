import { createHash } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type { SkipReason } from './chat-delivery';
import { isChatPaused, pauseChat } from './chat-pause';
import { ChatLinks } from './shared/chat-links';
import { fixedNoticeText } from './shared/notice-content';
import { SIGNAL_RECEIVE_LOCK } from './shared/notification-lock';
import { isRateLimited } from './shared/rate-limited';
import { notificationLocale } from './shared/recipient-locale';
import {
  receiveSignal,
  sendSignal,
  signalCodeIn,
  type SignalConfig,
} from './shared/signal';

/** The daemon did not hand over its inbox. Carries nothing from its answer. */
export class SignalInboxUnread extends Error {
  constructor() {
    super('Signal replies: the daemon could not be reached');
  }
}

/** What became of the messages read, in counts only: every dashboard user sees it. */
export type SignalReplies = {
  read: number;
  linked: number;
  /** Messages whose code could not be checked: the database failed. */
  notLinked: number;
  /** Linked, but the confirmation was not sent. */
  unconfirmed: number;
  /** Linked while a rate limit holds the channel, so no confirmation is sent. */
  held: number;
};

/**
 * Drains messages sent to the 1694 number and links the sender of each unexpired code.
 * One process reads at a time; anything that is not a code is dropped unread.
 */
export async function readSignalReplies(
  db: DataSource,
  signal: SignalConfig,
): Promise<SignalReplies | { skipped: SkipReason }> {
  // The lock only serialises draining; links are recorded after it is released so a run
  // never holds two pooled connections. A drained message is gone from the daemon.
  const messages = await db.transaction(async (locked) => {
    const [lock]: { acquired: boolean }[] =
      await locked.query(SIGNAL_RECEIVE_LOCK);
    if (!lock.acquired) return null;
    return receiveSignal(signal).catch(() => {
      throw new SignalInboxUnread();
    });
  });
  if (!messages) return { skipped: 'busy' };
  if (!messages.length) return { skipped: 'nothing-due' };
  const links = new ChatLinks(db, 'signal');
  const replies: SignalReplies = {
    read: messages.length,
    linked: 0,
    notLinked: 0,
    unconfirmed: 0,
    held: 0,
  };
  for (const { from, text } of messages) {
    const code = signalCodeIn(text);
    if (!code) continue;
    let recipient: string | null;
    try {
      recipient = await links.verify(
        createHash('sha256').update(code).digest('hex'),
        from,
      );
    } catch {
      replies.notLinked++;
      continue;
    }
    if (!recipient) continue;
    replies.linked++;
    try {
      if (await isChatPaused(db, 'signal')) {
        replies.held++;
        continue;
      }
      const locale = (await notificationLocale(db, recipient)) ?? 'en';
      const told = await sendSignal(
        signal,
        from,
        fixedNoticeText('signalLinked', locale),
      );
      if (isRateLimited(told)) {
        await pauseChat(db, 'signal', told.retryAfterMs);
        replies.held++;
      } else if (!told) replies.unconfirmed++;
    } catch {
      replies.unconfirmed++;
    }
  }
  return replies;
}
