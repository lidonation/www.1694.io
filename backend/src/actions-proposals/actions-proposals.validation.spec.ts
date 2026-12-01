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
import { ActionsProposalsController } from './actions-proposals.controller';
import { ActionsProposalsService } from './actions-proposals.service';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';

describe('ActionsProposalsController request validation', () => {
  let app: INestApplication;
  const service = {
    findAll: vi.fn(async () => ({})),
    getDatasetFreshness: vi.fn(async () => ({})),
    findOne: vi.fn(async () => ({})),
    createComment: vi.fn(async () => ({})),
    createVote: vi.fn(async () => ({})),
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createValidationTestApp(
      ActionsProposalsController,
      [{ provide: ActionsProposalsService, useValue: service }],
      { stakeKey: 'stake-session' },
    );
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  it('GET /actions-proposals parses what getActionsProposals sends', async () => {
    await http()
      .get('/actions-proposals')
      .query({
        page: 2,
        pageSize: 12,
        s: 'treasury',
        sortBy: 'updatedAt',
        sortOrder: 'desc',
        category: 'a,b',
      })
      .expect(200);
    expect(service.findAll).toHaveBeenCalledWith({
      page: 2,
      pageSize: 12,
      search: 'treasury',
      sortBy: 'updatedAt',
      sortOrder: 'desc',
      category: ['a', 'b'],
      committee: [],
    });
  });

  it('GET /actions-proposals applies the defaults', async () => {
    await http().get('/actions-proposals').expect(200);
    expect(service.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 1,
        pageSize: 12,
        search: '',
        sortOrder: 'asc',
      }),
    );
  });

  it.each([
    ['page', { page: 'x' }],
    ['pageSize', { pageSize: '1000' }],
    ['sortOrder', { sortOrder: 'random' }],
  ])('GET /actions-proposals rejects a bad %s', async (path, query) => {
    const res = await http().get('/actions-proposals').query(query).expect(400);
    expectValidationError(res.body, 'query', path);
  });

  it('GET /actions-proposals/freshness still clamps in the handler', async () => {
    await http()
      .get('/actions-proposals/freshness')
      .query({ thresholdDays: 'invalid' })
      .expect(200);
    expect(service.getDatasetFreshness).toHaveBeenCalledWith(90);
  });

  it('strips unknown comment hints and uses the route proposal and session', async () => {
    await http()
      .post('/actions-proposals/5/comments')
      .send({
        data: { comment_text: 'text', drep_id: 'B', bd_proposal_id: '77' },
      })
      .expect(201);
    expect(service.createComment).toHaveBeenCalledWith(
      '5',
      { data: { comment_text: 'text' } },
      { stakeKey: 'stake-session' },
    );
  });
  it('validates a proposal-scoped poll response', async () => {
    await http()
      .post('/actions-proposals/5/poll/votes')
      .send({
        data: { bd_poll_id: '2', vote_result: true, drep_voting_power: '999' },
      })
      .expect(201);
    expect(service.createVote).toHaveBeenCalledWith(
      '5',
      { data: { bd_poll_id: '2', vote_result: true } },
      { stakeKey: 'stake-session' },
    );
    await http()
      .post('/actions-proposals/5/poll/votes')
      .send({ data: { bd_poll_id: '2', vote_result: 'true' } })
      .expect(400);
  });
  it('requires the data envelope', async () => {
    const r = await http()
      .post('/actions-proposals/5/comments')
      .send({ comment_text: 'text' })
      .expect(400);
    expectValidationError(r.body, 'body', 'data');
  });
});
