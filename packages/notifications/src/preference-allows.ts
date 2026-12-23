import type { ChatChannel } from './chat-channels';

/** True unless `recipient` (a SQL expression) switched `event` off for `channel`. */
export const preferenceAllows = (
  recipient: string,
  event: string,
  channel: 'site' | ChatChannel,
) => `NOT EXISTS (SELECT 1 FROM notification_preference p
  WHERE p.recipient = ${recipient} AND p.event = ${event}
  AND p.channel = '${channel}' AND NOT p.enabled)`;
