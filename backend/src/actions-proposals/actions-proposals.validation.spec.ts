import { bech32 } from 'bech32';
import { GovtoolSessionService } from '../auth/govtool-session.service';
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

const owner = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 2)));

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
      {
        provide: GovtoolSessionService,
        useValue: {
          resolve: async () => ({
            ownedDrepId: owner,
            govTool: { accessToken: 'server-credential' },
          }),
        },
      },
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

  it('POST /actions-proposals/poll/votes forwards the existing vote record', async () => {
    const data = { bd_poll_id: '1', vote_result: true };
    await http()
      .post('/actions-proposals/poll/votes')
      .set('authorization', 'Bearer pdf')
      .send({ data, extra: 'dropped' })
      .expect(201);
    expect(service.createVote).toHaveBeenCalledWith(
      { data },
      'Bearer server-credential',
    );
  });

  it('POST /actions-proposals/poll/votes accepts the proven Owner in hex form', async () => {
    const data = {
      bd_poll_id: '1',
      vote_result: true,
      drep_id: Buffer.alloc(28, 2).toString('hex'),
    };
    await http()
      .post('/actions-proposals/poll/votes')
      .send({ data })
      .expect(201);
    expect(service.createVote).toHaveBeenLastCalledWith(
      { data },
      'Bearer server-credential',
    );
  });

  it('POST /actions-proposals/poll/votes refuses a DRep other than the proven Owner', async () => {
    vi.mocked(service.createVote).mockClear();
    const other = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)));
    await http()
      .post('/actions-proposals/poll/votes')
      .send({ data: { bd_poll_id: '1', vote_result: true, drep_id: other } })
      .expect(403);
    expect(service.createVote).not.toHaveBeenCalled();
  });

  it('passes comment Markdown at the ceiling unchanged and strips undeclared fields', async () => {
    const source =
      ' #### A heading\n <b>example</b> ![image](https://example.invalid/image.png)\n';
    const data = {
      bd_proposal_id: '5',
      comment_parent_id: '2',
      comment_text: source.padEnd(50_000, ' '),
    };
    await http()
      .post('/actions-proposals/5/comments')
      .set('authorization', 'Bearer pdf')
      .send({ data: { ...data, drep_id: 'untrusted', extra: true } })
      .expect(201);
    expect(service.createComment).toHaveBeenCalledExactlyOnceWith(
      { data },
      'Bearer server-credential',
    );
  });

  it.each([
    ['missing comment text', '5', { bd_proposal_id: '5' }],
    ['blank comment text', '5', { bd_proposal_id: '5', comment_text: ' \n\t' }],
    ['wrong proposal', '5', { bd_proposal_id: '6', comment_text: 'Hello' }],
    [
      'invalid proposal id',
      'not-an-id',
      { bd_proposal_id: '5', comment_text: 'Hello' },
    ],
    [
      'invalid parent id',
      '5',
      { bd_proposal_id: '5', comment_parent_id: '0', comment_text: 'Hello' },
    ],
  ] as const)(
    'rejects %s before forwarding the comment',
    async (_case, id, data) => {
      await http()
        .post(`/actions-proposals/${id}/comments`)
        .send({ data })
        .expect(400);
      expect(service.createComment).not.toHaveBeenCalled();
    },
  );

  it('rejects a comment one character over the ceiling with the shared wording', async () => {
    const result = await http()
      .post('/actions-proposals/5/comments')
      .send({ data: { bd_proposal_id: '5', comment_text: 'x'.repeat(50_001) } })
      .expect(400);
    expect((result.body as { message?: string }).message).toContain(
      'This response is too long to send. The most the server accepts is 50,000 characters.',
    );
    expect(service.createComment).not.toHaveBeenCalled();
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
