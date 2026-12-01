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
import { ReactionsController } from './reactions.controller';
import { ReactionsService } from './reactions.service';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';

describe('ReactionsController request validation', () => {
  let app: INestApplication;
  const reactionsService = {
    insertReaction: vi.fn(async () => ({})),
    removeReaction: vi.fn(async () => ({})),
  };
  const http = () => request(app.getHttpServer());
  const reaction = {
    type: 'thumbsup',
    parentId: 4,
    parentEntity: 'note',
    voter: 'stake_test1uq',
  };

  beforeAll(async () => {
    app = await createValidationTestApp(
      ReactionsController,
      [{ provide: ReactionsService, useValue: reactionsService }],
      { stakeKey: 'stake-session' },
    );
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  it.each(['add', 'remove'])(
    'POST /reactions/%s accepts the frontend payload',
    async (action) => {
      await http().post(`/reactions/${action}`).send(reaction).expect(201);
      const method =
        action === 'add'
          ? reactionsService.insertReaction
          : reactionsService.removeReaction;
      expect(method).toHaveBeenCalledWith(
        4,
        'note',
        'thumbsup',
        'stake-session',
      );
    },
  );

  it.each([
    ['type', { ...reaction, type: 'heart' }],
    ['parentId', { ...reaction, parentId: 'four' }],
    ['parentEntity', { ...reaction, parentEntity: 'drep' }],
    ['parentId', { ...reaction, parentId: 2147483648 }],
  ])('rejects a bad %s', async (path, body) => {
    const res = await http().post('/reactions/add').send(body).expect(400);
    expectValidationError(res.body, 'body', path);
    expect(reactionsService.insertReaction).not.toHaveBeenCalled();
  });
});
