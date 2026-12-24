import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import request from 'supertest';
import type { Server } from 'node:http';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { configureSessionSecurity } from '../auth/session-cookie';
import { configureInteractionBodies } from '../interactions/interaction-bodies';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import { AdderNotifications } from './adder-notifications';
import {
  AdderNotificationsController,
  NotificationDiscordController,
  chatChannelControllers,
} from './adder-notifications.controller';
import { NotificationSubscriptionsController } from './notification-subscriptions.controller';
import { NotificationSubscriptions } from './notification-subscriptions';
import { DrepGatewayReads } from '../voter/drep-gateway-reads';

let app: INestApplication;
const owner = { role: 'delegator', credential: 'stake1owner' } as const;
const notifications = {
  ingest: vi.fn(),
  verifyTelegram: vi.fn(),
  telegramStatus: vi.fn(),
  beginTelegramLink: vi.fn(),
  unlinkTelegram: vi.fn(),
  retryTelegram: vi.fn(),
  discordStatus: vi.fn(),
  beginDiscordLink: vi.fn(),
  unlinkDiscord: vi.fn(),
  retryDiscord: vi.fn(),
  testDiscord: vi.fn(),
  completeDiscordLink: vi.fn(),
  adapter: (channel: 'telegram' | 'discord') =>
    channel === 'telegram'
      ? {
          status: notifications.telegramStatus,
          beginLink: notifications.beginTelegramLink,
          retry: notifications.retryTelegram,
          unlink: notifications.unlinkTelegram,
        }
      : {
          status: notifications.discordStatus,
          beginLink: notifications.beginDiscordLink,
          retry: notifications.retryDiscord,
          unlink: notifications.unlinkDiscord,
          test: notifications.testDiscord,
        },
};
const subscriptions = {
  add: vi.fn(),
  list: vi.fn().mockResolvedValue([]),
  remove: vi.fn(),
};
const sessions = {
  requireNotificationOwner: vi.fn().mockResolvedValue(owner),
  verifiedIdentities: vi.fn().mockResolvedValue([owner]),
};

beforeAll(async () => {
  const module = await Test.createTestingModule({
    controllers: [
      AdderNotificationsController,
      NotificationDiscordController,
      ...chatChannelControllers,
      NotificationSubscriptionsController,
    ],
    providers: [
      {
        provide: ConfigService,
        useValue: new ConfigService({
          ADDER_NOTIFICATION_WEBHOOK_SECRET: 'adder-secret',
          NOTIFICATION_TELEGRAM_WEBHOOK_SECRET: 'telegram-secret',
        }),
      },
      { provide: AdderNotifications, useValue: notifications },
      { provide: GovernanceSessionService, useValue: sessions },
      { provide: NotificationSubscriptions, useValue: subscriptions },
      { provide: RuntimeConfigService, useValue: { isEnabled: () => false } },
      {
        provide: DrepGatewayReads,
        useValue: { names: () => Promise.resolve(new Map()) },
      },
    ],
  }).compile();
  app = module.createNestApplication({ bodyParser: false });
  configureSessionSecurity(app, 'https://1694.io');
  configureInteractionBodies(app);
  await app.init();
});
afterAll(async () => {
  await app?.close();
});
beforeEach(() => {
  vi.clearAllMocks();
  sessions.requireNotificationOwner.mockReset().mockResolvedValue(owner);
  sessions.verifiedIdentities.mockReset().mockResolvedValue([owner]);
});

