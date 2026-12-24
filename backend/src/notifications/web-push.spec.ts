import { ConfigService } from '@nestjs/config';
import { createECDH, createPublicKey, verify } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decryptPush, pushBrowser } from './push-browser.fixture';
import { chatNotice, chatText } from './shared/chat-text';
import { pushPayload } from './shared/push-payload';
import {
  deviceId,
  openSubscription,
  pushConfig,
  pushSubscriptionSchema,
  sealSubscription,
  sendPush,
} from './shared/web-push';

const key = (fill: number) => Buffer.alloc(32, fill).toString('base64url');
const settings = {
  NOTIFICATION_VAPID_PRIVATE_KEY: key(7),
  NOTIFICATION_SITE_ORIGIN: 'https://preview.1694.io',
};
const config = (values: object = settings) =>
  pushConfig(new ConfigService({ ...values }));
const push = config();
const answer = (status: number, headers = {}) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status, headers })),
  );

afterEach(() => vi.unstubAllGlobals());

describe('web push settings', () => {
  it('derives the public key browsers subscribe with', () => {
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(Buffer.alloc(32, 7));
    expect(push.publicKey).toBe(ecdh.getPublicKey().toString('base64url'));
    expect(push.subject).toBe('https://preview.1694.io');
  });

  it.each([
    ['no key', { NOTIFICATION_VAPID_PRIVATE_KEY: undefined }],
    ['a short key', { NOTIFICATION_VAPID_PRIVATE_KEY: 'abc' }],
    ['a key outside the curve', { NOTIFICATION_VAPID_PRIVATE_KEY: key(255) }],
    ['no site address', { NOTIFICATION_SITE_ORIGIN: undefined }],
  ])('stays off with %s', (_, change) => {
    expect(config({ ...settings, ...change })).toBeNull();
  });
});

describe('push subscriptions', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
    'https://web.push.apple.com/abc',
  ])('accepts %s', (endpoint) => {
    const { subscription } = pushBrowser(endpoint);
    expect(pushSubscriptionSchema.parse(subscription)).toEqual(subscription);
  });

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/fcm/send/abc',
    'https://user:pass@fcm.googleapis.com/abc',
    'https://fcm.googleapis.com.example.org/abc',
    'https://evilnotify.windows.com/abc',
    'https://169.254.169.254/latest/meta-data',
    'https://localhost/abc',
    'not a url',
  ])('refuses %s', (endpoint) => {
    const { subscription } = pushBrowser(endpoint);
    expect(pushSubscriptionSchema.safeParse(subscription).success).toBe(false);
  });

  it('refuses keys of the wrong size', () => {
    const { subscription } = pushBrowser();
    for (const keys of [
      { ...subscription.keys, auth: 'short' },
      { ...subscription.keys, p256dh: key(4) },
    ])
      expect(
        pushSubscriptionSchema.safeParse({ ...subscription, keys }).success,
      ).toBe(false);
  });

  it('seals a subscription to its device and key', () => {
    const { subscription } = pushBrowser();
    const id = deviceId(subscription.endpoint);
    const sealed = sealSubscription(push, subscription);
    for (const secret of [
      subscription.endpoint,
      subscription.keys.auth,
      subscription.keys.p256dh,
    ])
      expect(Buffer.from(sealed, 'base64').toString('latin1')).not.toContain(
        secret,
      );
    expect(openSubscription(push, id, sealed)).toEqual(subscription);
    expect(openSubscription(push, deviceId('other'), sealed)).toBeNull();
    const replaced = config({
      ...settings,
      NOTIFICATION_VAPID_PRIVATE_KEY: key(8),
    });
    expect(openSubscription(replaced, id, sealed)).toBeNull();
  });
});

describe('sending a push', () => {
  it('sends a message only the browser can read, signed for its push service', async () => {
    const browser = pushBrowser();
    answer(201);
    const payload = pushPayload({ title: 'A title', body: 'Vote: Ja, 日本' });
    expect(await sendPush(push, browser.subscription, payload)).toBe(true);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe(browser.subscription.endpoint);
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual' });
    const body = Buffer.from(init?.body as Uint8Array);
    expect(body.toString('latin1')).not.toContain('A title');
    expect(decryptPush(browser, body)).toBe(payload);

    const headers = new Headers(init?.headers);
    expect(headers.get('content-encoding')).toBe('aes128gcm');
    expect(Number(headers.get('ttl'))).toBeGreaterThan(0);
    const [, token] = headers.get('authorization').match(/t=([^,]+), k=/);
    const [head, claims, signature] = token.split('.');
    expect(
      JSON.parse(Buffer.from(claims, 'base64url').toString()),
    ).toMatchObject({
      aud: 'https://fcm.googleapis.com',
      sub: 'https://preview.1694.io',
    });
    const point = Buffer.from(push.publicKey, 'base64url');
    const publicKey = createPublicKey({
      format: 'jwk',
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: point.subarray(1, 33).toString('base64url'),
        y: point.subarray(33).toString('base64url'),
      },
    });
    expect(
      verify(
        'sha256',
        Buffer.from(`${head}.${claims}`),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url'),
      ),
    ).toBe(true);
  });

  it.each([
    [404, 'gone'],
    [410, 'gone'],
    [400, false],
    [403, false],
    [302, false],
  ])('reads a %i as %s', async (status, result) => {
    answer(status);
    const { subscription } = pushBrowser();
    expect(await sendPush(push, subscription, '{}')).toBe(result);
  });

  it('passes on the delay of a rate limit', async () => {
    answer(429, { 'retry-after': '30' });
    expect(await sendPush(push, pushBrowser().subscription, '{}')).toEqual({
      retryAfterMs: 30_000,
    });
  });

  it('rejects when the push service is down', async () => {
    answer(503);
    await expect(
      sendPush(push, pushBrowser().subscription, '{}'),
    ).rejects.toThrow('Provider unavailable');
  });
});

describe('push wording', () => {
  const read = (text: string) =>
    JSON.parse(text) as { title: string; body: string; url?: string };

  it('keeps the title, the short text and one link on this site', () => {
    const notice = {
      title: 'A *new* action',
      message:
        'Read [Treasury \\[2\\]](/governance-actions/1) by \\*me\\*.\n\n[Open the action](/governance-actions/1?tab=votes)',
    };
    expect(read(chatText(notice, 'push', 'https://preview.1694.io'))).toEqual({
      title: 'A *new* action',
      body: 'Read Treasury [2] by *me*.',
      url: '/governance-actions/1?tab=votes',
    });
  });

  it('never links to another site', () => {
    const message =
      'About [it](/governance-actions/1).\n\n[Read](https://ipfs.io/ipfs/x)';
    expect(read(chatText({ title: 'T', message }, 'push'))).toEqual({
      title: 'T',
      body: 'About it.',
      url: '/governance-actions/1',
    });
  });

  it('stays under the size every push service accepts', () => {
    const long = '投票'.repeat(4000);
    const text = chatText({ title: long, message: long }, 'push');
    expect(Buffer.byteLength(text)).toBeLessThan(3000);
    expect(read(text).body.endsWith('…')).toBe(true);
  });

  it('writes a stored notice in the language of its reader', () => {
    const content = {
      kind: 'noteHidden',
      values: { title: 'My note', reason: '' },
      links: { open: '/notes/1' },
    } as unknown as Parameters<typeof chatNotice>[0];
    const english = read(chatNotice(content, 'en', 'push'));
    const german = read(chatNotice(content, 'de', 'push'));
    expect(english.url).toBe('/notes/1');
    expect(german.title).not.toBe(english.title);
  });
});
