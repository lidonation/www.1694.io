import type { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { CHAT_SEND_TIMEOUT_MS } from './notification-lock';
import { type RateLimited, rateLimited } from './chat-delivery';
import { outboundFetch } from '../../common/http/shared/http-client';

const api = 'https://discord.com/api/v10';
const snowflake = z.string().regex(/^\d{17,20}$/);
// Discord rejects bot requests without a DiscordBot user agent.
const userAgent = 'DiscordBot (https://1694.io, 1)';

export type DiscordConfig = {
  clientId: string;
  clientSecret: string;
  botToken: string;
  redirectUri: string;
  invite?: string;
};

/** Every Discord setting, or nothing: a partial configuration leaves Discord off. */
export function discordConfig(config: ConfigService): DiscordConfig | null {
  const clientId = config.get<string>('NOTIFICATION_DISCORD_CLIENT_ID');
  const clientSecret = config.get<string>('NOTIFICATION_DISCORD_CLIENT_SECRET');
  const botToken = config.get<string>('NOTIFICATION_DISCORD_BOT_TOKEN');
  const redirectUri = config.get<string>('NOTIFICATION_DISCORD_REDIRECT_URI');
  const invite = config.get<string>('NOTIFICATION_DISCORD_INVITE_URL');
  if (
    !snowflake.safeParse(clientId).success ||
    !clientSecret ||
    !botToken ||
    !httpsUrl(redirectUri) ||
    (invite && !httpsUrl(invite, ['discord.gg', 'discord.com']))
  )
    return null;
  return {
    clientId,
    clientSecret,
    botToken,
    redirectUri,
    ...(invite ? { invite } : {}),
  };
}

/** Lets a person add the bot to a server they already use, with no permissions. */
export const discordInstallUrl = (clientId: string) =>
  `https://discord.com/oauth2/authorize?client_id=${clientId}&scope=bot&permissions=0&integration_type=0`;

function httpsUrl(value: string | undefined, hosts?: string[]) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      (!hosts || hosts.includes(url.hostname))
    );
  } catch {
    return false;
  }
}

const timeout = () => AbortSignal.timeout(CHAT_SEND_TIMEOUT_MS);

/**
 * Trades an OAuth2 code for the consenting user's Discord ID. The access token is revoked
 * and dropped; neither it nor any response body is returned, stored or logged.
 */
export async function exchangeDiscordCode(
  discord: DiscordConfig,
  code: string,
): Promise<string | null> {
  const client = {
    client_id: discord.clientId,
    client_secret: discord.clientSecret,
  };
  try {
    const grant = await outboundFetch(`${api}/oauth2/token`, {
      upstream: 'discord',
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        ...client,
        grant_type: 'authorization_code',
        code,
        redirect_uri: discord.redirectUri,
      }),
      signal: timeout(),
    });
    if (!grant.ok) return null;
    const token = z
      .object({ access_token: z.string().min(1), scope: z.string() })
      .safeParse(await grant.json());
    if (!token.success || !token.data.scope.split(' ').includes('identify'))
      return null;
    const access = token.data.access_token;
    try {
      const me = await outboundFetch(`${api}/users/@me`, {
        upstream: 'discord',
        headers: { Authorization: `Bearer ${access}` },
        signal: timeout(),
      });
      if (!me.ok) return null;
      const user = z
        .object({ id: snowflake, bot: z.boolean().optional() })
        .safeParse(await me.json());
      return user.success && !user.data.bot ? user.data.id : null;
    } finally {
      await outboundFetch(`${api}/oauth2/token/revoke`, {
        upstream: 'discord',
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          ...client,
          token: access,
          token_type_hint: 'access_token',
        }),
        signal: timeout(),
      }).catch(() => undefined);
    }
  } catch {
    return null;
  }
}

/** Opens (or reuses) the bot's DM channel with `userId` and posts `text` without mentions. */
export async function sendDiscord(
  botToken: string,
  userId: string,
  text: string,
): Promise<boolean | RateLimited> {
  const headers = {
    Authorization: `Bot ${botToken}`,
    'Content-Type': 'application/json',
    'User-Agent': userAgent,
  };
  const dm = await outboundFetch(`${api}/users/@me/channels`, {
    upstream: 'discord',
    method: 'POST',
    headers,
    body: JSON.stringify({ recipient_id: userId }),
    signal: timeout(),
  });
  if (!dm.ok) return (await rateLimited(dm)) ?? false;
  const channel = z.object({ id: snowflake }).safeParse(await dm.json());
  if (!channel.success) return false;
  const sent = await outboundFetch(
    `${api}/channels/${channel.data.id}/messages`,
    {
      upstream: 'discord',
      method: 'POST',
      headers,
      body: JSON.stringify({ content: text, allowed_mentions: { parse: [] } }),
      signal: timeout(),
    },
  );
  return sent.ok || ((await rateLimited(sent)) ?? false);
}
