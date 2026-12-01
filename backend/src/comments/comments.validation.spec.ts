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
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';

describe('CommentsController request validation', () => {
  let app: INestApplication;
  const commentsService = {
    getComments: vi.fn(async () => []),
    insertComment: vi.fn(async () => ({ id: 1 })),
    removeComment: vi.fn(async () => ({})),
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createValidationTestApp(
      CommentsController,
      [{ provide: CommentsService, useValue: commentsService }],
      { stakeKey: 'session-stake' },
    );
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  it('GET /comments/:parentId/:parentEntity parses the id', async () => {
    await http().get('/comments/12/note').expect(200);
    expect(commentsService.getComments).toHaveBeenCalledWith(12, 'note');
  });

  it.each([
    ['/comments/abc/note', 'parentId'],
    ['/comments/12/drep', 'parentEntity'],
  ])('GET %s is rejected', async (url, path) => {
    const res = await http().get(url).expect(400);
    expectValidationError(res.body, 'param', path);
  });

  // What SingleNote.tsx / Comment.tsx send.
  const reply = {
    comment: 'Agreed',
    voter: 'stake_test1uq',
    rootEntity: 'note',
    rootEntityId: 3,
  };

  it('POST .../add accepts a reply to a comment', async () => {
    await http()
      .post('/comments/7/comment/add')
      .send({ ...reply, extra: true })
      .expect(201);
    expect(commentsService.insertComment).toHaveBeenCalledWith(
      7,
      'comment',
      'Agreed',
      'session-stake',
      'note',
      3,
    );
  });

  it.each([
    ['comment', { ...reply, comment: '  ' }],
    ['voter', { ...reply, voter: undefined }],
    ['rootEntity', { ...reply, rootEntity: 'drep' }],
    ['rootEntityId', { ...reply, rootEntityId: 'x' }],
  ])('POST .../add rejects a bad %s', async (path, body) => {
    const res = await http()
      .post('/comments/7/note/add')
      .send(body)
      .expect(400);
    expectValidationError(res.body, 'body', path);
    expect(commentsService.insertComment).not.toHaveBeenCalled();
  });

  it('POST .../remove validates the body', async () => {
    await http()
      .post('/comments/7/note/remove')
      .send({ comment: 'x', voter: 'v' })
      .expect(201);
    expect(commentsService.removeComment).toHaveBeenCalledWith(
      7,
      'note',
      'x',
      'session-stake',
    );
    const res = await http()
      .post('/comments/7/note/remove')
      .send({ comment: 'x' })
      .expect(400);
    expectValidationError(res.body, 'body', 'voter');
  });
});
