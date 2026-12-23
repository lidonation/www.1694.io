import { z } from 'zod';
import { outboundFetch } from '../common/http/shared/http-client';
import { CHAT_SEND_TIMEOUT_MS } from './shared/notification-lock';
import { providerAnswered } from './shared/provider-answered';
import { type RateLimited, rateLimited } from './shared/rate-limited';

const accepted = z.object({ ok: z.literal(true) });

/** Sends `text` to one private chat. Rejects when Telegram cannot be reached. */
export async function sendTelegram(
  botToken: string,
  chatId: string,
  text: string,
): Promise<boolean | RateLimited> {
  const response = providerAnswered(
    await outboundFetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      upstream: 'notifications',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(CHAT_SEND_TIMEOUT_MS),
    }),
  );
  const limited = await rateLimited(response);
  if (limited) return limited;
  return response.ok && accepted.safeParse(await response.json()).success;
}