describe('notification route authentication with production middleware', () => {
  it('accepts secret-authenticated Adder and Telegram requests without browser Origin', async () => {
    await request(app.getHttpServer() as Server)
      .post('/notification-events/adder')
      .set(
        'Authorization',
        `Basic ${Buffer.from('adder:adder-secret').toString('base64')}`,
      )
      .set('X-Adder-Delivery-ID', 'd1')
      .send({ type: 'input.governance' })
      .expect(201);
    expect(notifications.ingest).toHaveBeenCalledWith('d1', {
      type: 'input.governance',
    });
    await request(app.getHttpServer() as Server)
      .post('/notification-events/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', 'telegram-secret')
      .send({ update_id: 1 })
      .expect(201);
    expect(notifications.verifyTelegram).toHaveBeenCalledWith({ update_id: 1 });
  });

  it('refuses incorrect/missing secrets, even with an allowed browser Origin', async () => {
    for (const token of ['', 'Bearer wrong', 'Bearer telegram-secret']) {
      await request(app.getHttpServer() as Server)
        .post('/notification-events/adder')
        .set('Origin', 'https://1694.io')
        .set('Authorization', token)
        .send({})
        .expect(401);
    }
    await request(app.getHttpServer() as Server)
      .post('/notification-events/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', 'wrong')
      .send({})
      .expect(401);
    expect(notifications.ingest).not.toHaveBeenCalled();
    expect(notifications.verifyTelegram).not.toHaveBeenCalled();
  });

  it('keeps browser mutation Origin checks and verified governance session checks', async () => {
    await request(app.getHttpServer() as Server)
      .post('/voting-center/subscriptions')
      .send({ ...owner, drep: 'drep1' })
      .expect(403);
    sessions.requireNotificationOwner.mockRejectedValue(
      new UnauthorizedException(),
    );
    await request(app.getHttpServer() as Server)
      .get('/voting-center/subscriptions')
      .expect(401);
    await request(app.getHttpServer() as Server)
      .post('/voting-center/telegram/link')
      .set('Origin', 'https://1694.io')
      .send(owner)
      .expect(401);
    expect(notifications.beginTelegramLink).not.toHaveBeenCalled();
    expect(subscriptions.list).not.toHaveBeenCalled();
  });

  it('rejects caller-supplied recipient and validates subscription request body', async () => {
    await request(app.getHttpServer() as Server)
      .post('/voting-center/subscriptions')
      .set('Origin', 'https://1694.io')
      .send({ ...owner, drep: 'drep1', recipient: 'victim' })
      .expect(400);
    await request(app.getHttpServer() as Server)
      .post('/voting-center/subscriptions')
      .set('Origin', 'https://1694.io')
      .send({ ...owner, drep: 'drep1' })
      .expect(201);
    expect(subscriptions.add).toHaveBeenCalledWith(owner, 'drep1', undefined);
  });

  it('rejects oversized webhook payloads before invoking the service', async () => {
    await request(app.getHttpServer() as Server)
      .post('/notification-events/adder')
      .set(
        'Authorization',
        `Basic ${Buffer.from('adder:adder-secret').toString('base64')}`,
      )
      .send({ oversized: 'x'.repeat(513 * 1024) })
      .expect(413);
    expect(notifications.ingest).not.toHaveBeenCalled();
  });
  it('rejects stale role/account writes instead of mutating the newly active session', async () => {
    for (const path of [
      '/voting-center/subscriptions',
      '/voting-center/subscriptions/remove',
    ]) {
      await request(app.getHttpServer() as Server)
        .post(path)
        .set('Origin', 'https://1694.io')
        .send({ role: 'drep', credential: owner.credential, drep: 'drep1' })
        .expect(409);
    }
    for (const [channel, actions] of [
      ['telegram', ['link', 'unlink', 'retry']],
      ['discord', ['link', 'unlink', 'retry', 'test']],
    ] as const)
      for (const action of actions) {
        await request(app.getHttpServer() as Server)
          .post(`/voting-center/${channel}/${action}`)
          .set('Origin', 'https://1694.io')
          .send({ ...owner, credential: 'other' })
          .expect(409);
      }
    expect(subscriptions.add).not.toHaveBeenCalled();
    expect(subscriptions.remove).not.toHaveBeenCalled();
    expect(notifications.beginTelegramLink).not.toHaveBeenCalled();
    expect(notifications.unlinkTelegram).not.toHaveBeenCalled();
    expect(notifications.retryTelegram).not.toHaveBeenCalled();
    expect(notifications.beginDiscordLink).not.toHaveBeenCalled();
    expect(notifications.unlinkDiscord).not.toHaveBeenCalled();
    expect(notifications.retryDiscord).not.toHaveBeenCalled();
    expect(notifications.testDiscord).not.toHaveBeenCalled();
  });
});

