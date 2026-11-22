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
    app = await createValidationTestApp(ActionsProposalsController, [
      { provide: ActionsProposalsService, useValue: service },
    ]);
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

  it.each([
    ['/actions-proposals/5/comments', 'createComment'],
    ['/actions-proposals/poll/votes', 'createVote'],
  ] as const)('POST %s forwards { data } untouched', async (url, method) => {
    const data = { bd_poll_id: '1', vote_result: true, anything: 'kept' };
    await http()
      .post(url)
      .set('authorization', 'Bearer pdf')
      .send({ data, extra: 'dropped' })
      .expect(201);
    expect(service[method]).toHaveBeenCalledWith({ data }, 'Bearer pdf');
  });

  it.each(['/actions-proposals/5/comments', '/actions-proposals/poll/votes'])(
    'POST %s rejects a body without the data wrapper',
    async (url) => {
      const res = await http()
        .post(url)
        .send({ comment_text: 'hi' })
        .expect(400);
      expectValidationError(res.body, 'body', 'data');
    },
  );
});
