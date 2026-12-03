import { afterAll, beforeAll, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { createRequire } from 'node:module';
import type { Server } from 'node:http';
import lists from '../src/funding-groups/data/proposal-lists-2026-11-19.json';
const require = createRequire(__filename);
const { AppModule } =
  require('../src/app.module') as typeof import('../src/app.module');
let app: INestApplication;
beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = module.createNestApplication({ logger: ['error'] });
  await app.init();
}, 60_000);
afterAll(async () => {
  await app?.close();
});
it('serves a source-dated proposal with the real registered providers even before its action is indexed (#372)', async () => {
  const id = lists[0].proposalList.rows[0].id;
  const response = await request(app.getHttpServer() as Server)
    .get(`/actions-proposals/${encodeURIComponent(id)}`)
    .expect(200);
  const body = response.body as {
    record: {
      id: string;
      group: { slug: string };
      cycle: { slug: string };
      returned: { availability: string; scope: string };
      sources: { readAt: string }[];
      mandateAction: unknown;
    };
  };
  expect(body.record).toMatchObject({
    id,
    group: { slug: 'intersect' },
    cycle: { slug: '2025-cardano-budget' },
    returned: { availability: 'not attributable', scope: 'cycle' },
  });
  expect(body.record.sources.every((s) => Boolean(s.readAt))).toBe(true);
  const cycle = await request(app.getHttpServer() as Server)
    .get('/funding-groups/intersect/cycles/2025-cardano-budget')
    .expect(200);
  expect((cycle.body as { mandateAction: unknown }).mandateAction).toEqual(
    body.record.mandateAction,
  );
});

it('#378 serves source-only records over HTTP and returns 404 for an absent record', async () => {
  const id = lists[0].proposalList.rows[0].id;
  const response = await request(app.getHttpServer() as Server)
    .get(`/actions-proposals/records/${encodeURIComponent(id)}`)
    .expect(200);
  expect(response.headers['cache-control']).toBe('public, max-age=60');
  expect((response.body as { record: { id: string } }).record.id).toBe(id);
  await request(app.getHttpServer() as Server)
    .get('/actions-proposals/records/absent-source-record')
    .expect(404);
});
