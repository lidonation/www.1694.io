import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { bech32 } from 'bech32';
import * as request from 'supertest';
import { AppProposalAdapter } from './app-proposal.adapter';
import { ProposalsModule } from './proposals.module';
import { governanceReadOptions } from './governance-read.config';

it('boots and serves the incumbent HTTP routes without a db-sync URL', async () => {
  type TestApp = INestApplication<Parameters<typeof request>[0]>;
  let app: TestApp | undefined;
  const module = await Test.createTestingModule({ imports: [ProposalsModule] })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService({ GOVERNANCE_READ_SOURCE: 'current' }))
    .overrideProvider(AppProposalAdapter)
    .useValue({
      search: jest.fn().mockResolvedValue([]),
      detail: jest.fn().mockResolvedValue(null),
    })
    .compile();
  try {
    app = module.createNestApplication<TestApp>();
    await app.init();
    const server: Parameters<typeof request>[0] = app.getHttpServer();
    await request(server).get('/proposals?query=info').expect(200, []);
    await request(server).get('/proposals/missing').expect(404);
    const pool = bech32.encode('pool', bech32.toWords(Buffer.alloc(28, 1)));
    await request(server)
      .get(`/governance-analytics/voting-power/spo/${pool}?from=1198&to=1198`)
      .expect(503);
    await request(server)
      .get(
        '/governance-analytics/voting-power/unsupported/invalid?from=-1&to=99999',
      )
      .expect(400);
  } finally {
    await app?.close();
  }
});

it('requires a separate URL for opt-in and disables vote promotion in compare', () => {
  expect(() =>
    governanceReadOptions(
      new ConfigService({ GOVERNANCE_READ_SOURCE: 'dbsync' }),
    ),
  ).toThrow('GOVERNANCE_DBSYNC_URL');
  const url = 'postgresql://reader@db.example.invalid/cexplorer';
  expect(
    governanceReadOptions(
      new ConfigService({
        GOVERNANCE_READ_SOURCE: 'compare',
        GOVERNANCE_DBSYNC_URL: url,
        GOVERNANCE_DBSYNC_VOTES: 'true',
      }),
    ),
  ).toEqual({ mode: 'compare', url, voteCounts: false });
});
