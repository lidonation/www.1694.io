import type { MessageLocale } from './message-locale';

// Personal chat destinations for followed-DRep votes. This registry is the single list of chat
// channels: preference channels, link/test/unlink routes and the frontend columns follow it.
// Adding a channel means one entry here, its tables, a `ChatChannelAdapter` and its copy, and
// in the queue-backend a worker, its queue and its schedule.
// Each owns a verified link table and a job queue with the same shape; `destination` names the column holding the verified address and
// `secret` the hash of the pending one-time link secret. `consent` channels finish linking
// outside 1694, so status reports a pending link while the page waits for it. A channel with
// no `secret` links by its own routes and has no `beginLink`.
export const CHAT_CHANNELS = {
  telegram: {
    label: 'Telegram',
    link: 'notification_telegram_link',
    job: 'notification_telegram_job',
    destination: 'chat_id',
    secret: 'token_hash',
    consent: false,
  },
  discord: {
    label: 'Discord',
    link: 'notification_discord_link',
    job: 'notification_discord_job',
    destination: 'user_id',
    secret: 'state_hash',
    consent: true,
  },
  signal: {
    label: 'Signal',
    link: 'notification_signal_link',
    job: 'notification_signal_job',
    destination: 'account_id',
    secret: 'code_hash',
    consent: true,
  },
  // Its addresses are confirmed by a link in a message; see `EmailLinks`.
  email: {
    label: 'Email',
    link: 'notification_email_link',
    job: 'notification_email_job',
    destination: 'address',
    secret: 'token_hash',
    consent: true,
  },
  // Several destinations per recipient, one per browser; see `PushLinks`.
  push: {
    label: 'Push',
    link: 'notification_push_link',
    job: 'notification_push_job',
    destination: 'subscription_id',
    secret: null,
    consent: false,
  },
} as const;

export type ChatChannel = keyof typeof CHAT_CHANNELS;

export const chatChannelNames = Object.keys(CHAT_CHANNELS) as ChatChannel[];

export const isChatChannel = (channel: string): channel is ChatChannel =>
  Object.hasOwn(CHAT_CHANNELS, channel);

/** What one personal chat channel does for its owner; one per `CHAT_CHANNELS` entry. */
export interface ChatChannelAdapter<Owner = unknown> {
  status: (owner: Owner) => Promise<object>;
  /** `locale` is the language being browsed, kept if none was chosen yet. */
  beginLink?: (
    owner: Owner,
    locale?: MessageLocale,
    /** Email only: the address to confirm. */
    address?: string,
  ) => Promise<object>;
  retry: (owner: Owner) => Promise<{ retried: number }>;
  unlink: (owner: Owner) => Promise<unknown>;
  /** Present when the channel can send a live test message after linking. */
  test?: (owner: Owner) => Promise<{ delivered: boolean }>;
}
