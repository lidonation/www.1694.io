import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { Body, Controller, Post, type INestApplication } from '@nestjs/common';
import { configureInteractionBodies } from './interaction-bodies';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { CommentsController } from '../comments/comments.controller';
import { CommentsService } from '../comments/comments.service';
import { ReactionsController } from '../reactions/reactions.controller';
import { ReactionsService } from '../reactions/reactions.service';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { SESSION_COOKIE } from '../auth/session-cookie';

@Controller('other')
class OtherController {
  @Post() accept(@Body() body: unknown) {
    return { accepted: !!body };
  }
}

describe('interaction HTTP identity and input boundary', () => {
  let app: INestApplication;
  const comments = {
    getComments: vi.fn(async () => ({
      comments: [],
      total: 0,
      nextOffset: null,
    })),
    insertComment: vi.fn(async () => ({ id: 1 })),
    removeComment: vi.fn(async () => ({})),
  };
  const reactions = {
    getReactions: vi.fn(async () => []),
    insertReaction: vi.fn(async () => ({})),
    removeReaction: vi.fn(async () => ({})),
  };
  const jwt = new JwtService({ secret: 'interactions-test-only' });
  const cookie = `${SESSION_COOKIE}=${jwt.sign({ sub: 1, stakeKey: 'stakeA', loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: '1h' })}`;
  const http = () => request(app.getHttpServer());
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [CommentsController, ReactionsController, OtherController],
      providers: [
        JwtStrategy,
        {
          provide: ConfigService,
          useValue: { get: () => 'interactions-test-only' },
        },
        {
          provide: getDataSourceToken(),
          useValue: {
            getRepository: () => ({
              findOne: async () => ({ id: 1, stakeKey: 'stakeA' }),
            }),
          },
        },
        { provide: CommentsService, useValue: comments },
        { provide: ReactionsService, useValue: reactions },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false, bodyParser: false });
    configureInteractionBodies(app);
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());
  it.each([
    '/comments/1/note/add',
    '/comments/1/note/remove',
    '/reactions/add',
    '/reactions/remove',
  ])('requires a real session for %s', async (path) => {
    await http()
      .post(path)
      .send({
        comment: 'x',
        voter: 'B',
        rootEntity: 'note',
        rootEntityId: 1,
        id: 1,
        parentId: 1,
        parentEntity: 'note',
        type: 'like',
      })
      .expect(401);
    expect(comments.insertComment).not.toHaveBeenCalled();
  });
  it('ignores forged identity and root, preserving source', async () => {
    const source =
      '  # heading\n![x](https://example.org/a.png)\n<script>alert(1)</script>  ';
    await http()
      .post('/comments/4/comment/add')
      .set('Cookie', cookie)
      .send({
        comment: source,
        voter: 'B',
        rootEntity: 'note',
        rootEntityId: 999,
      })
      .expect(201);
    expect(comments.insertComment).toHaveBeenCalledWith(
      4,
      'comment',
      source,
      'stakeA',
    );
  });
  it('needs no body-supplied identity and removes by id', async () => {
    await http()
      .post('/comments/1/note/remove')
      .set('Cookie', cookie)
      .send({ id: 7, voter: 'B', comment: 'unused' })
      .expect(201);
    expect(comments.removeComment).toHaveBeenCalledWith(1, 'note', 7, 'stakeA');
  });
  it('derives reaction identity from the session', async () => {
    await http()
      .post('/reactions/add')
      .set('Cookie', cookie)
      .send({ parentId: 1, parentEntity: 'note', type: 'rocket', voter: 'B' })
      .expect(201);
    expect(reactions.insertReaction).toHaveBeenCalledWith(
      1,
      'note',
      'rocket',
      'stakeA',
    );
  });
  it.each([2001, 20000, 50000])(
    'accepts %i source characters',
    async (length) => {
      await http()
        .post('/comments/1/note/add')
        .set('Cookie', cookie)
        .send({ comment: 'a'.repeat(length) })
        .expect(201);
    },
  );
  it('refuses blank text and 50,001 characters without calling storage', async () => {
    await http()
      .post('/comments/1/note/add')
      .set('Cookie', cookie)
      .send({ comment: ' \n\t' })
      .expect(400);
    const res = await http()
      .post('/comments/1/note/add')
      .set('Cookie', cookie)
      .send({ comment: 'a'.repeat(50001) })
      .expect(413);
    expect(typeof res.body.message).toBe('string');
    expect(comments.insertComment).not.toHaveBeenCalled();
  });
  it.each(['/comments/1/note/add', '/reactions/add'])(
    'limits %s bodies to 256 KiB without touching storage',
    async (path) => {
      const res = await http()
        .post(path)
        .set('Cookie', cookie)
        .send({ comment: 'x', padding: 'x'.repeat(256 * 1024) })
        .expect(413);
      expect(typeof res.body.message).toBe('string');
      expect(comments.insertComment).not.toHaveBeenCalled();
      expect(reactions.insertReaction).not.toHaveBeenCalled();
    },
  );
  it('keeps unrelated bodies over 300 KiB accepted', async () => {
    await http()
      .post('/other')
      .send({ text: 'x'.repeat(300 * 1024) })
      .expect(201);
  });
  it('validates paging and marks private reads uncacheable', async () => {
    const res = await http()
      .get('/comments/1/note?offset=2&limit=3')
      .expect(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(comments.getComments).toHaveBeenCalledWith(1, 'note', undefined, {
      offset: 2,
      limit: 3,
    });
    await http().get('/comments/1/note?offset=-1').expect(400);
    await http().get('/comments/1/note?limit=51').expect(400);
  });
});
