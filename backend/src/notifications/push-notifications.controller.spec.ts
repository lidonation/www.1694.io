import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { configureSessionSecurity } from '../auth/session-cookie';
import { configureInteractionBodies } from '../interactions/interaction-bodies';
import { AdderNotifications } from './adder-notifications';
import { chatChannelController } from './adder-notifications.controller';
import { pushBrowser } from './push-browser.fixture';
import { PushNotificationsController } from './push-notifications.controller';
import { deviceId } from './shared/web-push';

const owner = { role: 'delegator', credential: 'stake1owner' } as const;
const { subscription } = pushBrowser();
const device = deviceId(subscription.endpoint);
const push = {
  connect: vi.fn(),
  test: vi.fn(),
  disconnect: vi.fn(),
  retry: vi.fn(),
  unlink: vi.fn(),
};
const sessions = { requireNotificationOwner: vi.fn() };
let app: INestApplication;
const post = (path: string, body: object) =>
  request(app.getHttpServer() as Server)
    .post(`/voting-center/push/${path}`)
    .set('Origin', 'https://1694.io')
    .send(body);

beforeAll(async () => {
  const module = await Test.createTestingModule({
    controllers: [chatChannelController('push'), PushNotificationsController],
    providers: [
      {
        provide: AdderNotifications,
        useValue: {
          push,
          adapter: () => ({ retry: push.retry, unlink: push.unlink }),
        },
      },
      { provide: GovernanceSessionService, useValue: sessions },
    ],
  }).compile();
  app = module.createNestApplication({ bodyParser: false });
  configureSessionSecurity(app, 'https://1694.io');
  configureInteractionBodies(app);
  await app.init();
});
afterAll(() => app?.close());
beforeEach(() => {
  vi.clearAllMocks();
  sessions.requireNotificationOwner.mockResolvedValue(owner);
});

it('acts on one browser for the verified owner', async () => {
  push.connect.mockResolvedValue({ connected: true });
  push.test.mockResolvedValue({ delivered: true });
  await post('browser/connect', {
    ...owner,
    locale: 'de',
    // What browsers add to `PushSubscription.toJSON()`.
    subscription: { ...subscription, expirationTime: null },
  }).expect(201, { connected: true });
  expect(push.connect).toHaveBeenCalledWith(owner, subscription, 'de');
  await post('browser/test', { ...owner, device }).expect(201, {
    delivered: true,
  });
  expect(push.test).toHaveBeenCalledWith(owner, device);
  await post('browser/disconnect', { ...owner, device }).expect(204);
  expect(push.disconnect).toHaveBeenCalledWith(owner, device);
});

it('refuses another push address, a malformed device and another account', async () => {
  await post('browser/connect', {
    ...owner,
    subscription: { ...subscription, endpoint: 'https://10.0.0.1/admin' },
  }).expect(400);
  await post('browser/test', { ...owner, device: 'x' }).expect(400);
  for (const action of ['test', 'disconnect'])
    await post(`browser/${action}`, {
      ...owner,
      credential: 'stake1other',
      device,
    }).expect(409);
  for (const call of Object.values(push)) expect(call).not.toHaveBeenCalled();
});

it('shares retry and unlink with the other channels but has no link route', async () => {
  push.retry.mockResolvedValue({ retried: 2 });
  await post('retry', owner).expect(201, { retried: 2 });
  await post('unlink', owner).expect(201);
  expect(push.unlink).toHaveBeenCalledWith(owner);
  await post('link', owner).expect(404);
  await post('test', owner).expect(404);
});
