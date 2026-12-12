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
    getDatasetFreshness: vi.fn((_query: Record<string, unknown>) =>
      Promise.resolve({}),
    ),
    download: vi.fn(async () => ({
      filename: 'proposals-intersect-cycle.csv',
      csv: 'title\r\nvalue\r\n',
    })),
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
        group: 'intersect',
        cycle: '2025-cardano-budget',
        search: 'treasury',
        sort: 'updatedAt',
        order: 'desc',
        categories: 'a,b',
      })
      .expect(200);
    expect(service.findAll).toHaveBeenCalledWith({
      page: 2,
      group: 'intersect',
      cycle: '2025-cardano-budget',
      search: 'treasury',
      sort: 'updatedAt',
      order: 'desc',
      categories: 'a,b',
    });
  });

  it('GET /actions-proposals applies the defaults', async () => {
    await http().get('/actions-proposals').expect(200);
    expect(service.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 1,
        search: '',
        order: 'desc',
      }),
    );
  });

  it.each([
    ['page', { page: 'x' }],
    ['order', { order: 'random' }],
    ['onchain', { onchain: 'maybe' }],
    ['group', { group: '../invalid' }],
  ])('GET /actions-proposals rejects a bad %s', async (path, query) => {
    const res = await http().get('/actions-proposals').query(query).expect(400);
    expectValidationError(res.body, 'query', path);
  });

  it('freshness ignores the retired threshold and forwards group/cycle', async () => {
    await http()
      .get('/actions-proposals/freshness')
      .query({ group: 'amaru', thresholdDays: 'invalid' })
      .expect(200);
    expect(service.getDatasetFreshness).toHaveBeenCalledWith(
      expect.objectContaining({ group: 'amaru' }),
    );
    expect(service.getDatasetFreshness.mock.calls[0][0]).not.toHaveProperty(
      'thresholdDays',
    );
  });
  it('download is CSV, not captured by the dynamic detail route', async () => {
    const r = await http()
      .get('/actions-proposals/download')
      .query({ categories: 'Core', page: 3 })
      .expect(200);
    expect(r.headers['content-type']).toContain('text/csv');
    expect(r.headers['content-disposition']).toContain(
      'attachment; filename="proposals-intersect-cycle.csv"',
    );
    expect(r.text).toBe('title\r\nvalue\r\n');
    expect(service.findOne).not.toHaveBeenCalled();
    expect(service.download).toHaveBeenCalledWith(
      expect.objectContaining({ categories: 'Core' }),
    );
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
