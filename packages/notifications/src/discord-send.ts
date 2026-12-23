import { z } from 'zod';
import { outboundFetch } from '../../common/http/shared/http-client';
import { CHAT_SEND_TIMEOUT_MS } from './notification-lock';
import { providerAnswered } from './provider-answered';
import { type RateLimited, rateLimited } from './rate-limited';

export const DISCORD_API = 'https://discord.com/api/v10';
export const discordId = z.string().regex(/^\d{17,20}$/);
// Discord rejects bot requests without a DiscordBot user agent.
const userAgent = 'DiscordBot (https://1694.io, 1)';

const post = async (path: string, botToken: string, body: object) =>
  providerAnswered(
    await outboundFetch(`${DISCORD_API}${path}`, {
      upstream: 'discord',
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
        'User-Agent': userAgent,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CHAT_SEND_TIMEOUT_MS),
    }),
  );

/**
 * Opens (or reuses) the bot's DM channel with `userId` and posts `text` without mentions.
 * Rejects when Discord cannot be reached.
 */
export async function sendDiscord(
  botToken: string,
  userId: string,
  text: string,
): Promise<boolean | RateLimited> {
  const dm = await post('/users/@me/channels', botToken, {
    recipient_id: userId,
  });
  if (!dm.ok) return (await rateLimited(dm)) ?? false;
  const channel = z.object({ id: discordId }).safeParse(await dm.json());
  if (!channel.success) return false;
  const sent = await post(`/channels/${channel.data.id}/messages`, botToken, {
    content: text,
    allowed_mentions: { parse: [] },
  });
  return sent.ok || ((await rateLimited(sent)) ?? false);
}
