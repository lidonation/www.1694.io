import type { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createECDH,
  createHash,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import webPush from 'web-push';
import { z } from 'zod';
import { outboundFetch } from '../../common/http/shared/http-client';
import { CHAT_SEND_TIMEOUT_MS } from './notification-lock';
import { providerAnswered } from './provider-answered';
import { type RateLimited, rateLimited } from './rate-limited';
import { siteOrigin } from './site-origin';

/** How long a push service keeps a message for a browser that is offline. */
const TTL_SECONDS = 24 * 3600;

// The push services of Chrome, Firefox, Edge and Safari. The server posts to the address a
// browser names, so any other host is refused.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^([\w-]+\.)*push\.services\.mozilla\.com$/,
  /^([\w-]+\.)+notify\.windows\.com$/,
  /^([\w-]+\.)*push\.apple\.com$/,
];

function isPushEndpoint(value: string) {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    !url.password &&
    PUSH_HOSTS.some((host) => host.test(url.hostname))
  );
}

/** A browser's `PushSubscription.toJSON()`: an uncompressed P-256 point and a 16-byte secret. */
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().max(2048).refine(isPushEndpoint),
  keys: z.object({
    p256dh: z.string().regex(/^B[\w-]{86}$/),
    auth: z.string().regex(/^[\w-]{22}$/),
  }),
});
export type PushSubscription = z.infer<typeof pushSubscriptionSchema>;

/** Names a browser without its secret endpoint; the browser computes the same value. */
export const deviceId = (endpoint: string) =>
  createHash('sha256').update(endpoint).digest('hex');

export type PushConfig = {
  publicKey: string;
  privateKey: string;
  subject: string;
  /** Encrypts stored subscriptions. */
  sealKey: Buffer;
};

/** The channel's settings, or null while its key or the site address is missing or invalid. */
export function pushConfig(config: ConfigService): PushConfig | null {
  const privateKey = config.get<string>('NOTIFICATION_VAPID_PRIVATE_KEY');
  const subject = siteOrigin(config);
  if (!subject || !privateKey || !/^[\w-]{43}$/.test(privateKey)) return null;
  const secret = Buffer.from(privateKey, 'base64url');
  const ecdh = createECDH('prime256v1');
  try {
    ecdh.setPrivateKey(secret);
  } catch {
    return null;
  }
  return {
    publicKey: ecdh.getPublicKey().toString('base64url'),
    privateKey,
    subject,
    sealKey: Buffer.from(
      hkdfSync('sha256', secret, '', 'notification_push_link', 32),
    ),
  };
}

export function sealSubscription(
  { sealKey }: PushConfig,
  subscription: PushSubscription,
) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', sealKey, iv);
  cipher.setAAD(Buffer.from(deviceId(subscription.endpoint)));
  const sealed = Buffer.concat([
    cipher.update(JSON.stringify(subscription)),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString('base64');
}

/** The stored subscription of `device`, or null when it was sealed under a replaced key. */
export function openSubscription(
  { sealKey }: PushConfig,
  device: string,
  sealed: string,
): PushSubscription | null {
  const bytes = Buffer.from(sealed, 'base64');
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      sealKey,
      bytes.subarray(0, 12),
      { authTagLength: 16 },
    );
    decipher.setAAD(Buffer.from(device));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const text = Buffer.concat([
      decipher.update(bytes.subarray(28)),
      decipher.final(),
    ]);
    return pushSubscriptionSchema.parse(JSON.parse(text.toString()));
  } catch {
    return null;
  }
}

/**
 * Sends one encrypted message. Resolves 'gone' when the push service has dropped the
 * subscription, and rejects when it cannot be reached.
 */
export async function sendPush(
  { publicKey, privateKey, subject }: PushConfig,
  subscription: PushSubscription,
  payload: string,
): Promise<boolean | 'gone' | RateLimited> {
  const { headers, body } = webPush.generateRequestDetails(
    subscription,
    payload,
    {
      vapidDetails: { subject, publicKey, privateKey },
      TTL: TTL_SECONDS,
      contentEncoding: 'aes128gcm',
    },
  );
  const response = providerAnswered(
    await outboundFetch(subscription.endpoint, {
      upstream: 'web-push',
      method: 'POST',
      headers: Object.fromEntries(
        Object.entries(headers).map(([name, value]) => [name, String(value)]),
      ),
      body: new Uint8Array(body),
      redirect: 'manual',
      signal: AbortSignal.timeout(CHAT_SEND_TIMEOUT_MS),
    }),
  );
  if (response.status === 404 || response.status === 410) return 'gone';
  return response.ok || ((await rateLimited(response)) ?? false);
}
