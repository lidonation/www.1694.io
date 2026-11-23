import { INestApplication, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getDataSourceToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { Server } from 'http';
import { of, throwError } from 'rxjs';
import { ActionsProposalsModule } from '../src/actions-proposals/actions-proposals.module';
import { Drep } from '../src/entities/governance/drep.entity';

const jwt = new JwtService();
const token = jwt.sign({ dRepID: 'drep1known' }, { secret: 'local-test' });
const authorization = `Bearer ${token}`;
const comment = { bd_proposal_id: '12', comment_text: 'private comment' };
const vote = { bd_poll_id: '34', vote_result: true };

describe('Proposal relay HTTP contract', () => {
  let app: INestApplication;
  let server: Server;
  const post = jest.fn();
  const findOne = jest.fn();
  const getRepository = jest.fn().mockReturnValue({ findOne });
  let consoleLog: jest.SpyInstance;
  let nestLog: jest.SpyInstance;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [ActionsProposalsModule],
    })
      .useMocker((dependency) => {
        if (dependency === HttpService) return { post };
        if (dependency === ConfigService)
          return { get: () => 'http://govtool.test' };
        if (dependency === JwtService) return jwt;
        if (dependency === getDataSourceToken()) return { getRepository };
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
    server = app.getHttpServer() as Server;
  });
  beforeEach(() => {
    post.mockReset().mockReturnValue(of({ data: { id: 1 } }));
    findOne.mockReset().mockResolvedValue({ votingPowerAda: '1234567.123456' });
    getRepository.mockClear();
    consoleLog = jest.spyOn(console, 'error').mockImplementation();
    nestLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await app.close();
  });

  test.each([
    '/actions-proposals/12/comments',
    '/actions-proposals/poll/votes',
  ])('requires authorization before calling %s', async (path) => {
    await request(server).post(path).send({ data: comment }).expect(401);
    expect(post).not.toHaveBeenCalled();
    expect(findOne).not.toHaveBeenCalled();
  });

  test.each([
    {},
    { data: null },
    { data: [] },
    { data: 'text' },
    { data: { comment_text: 'text' } },
    { data: { ...comment, comment_text: '' } },
    { data: { ...comment, comment_text: ' \n\t ' } },
    { data: { ...comment, comment_text: 'x'.repeat(2501) } },
    { data: { ...comment, comment_text: 123 } },
    { data: { ...comment, bd_proposal_id: {} } },
    { data: { ...comment, bd_proposal_id: '0' } },
    { data: { ...comment, bd_proposal_id: '1'.repeat(21) } },
    { data: { ...comment, comment_parent_id: null } },
    { data: { ...comment, comment_parent_id: [] } },
  ])('rejects invalid comment %p without upstream work', async (body) => {
    await request(server)
      .post('/actions-proposals/12/comments')
      .set('Authorization', authorization)
      .send(body)
      .expect(400);
    expect(post).not.toHaveBeenCalled();
  });

  test.each([
    {},
    { data: {} },
    { data: null },
    { data: [] },
    { data: { ...vote, vote_result: 'true' } },
    { data: { ...vote, vote_result: 1 } },
    { data: { ...vote, vote_result: null } },
    { data: { bd_poll_id: '34' } },
    { data: { vote_result: false } },
  ])('rejects invalid poll response %p without upstream work', async (body) => {
    await request(server)
      .post('/actions-proposals/poll/votes')
      .set('Authorization', authorization)
      .send(body)
      .expect(400);
    expect(post).not.toHaveBeenCalled();
    expect(findOne).not.toHaveBeenCalled();
  });

  test.each([undefined, '99'])(
    'keeps only comment fields, including optional reply %p',
    async (parent) => {
      const data = { ...comment, ...(parent && { comment_parent_id: parent }) };
      await request(server)
        .post('/actions-proposals/12/comments')
        .set('Authorization', authorization)
        .send({
          data: {
            ...data,
            drep_id: 'other',
            user_id: 'other',
            unknown: { a: 1 },
          },
          extra: 'drop',
        })
        .expect(201, { id: 1 });
      expect(post).toHaveBeenCalledWith(
        'http://govtool.test/comments',
        { data },
        {
          headers: {
            'Content-Type': 'application/json',
            Authorization: authorization,
          },
        },
      );
      expect(findOne).not.toHaveBeenCalled();
    },
  );

  test('accepts the 2500-character boundary unchanged for a non-DRep commenter', async () => {
    const nonDrep = `Bearer ${jwt.sign({ id: 1 }, { secret: 'test' })}`;
    const data = { ...comment, comment_text: 'x'.repeat(2500) };
    await request(server)
      .post('/actions-proposals/12/comments')
      .set('Authorization', nonDrep)
      .send({ data })
      .expect(201);
    expect(post).toHaveBeenCalledWith(
      expect.any(String),
      { data },
      expect.any(Object),
    );
  });

  test.each([true, false])(
    'uses indexed ADA voting power for vote=%s, dropping caller fields',
    async (result) => {
      await request(server)
        .post('/actions-proposals/poll/votes')
        .set('Authorization', authorization)
        .send({
          data: {
            ...vote,
            vote_result: result,
            drep_id: 'other',
            user_id: 'other',
            drep_voting_power: '999999999999',
            unknown: 'drop',
          },
        })
        .expect(201, { id: 1 });
      expect(getRepository).toHaveBeenCalledWith(Drep);
      expect(findOne).toHaveBeenCalledWith({
        where: [{ drepId: 'drep1known' }, { hex: 'drep1known' }],
        select: { votingPowerAda: true },
      });
      expect(post).toHaveBeenCalledWith(
        'http://govtool.test/bd-poll-votes',
        {
          data: {
            ...vote,
            vote_result: result,
            drep_voting_power: '1234567.123456',
          },
        },
        {
          headers: {
            'Content-Type': 'application/json',
            Authorization: authorization,
          },
        },
      );
    },
  );

  test('matches the raw hex DRep claim sent by the current frontend', async () => {
    const hex = 'ab'.repeat(28);
    const header = `Bearer ${jwt.sign({ dRepID: hex }, { secret: 'test' })}`;
    await request(server)
      .post('/actions-proposals/poll/votes')
      .set('Authorization', header)
      .send({ data: vote })
      .expect(201);
    expect(findOne).toHaveBeenCalledWith({
      where: [{ drepId: hex }, { hex }],
      select: { votingPowerAda: true },
    });
  });

  test.each([null, { votingPowerAda: null }])(
    'uses zero for unknown or unpopulated DRep %p',
    async (row) => {
      findOne.mockResolvedValue(row);
      await request(server)
        .post('/actions-proposals/poll/votes')
        .set('Authorization', authorization)
        .send({ data: vote })
        .expect(201);
      expect(post).toHaveBeenCalledWith(
        expect.any(String),
        { data: { ...vote, drep_voting_power: '0' } },
        expect.any(Object),
      );
    },
  );

  test.each([
    'Bearer invalid',
    `Bearer ${jwt.sign({ id: 1 }, { secret: 'test' })}`,
  ])(
    'leaves invalid/missing DRep claims to GovTool without a DB lookup',
    async (header) => {
      await request(server)
        .post('/actions-proposals/poll/votes')
        .set('Authorization', header)
        .send({ data: vote })
        .expect(201);
      expect(findOne).not.toHaveBeenCalled();
      expect(post).toHaveBeenCalledWith(
        expect.any(String),
        { data: { ...vote, drep_voting_power: '0' } },
        expect.any(Object),
      );
    },
  );

  test.each([
    [400, 400],
    [401, 401],
    [403, 403],
    [404, 404],
    [500, 502],
    [undefined, 503],
  ])(
    'maps status %p with no sensitive logging',
    async (status, expectedStatus) => {
      const error = {
        message: `${token} private comment`,
        config: { headers: { Authorization: authorization }, data: comment },
        response: status
          ? { status, data: { message: `${token} private comment` } }
          : undefined,
      };
      post.mockReturnValue(throwError(() => error));
      for (const [path, data] of [
        ['/actions-proposals/12/comments', comment],
        ['/actions-proposals/poll/votes', vote],
      ] as const) {
        await request(server)
          .post(path)
          .set('Authorization', authorization)
          .send({ data })
          .expect(expectedStatus);
      }
      const output = JSON.stringify([
        consoleLog.mock.calls,
        nestLog.mock.calls,
      ]);
      expect(output).not.toContain(token);
      expect(output).not.toContain('private comment');
      expect(consoleLog).not.toHaveBeenCalled();
      expect(nestLog).toHaveBeenCalledTimes(2);
    },
  );
});
