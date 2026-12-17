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
  NotificationTelegramController,
} from './adder-notifications.controller';
import { NotificationSubscriptionsController } from './notification-subscriptions.controller';
import { NotificationSubscriptions } from './notification-subscriptions';

let app: INestApplication;
const owner = { role: 'delegator', credential: 'stake1owner' } as const;
const notifications = {
  ingest: vi.fn(),
  verifyTelegram: vi.fn(),
  telegramStatus: vi.fn(),
  beginTelegramLink: vi.fn(),
  unlinkTelegram: vi.fn(),
  retryTelegram: vi.fn(),
};
const subscriptions = {
  add: vi.fn(),
  list: vi.fn().mockResolvedValue([]),
  remove: vi.fn(),
};
const sessions = { require: vi.fn().mockResolvedValue(owner) };

beforeAll(async () => {
  const module = await Test.createTestingModule({
    controllers: [
      AdderNotificationsController,
      NotificationTelegramController,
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
  sessions.require.mockResolvedValue(owner);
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
    sessions.require.mockRejectedValue(new UnauthorizedException());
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
    expect(subscriptions.add).toHaveBeenCalledWith(owner, 'drep1');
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
    for (const action of ['link', 'unlink', 'retry']) {
      await request(app.getHttpServer() as Server)
        .post(`/voting-center/telegram/${action}`)
        .set('Origin', 'https://1694.io')
        .send({ ...owner, credential: 'other' })
        .expect(409);
    }
    expect(subscriptions.add).not.toHaveBeenCalled();
    expect(subscriptions.remove).not.toHaveBeenCalled();
    expect(notifications.beginTelegramLink).not.toHaveBeenCalled();
    expect(notifications.unlinkTelegram).not.toHaveBeenCalled();
    expect(notifications.retryTelegram).not.toHaveBeenCalled();
  });
});
