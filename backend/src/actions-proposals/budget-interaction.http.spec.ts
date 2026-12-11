import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  it,
  expect,
  vi,
} from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { ActionsProposalsController } from './actions-proposals.controller';
import { ActionsProposalsService } from './actions-proposals.service';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { configureInteractionBodies } from '../interactions/interaction-bodies';
import { SESSION_COOKIE } from '../auth/session-cookie';

describe('budget discussion HTTP boundary', () => {
  let app: INestApplication;
  const service = {
    uploadCommentImage: vi.fn(async () => ({})),
    createComment: vi.fn(async () => ({})),
    createVote: vi.fn(async () => ({})),
    changeVote: vi.fn(async () => ({})),
    withdrawVote: vi.fn(async () => ({})),
    eligibility: vi.fn(async () => ({})),
    tally: vi.fn(async () => ({})),
  };
  const token = (secret = 'budget-test-only', expiresIn = 3600) =>
    new JwtService({ secret }).sign(
      {
        sub: 1,
        stakeKey: 'stakeA',
        loginMethod: 'hot_wallet',
        browserWalletChallengeVerified: true,
      },
      { expiresIn },
    );
  const cookie = () => `${SESSION_COOKIE}=${token()}`;
  beforeAll(async () => {
    const m = await Test.createTestingModule({
      controllers: [ActionsProposalsController],
      providers: [
        JwtStrategy,
        { provide: ConfigService, useValue: { get: () => 'budget-test-only' } },
        {
          provide: getDataSourceToken(),
          useValue: {
            getRepository: () => ({
              findOne: async () => ({ id: 1, stakeKey: 'stakeA' }),
            }),
          },
        },
        { provide: ActionsProposalsService, useValue: service },
      ],
    }).compile();
    app = m.createNestApplication({ logger: false, bodyParser: false });
    configureInteractionBodies(app);
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());
  const routes = [
    ['post', '/actions-proposals/1/comments'],
    ['post', '/actions-proposals/1/comments/images'],
    ['post', '/actions-proposals/1/poll/votes'],
    ['put', '/actions-proposals/1/poll/votes'],
    ['delete', '/actions-proposals/1/poll/votes'],
  ] as const;
  it.each(routes)(
    '%s %s rejects missing, expired and invalid sessions',
    async (method, path) => {
      for (const c of [
        undefined,
        `${SESSION_COOKIE}=${token('wrong')}`,
        `${SESSION_COOKIE}=${token('budget-test-only', -1)}`,
      ]) {
        let r = request(app.getHttpServer())[method](path);
        if (c) r = r.set('Cookie', c);
        await r
          .send({
            data: { comment_text: 'text', bd_poll_id: '2', vote_result: true },
          })
          .expect(401);
      }
      for (const m of Object.values(service)) expect(m).not.toHaveBeenCalled();
    },
  );
  it('accepts a session-bound multipart image and rejects oversized and identity fields', async () => {
    await request(app.getHttpServer())
      .post('/actions-proposals/1/comments/images')
      .set('Cookie', cookie())
      .attach('attachment', Buffer.from('bytes'), 'test.png')
      .expect(201);
    expect(service.uploadCommentImage).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({ originalname: 'test.png' }),
      expect.objectContaining({ stakeKey: 'stakeA' }),
    );
    service.uploadCommentImage.mockClear();
    await request(app.getHttpServer())
      .post('/actions-proposals/1/comments/images')
      .set('Cookie', cookie())
      .field('stakeKey', 'stakeB')
      .attach('attachment', Buffer.from('bytes'), 'test.png')
      .expect(400);
    const r = await request(app.getHttpServer())
      .post('/actions-proposals/1/comments/images')
      .set('Cookie', cookie())
      .attach('attachment', Buffer.alloc(10000001), 'test.png')
      .expect(413);
    expect(r.body.limitBytes).toBe(10000000);
    expect(service.uploadCommentImage).not.toHaveBeenCalled();
  });
  it('ignores author/proposal/power hints and preserves 50,000 source characters', async () => {
    const source =
      ' # h\n<script>x</script>![x](https://other.invalid/image) '.padEnd(
        50000,
        'a',
      );
    await request(app.getHttpServer())
      .post('/actions-proposals/1/comments')
      .set('Cookie', cookie())
      .send({
        data: {
          comment_text: source,
          drep_id: 'B',
          bd_proposal_id: '999',
          drep_voting_power: '999',
        },
      })
      .expect(201);
    expect(service.createComment).toHaveBeenCalledWith(
      '1',
      { data: { comment_text: source } },
      expect.objectContaining({ stakeKey: 'stakeA' }),
    );
  });
  it('accepts 50,000 non-ASCII source units within the shared 256 KB route body', async () => {
    await request(app.getHttpServer())
      .post('/actions-proposals/1/comments')
      .set('Cookie', cookie())
      .send({ data: { comment_text: '字'.repeat(50000) } })
      .expect(201);
    await request(app.getHttpServer())
      .post('/actions-proposals/1/comments')
      .set('Cookie', cookie())
      .send({ data: { comment_text: 'text' }, padding: 'x'.repeat(257 * 1024) })
      .expect(413);
  });
  it('rejects blank and oversized source before the service', async () => {
    await request(app.getHttpServer())
      .post('/actions-proposals/1/comments')
      .set('Cookie', cookie())
      .send({ data: { comment_text: ' \n ' } })
      .expect(400);
    const r = await request(app.getHttpServer())
      .post('/actions-proposals/1/comments')
      .set('Cookie', cookie())
      .send({ data: { comment_text: 'a'.repeat(50001) } })
      .expect(413);
    expect(typeof r.body.message).toBe('string');
    expect(service.createComment).not.toHaveBeenCalled();
  });
  it.each(['true', 1, null])('rejects nonboolean %s', async (vote_result) => {
    await request(app.getHttpServer())
      .post('/actions-proposals/1/poll/votes')
      .set('Cookie', cookie())
      .send({ data: { bd_poll_id: '2', vote_result } })
      .expect(400);
    expect(service.createVote).not.toHaveBeenCalled();
  });
  it('strips supplied identities on update and withdrawal', async () => {
    await request(app.getHttpServer())
      .put('/actions-proposals/1/poll/votes')
      .set('Cookie', cookie())
      .send({ data: { vote_result: false, id: 999, drep_id: 'B' } })
      .expect(200);
    expect(service.changeVote).toHaveBeenCalledWith(
      '1',
      { data: { vote_result: false } },
      expect.objectContaining({ stakeKey: 'stakeA' }),
    );
    await request(app.getHttpServer())
      .delete('/actions-proposals/1/poll/votes?id=999&drep_id=B')
      .set('Cookie', cookie())
      .send({ id: 999 })
      .expect(200);
    expect(service.withdrawVote).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({ stakeKey: 'stakeA' }),
    );
  });
  it('rejects bad ids and removes the old unscoped relay', async () => {
    await request(app.getHttpServer())
      .post('/actions-proposals/no/poll/votes')
      .set('Cookie', cookie())
      .send({ data: { bd_poll_id: '2', vote_result: true } })
      .expect(400);
    await request(app.getHttpServer())
      .post('/actions-proposals/poll/votes')
      .set('Cookie', cookie())
      .send({ data: {} })
      .expect(404);
  });
  it('keeps eligibility private and the tally public/revalidated', async () => {
    const e = await request(app.getHttpServer())
      .get('/actions-proposals/1/eligibility')
      .expect(200);
    expect(e.headers['cache-control']).toBe('private, no-store');
    const t = await request(app.getHttpServer())
      .get('/actions-proposals/1/poll/tally')
      .expect(200);
    expect(t.headers['cache-control']).toBe(
      'public, max-age=0, must-revalidate',
    );
  });
});
