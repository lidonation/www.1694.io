import { afterAll, beforeAll, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import { Test } from '@nestjs/testing';
import { createRequire } from 'node:module';
import request from 'supertest';
import type { EntitiesPage } from '../src/entity-registry/entities.types';
import { fakeGateway } from './gateway-actions.fake';

// Match TypeORM's require-based entity globs, as the governance action acceptance does.
const require = createRequire(__filename);
const { AppModule } =
  require('../src/app.module') as typeof import('../src/app.module');
const { BlockfrostService } =
  require('../src/blockfrost/blockfrost.service') as typeof import('../src/blockfrost/blockfrost.service');
const { CHAIN_CACHE, GatewayActions } =
  require('../src/governance/gateway-actions') as typeof import('../src/governance/gateway-actions');
let app: INestApplication;
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(BlockfrostService)
    .useValue({ getLatestBlock: () => Promise.resolve({ epoch: 100 }) })
    .overrideProvider(GatewayActions)
    .useValue(fakeGateway())
    .overrideProvider(CHAIN_CACHE)
    .useValue({
      get: () => Promise.resolve(null),
      set: () => Promise.resolve(),
    })
    .compile();
  app = module.createNestApplication({ logger: false });
  await app.init();
}, 60_000);
afterAll(async () => {
  await app?.close();
});

it('mounts the public entity directory in the real application with seeded registry facts', async () => {
  const response = await request(app.getHttpServer() as Server)
    .get('/entities?q=%20aMaRu%20&sort=name')
    .expect(200);
  const page = response.body as EntitiesPage;
  expect(page).toMatchObject({
    totalEntities: 4,
    totalItems: 1,
    itemsPerPage: 24,
    readAt: '2026-11-19',
    stale: null,
  });
  expect(page.data[0]).toMatchObject({
    slug: 'amaru',
    name: 'Amaru',
    governanceActionsCount: 3,
    offChainProposalsCount: 0,
    status: 'unclaimed',
    logoAllowed: true,
    awarded: { kind: 'on group page', groups: ['amaru'] },
  });
});
