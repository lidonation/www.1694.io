import { ProposalVotesService } from './proposal-votes.service';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ProposalsController } from './proposals.controller';
import { ProposalsService } from './proposals.service';
import { VoterController } from 'src/voter/voter.controller';
import { VoterService } from 'src/voter/voter.service';
import { VoterOgWatch } from 'src/og-images/voter-og.watch';
import { MetricsController } from 'src/proposal-metrics/metrics-controller';
import { MetricsService } from 'src/proposal-metrics/metrics-service';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';

describe('ProposalsController request validation', () => {
  let app: INestApplication;
  const service = {
    getProposalByQuery: vi.fn(async () => []),
    getProposalById: vi.fn(async () => ({})),
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createValidationTestApp(ProposalsController, [
      { provide: ProposalsService, useValue: service },
      {
        provide: ProposalVotesService,
        useValue: { list: vi.fn(async () => ({})) },
      },
    ]);
  });
  afterAll(() => app.close());

  it('GET /proposals accepts a query string, empty included', async () => {
    await http().get('/proposals').query({ query: 'abcd#0' }).expect(200);
    expect(service.getProposalByQuery).toHaveBeenCalledWith('abcd#0');
    await http().get('/proposals?query=').expect(200);
  });

  it('validates vote body, paging and repeated values at the HTTP boundary', async () => {
    await http().get('/proposals/action/votes').expect(200);
    for (const query of [
      'body=x',
      'page=0',
      'pageSize=101',
      'vote=yes&vote=no',
      'q=a&q=b',
    ])
      await http().get(`/proposals/action/votes?${query}`).expect(400);
  });

  it('GET /proposals rejects a missing query', async () => {
    const res = await http().get('/proposals').expect(400);
    expectValidationError(res.body, 'query', 'query');
  });
});

describe('VoterController request validation', () => {
  let app: INestApplication;
  const service = {
    getVoter: vi.fn(async () => ({})),
    getGovActions: vi.fn(async () => ({})),
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createValidationTestApp(VoterController, [
      { provide: VoterService, useValue: service },
      { provide: VoterOgWatch, useValue: { served: vi.fn() } },
    ]);
  });
  afterAll(() => app.close());

  it('GET /voters/:id/governance-actions defaults paging', async () => {
    await http().get('/voters/stake1u/governance-actions').expect(200);
    expect(service.getGovActions).toHaveBeenCalledWith(
      'stake1u',
      1,
      6,
      undefined,
    );
    await http()
      .get('/voters/stake1u/governance-actions')
      .query({ page: 3 })
      .expect(200);
    expect(service.getGovActions).toHaveBeenLastCalledWith(
      'stake1u',
      3,
      6,
      undefined,
    );
  });

  it('passes the DRep filter and rejects a repeated filter', async () => {
    await http()
      .get('/voters/stake1u/governance-actions')
      .query({ drep: 'drep1a' })
      .expect(200);
    expect(service.getGovActions).toHaveBeenLastCalledWith(
      'stake1u',
      1,
      6,
      'drep1a',
    );
    await http()
      .get('/voters/stake1u/governance-actions?drep=a&drep=b')
      .expect(400);
  });

  it('GET /voters/:id/governance-actions rejects a bad page', async () => {
    const res = await http()
      .get('/voters/stake1u/governance-actions')
      .query({ page: '-1' })
      .expect(400);
    expectValidationError(res.body, 'query', 'page');
  });
});

describe('MetricsController request validation', () => {
  let app: INestApplication;
  const service = {
    getProposalMetrics: vi.fn(async () => ({})),
    getCatalystParticipation: vi.fn(async () => ({})),
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createValidationTestApp(MetricsController, [
      { provide: MetricsService, useValue: service },
    ]);
  });
  afterAll(() => app.close());

  it('GET /metrics passes the comma lists through', async () => {
    await http().get('/metrics?s=x&category=a%2Cb').expect(200);
    expect(service.getProposalMetrics).toHaveBeenCalledWith(
      'x',
      'a,b',
      undefined,
    );
  });

  it('GET /metrics rejects a repeated category', async () => {
    const res = await http().get('/metrics?category=a&category=b').expect(400);
    expectValidationError(res.body, 'query', 'category');
  });
});
