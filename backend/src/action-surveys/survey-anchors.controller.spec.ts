import { type INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { MetadataRateGuard } from '../drep/metadata-rate.guard';
import { canonicalActionId } from '../governance/action-id';
import { SurveyAnchorsController } from './survey-anchors.controller';
import { SurveyAnchorsService } from './survey-anchors.service';

const tx = 'a'.repeat(64);
const url = 'https://example.org/anchor';
const check = vi.fn();
const linkKit = vi.fn();
const authenticate = vi.fn();
const rateLimit = vi.fn();
let app: INestApplication;
const api = () => request(app.getHttpServer() as Parameters<typeof request>[0]);

beforeEach(async () => {
  vi.resetAllMocks();
  authenticate.mockReturnValue(true);
  rateLimit.mockReturnValue(true);
  check.mockResolvedValue({ hash: { status: 'pass' } });
  linkKit.mockResolvedValue({ submitActionInEpoch: 123 });
  const module = await Test.createTestingModule({
    controllers: [SurveyAnchorsController],
    providers: [
      { provide: SurveyAnchorsService, useValue: { check, linkKit } },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({ canActivate: authenticate })
    .overrideGuard(MetadataRateGuard)
    .useValue({ canActivate: rateLimit })
    .compile();
  app = module.createNestApplication({ logger: false });
  await app.init();
});
afterEach(async () => {
  await app?.close();
});

it('normalizes input and checks the metadata rate limit before running the checker', async () => {
  const actionId = `${tx}#1`;
  await api()
    .post('/surveys/anchor-check')
    .send({
      url,
      hash: tx.toUpperCase(),
      actionId: canonicalActionId(actionId),
    })
    .expect(200)
    .expect('Cache-Control', 'no-store');
  expect(check).toHaveBeenCalledExactlyOnceWith({ url, hash: tx, actionId });
  expect(authenticate).toHaveBeenCalledBefore(rateLimit);
  expect(rateLimit).toHaveBeenCalledBefore(check);
});

it('rejects invalid hashes, action IDs, and route indices', async () => {
  await api()
    .post('/surveys/anchor-check')
    .send({ url, hash: 'bad' })
    .expect(400);
  await api()
    .post('/surveys/anchor-check')
    .send({ url, actionId: 'bad' })
    .expect(400);
  await api().get(`/surveys/${tx}/65536/link-kit`).expect(400);
  expect(check).not.toHaveBeenCalled();
  expect(linkKit).not.toHaveBeenCalled();
});

it('requires authentication for both routes', async () => {
  authenticate.mockImplementation(() => {
    throw new UnauthorizedException();
  });
  await api().post('/surveys/anchor-check').send({ url }).expect(401);
  await api().get(`/surveys/${tx}/0/link-kit`).expect(401);
  expect(rateLimit).not.toHaveBeenCalled();
  expect(check).not.toHaveBeenCalled();
  expect(linkKit).not.toHaveBeenCalled();
});

it('serves the link kit for the exact parsed survey reference', async () => {
  await api()
    .get(`/surveys/${tx}/0/link-kit`)
    .expect(200)
    .expect('Cache-Control', 'no-store');
  expect(linkKit).toHaveBeenCalledExactlyOnceWith(tx, 0);
  expect(rateLimit).not.toHaveBeenCalled();
});
