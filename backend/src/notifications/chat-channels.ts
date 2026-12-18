// Personal chat destinations for followed-DRep votes. Each owns a verified link table and a
// job queue with the same shape; `destination` names the column holding the verified address and
// `secret` the hash of the pending one-time link secret.
export const CHAT_CHANNELS = {
  telegram: {
    label: 'Telegram',
    link: 'notification_telegram_link',
    job: 'notification_telegram_job',
    destination: 'chat_id',
    secret: 'token_hash',
  },
  discord: {
    label: 'Discord',
    link: 'notification_discord_link',
    job: 'notification_discord_job',
    destination: 'user_id',
    secret: 'state_hash',
  },
} as const;

export type ChatChannel = keyof typeof CHAT_CHANNELS;

export const isChatChannel = (channel: string): channel is ChatChannel =>
  Object.hasOwn(CHAT_CHANNELS, channel);
