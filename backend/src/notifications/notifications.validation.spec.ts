import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from 'vitest';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';

describe('NotificationsController request validation', () => {
  let app: INestApplication;
  const notificationService = {
    getNotifications: vi.fn(async () => []),
    createNotification: vi.fn(async () => ({})),
    markNotificationAsRead: vi.fn(async () => ({})),
    markNotificationAsUnread: vi.fn(async () => ({})),
  };
  const http = () => request(app.getHttpServer());
  const content = { title: 'Hi', message: 'New note', type: 'info' };

  beforeAll(async () => {
    app = await createValidationTestApp(NotificationsController, [
      { provide: NotificationsService, useValue: notificationService },
    ]);
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  it('GET /notifications/:recipientId/all validates the id', async () => {
    await http().get('/notifications/3/all').expect(200);
    expect(notificationService.getNotifications).toHaveBeenCalledWith('3');
    const res = await http().get('/notifications/undefined/all').expect(400);
    expectValidationError(res.body, 'param', 'recipientId');
  });

  it('POST /notifications/:recipientId/new accepts the request helper payload', async () => {
    await http()
      .post('/notifications/3/new')
      .send({ ...content, isRead: false, recipient: 'spoof' })
      .expect(201);
    expect(notificationService.createNotification).toHaveBeenCalledWith(
      { ...content, isRead: false },
      3,
    );
  });

  it.each([
    ['type', { ...content, type: 'success' }],
    ['title', { ...content, title: '' }],
    ['isPersistent', { ...content, isPersistent: 'yes' }],
  ])(
    'POST /notifications/:recipientId/new rejects a bad %s',
    async (path, body) => {
      const res = await http()
        .post('/notifications/3/new')
        .send(body)
        .expect(400);
      expectValidationError(res.body, 'body', path);
    },
  );

  it.each(['read', 'unread'])(
    'POST /notifications/:id/%s validates the id',
    async (action) => {
      await http().post(`/notifications/8/${action}`).expect(201);
      const res = await http().post(`/notifications/x/${action}`).expect(400);
      expectValidationError(res.body, 'param', 'notificationId');
    },
  );
});
