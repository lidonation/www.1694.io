import type { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { outboundFetch } from '../../common/http/shared/http-client';
import { CHAT_SEND_TIMEOUT_MS } from './notification-lock';
import { providerAnswered } from './provider-answered';
import {
  MAX_RETRY_AFTER_MS,
  type RateLimited,
  rateLimited,
} from './rate-limited';

// signal-cli runs as a JSON-RPC daemon (`daemon --http --receive-mode=manual`) beside the
// two backends; see docs/runbooks/signal-notifications.md.
export type SignalConfig = { rpcUrl: string; number: string };

const e164 = /^\+[1-9]\d{6,14}$/;
const account = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  .transform((id) => id.toLowerCase());
// signal-cli's JSON-RPC error code for RateLimitErrorException.
const RATE_LIMIT_ERROR = -5;
// Its code when the daemon is up but cannot reach Signal.
const IO_ERROR = -3;
// Signal publishes no limits; a rate limit without a delay waits a minute.
const DEFAULT_RETRY_MS = 60_000;

/** The daemon URL and the 1694 number, or nothing: a partial configuration leaves Signal off. */
export function signalConfig(config: ConfigService): SignalConfig | null {
  const base = config.get<string>('NOTIFICATION_SIGNAL_RPC_URL');
  const number = config.get<string>('NOTIFICATION_SIGNAL_NUMBER');
  if (!base || !number || !e164.test(number)) return null;
  try {
    const url = new URL(base);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return null;
    return { rpcUrl: new URL('/api/v1/rpc', url).href, number };
  } catch {
    return null;
  }
}

export const signalChatUrl = (number: string) =>
  `https://signal.me/#p/${number}`;

// Crockford base32: no I, L, O or U, so a retyped code is unambiguous. 80 bits, so its
// stored SHA-256 cannot be reversed by trying every code, and valid for 10 minutes.
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 16;
const codeShape = /^[0-9A-HJKMNP-TV-Z]{16}$/;
const formatCode = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-');

export function signalLinkCode() {
  return formatCode(
    [...randomBytes(CODE_LENGTH)]
      .map((byte) => CODE_ALPHABET[byte & 31])
      .join(''),
  );
}

/** The canonical link code when a message is exactly one code, spaced or cased any way. */
export function signalCodeIn(text: string) {
  const code = text.replace(/[\s-]/g, '').toUpperCase();
  return codeShape.test(code) ? formatCode(code) : null;
}

let requestId = 0;

// Never log request or response bodies: they carry phone-number-linked account IDs.
async function call(signal: SignalConfig, method: string, params: object) {
  const response = providerAnswered(
    await outboundFetch(signal.rpcUrl, {
      upstream: 'signal',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++requestId, method, params }),
      signal: AbortSignal.timeout(CHAT_SEND_TIMEOUT_MS),
    }),
  );
  const limited = await rateLimited(response);
  if (limited) return { limited };
  try {
    return { body: (await response.json()) as unknown };
  } catch {
    return { body: null };
  }
}

const sendResults = z.array(
  z.object({
    type: z.string(),
    retryAfterSeconds: z.number().nullish(),
  }),
);
const sendReply = z.object({
  result: z.object({ results: sendResults }).nullish(),
  error: z
    .object({
      code: z.number(),
      data: z
        .object({ response: z.object({ results: sendResults }).nullish() })
        .nullish(),
    })
    .nullish(),
});

/**
 * Sends `text` to one verified Signal account; true only when Signal accepted it. Rejects
 * when the daemon, or Signal behind it, cannot be reached.
 */
export async function sendSignal(
  signal: SignalConfig,
  recipient: string,
  text: string,
): Promise<boolean | RateLimited> {
  const reply = await call(signal, 'send', {
    recipient: [recipient],
    message: text,
  });
  if (reply.limited) return reply.limited;
  const parsed = sendReply.safeParse(reply.body);
  if (!parsed.success) return false;
  const { result, error } = parsed.data;
  const results = result?.results ?? error?.data?.response?.results ?? [];
  if (!error && results.some(({ type }) => type === 'SUCCESS')) return true;
  if (
    error?.code === RATE_LIMIT_ERROR ||
    results.some(({ type }) => type === 'RATE_LIMIT_FAILURE')
  ) {
    const seconds = Math.max(
      0,
      ...results.map(({ retryAfterSeconds }) => retryAfterSeconds ?? 0),
    );
    return {
      retryAfterMs: Math.min(
        MAX_RETRY_AFTER_MS,
        seconds > 0 ? seconds * 1000 : DEFAULT_RETRY_MS,
      ),
    };
  }
  if (
    error?.code === IO_ERROR ||
    results.some(({ type }) => type === 'NETWORK_FAILURE')
  )
    throw new Error('Signal unavailable');
  return false;
}

const incoming = z.object({
  envelope: z.object({
    sourceUuid: account,
    dataMessage: z
      .object({
        message: z.string().nullish(),
        groupInfo: z.unknown().optional(),
      })
      .nullish(),
  }),
});

export type SignalMessage = { from: string; text: string };

/**
 * Drains waiting messages; only direct text messages are returned, by sender account.
 * Rejects when the daemon did not hand over its inbox.
 */
export async function receiveSignal(
  signal: SignalConfig,
): Promise<SignalMessage[]> {
  const reply = await call(signal, 'receive', { timeout: 1, maxMessages: 100 });
  const parsed = z
    .object({ result: z.array(z.unknown()) })
    .safeParse(reply.body);
  if (!parsed.success) throw new Error('Signal inbox was not read');
  return parsed.data.result.flatMap((item) => {
    const message = incoming.safeParse(item);
    if (!message.success) return [];
    const { sourceUuid, dataMessage } = message.data.envelope;
    return dataMessage?.message && dataMessage.groupInfo === undefined
      ? [{ from: sourceUuid, text: dataMessage.message }]
      : [];
  });
}