describe('registry-driven chat channel routes', () => {
  const post = (path: string, extra = {}) =>
    request(app.getHttpServer() as Server)
      .post(path)
      .set('Origin', 'https://1694.io')
      .send({ ...owner, ...extra });

  it('dispatches each action to the channel adapter for the verified owner', async () => {
    notifications.beginTelegramLink.mockResolvedValue({ url: 'u' });
    notifications.testDiscord.mockResolvedValue({ delivered: true });
    const link = await post('/voting-center/telegram/link', {
      locale: 'de',
    }).expect(201);
    expect(link.body).toEqual({ url: 'u' });
    expect(notifications.beginTelegramLink).toHaveBeenCalledWith(
      owner,
      'de',
      undefined,
    );
    await post('/voting-center/telegram/link', { locale: 'fr' }).expect(400);
    expect(notifications.beginTelegramLink).toHaveBeenCalledTimes(1);
    const test = await post('/voting-center/discord/test').expect(201);
    expect(test.body).toEqual({ delivered: true });
    await post('/voting-center/discord/unlink').expect(201);
    expect(notifications.unlinkDiscord).toHaveBeenCalledWith(owner);
  });

  it('refuses unknown channels, unknown actions and a test the channel lacks', async () => {
    await post('/voting-center/matrix/link').expect(404);
    await post('/voting-center/telegram/test').expect(404);
    await post('/voting-center/discord/constructor').expect(404);
    await request(app.getHttpServer() as Server)
      .get('/voting-center/matrix')
      .expect(404);
  });
});

describe('Discord consent callback', () => {
  const callback = '/voting-center/discord/callback?code=abc&state=xyz';

  it('completes the link for the session that started it and returns a locked-down page', async () => {
    notifications.completeDiscordLink.mockResolvedValue(true);
    const response = await request(app.getHttpServer() as Server)
      .get(callback)
      .expect(200);
    expect(notifications.completeDiscordLink).toHaveBeenCalledWith(
      owner,
      'abc',
      'xyz',
    );
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-security-policy']).toContain(
      "default-src 'none'",
    );
    expect(response.text).toContain('Discord is connected');
    expect(response.text).not.toContain('xyz');
  });

  it('completes a link started for a verified role that is not the active one', async () => {
    const drep = { role: 'drep', credential: 'drep1owner' } as const;
    sessions.verifiedIdentities.mockResolvedValue([owner, drep]);
    notifications.completeDiscordLink.mockImplementation(
      (identity: { role: string }) => Promise.resolve(identity.role === 'drep'),
    );
    await request(app.getHttpServer() as Server)
      .get(callback)
      .expect(200);
    expect(notifications.completeDiscordLink.mock.calls).toEqual([
      [owner, 'abc', 'xyz'],
      [drep, 'abc', 'xyz'],
    ]);
  });

  it('shows a failure page without linking when the session is missing or the state is refused', async () => {
    sessions.verifiedIdentities.mockRejectedValueOnce(
      new UnauthorizedException(),
    );
    const signedOut = await request(app.getHttpServer() as Server)
      .get(callback)
      .expect(401);
    expect(signedOut.text).toContain('Discord was not connected');
    expect(notifications.completeDiscordLink).not.toHaveBeenCalled();
    notifications.completeDiscordLink.mockResolvedValue(false);
    await request(app.getHttpServer() as Server)
      .get(callback)
      .expect(400);
  });

  it('requires a verified session for status', async () => {
    sessions.requireNotificationOwner.mockRejectedValueOnce(
      new UnauthorizedException(),
    );
    await request(app.getHttpServer() as Server)
      .get('/voting-center/discord')
      .expect(401);
    expect(notifications.discordStatus).not.toHaveBeenCalled();
  });
});
