import { GovernanceSessionService } from 'src/auth/governance-session.service';
import { DrepMatchService } from 'src/drep/drep-match.service';
import { ClaimService } from './claim.service';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bech32 } from 'bech32';
import { DrepController } from './drep.controller';
import { DrepService } from './drep.service';
import { VoterService } from 'src/voter/voter.service';
import { MiscellaneousService } from 'src/miscellaneous/miscellaneous.service';

let app: INestApplication;
const locate = vi.fn();
const actionId = bech32.encode(
  'gov_action',
  bech32.toWords(Buffer.alloc(33, 1)),
);
const absent = {
  actionId,
  found: false,
  currentPage: null,
  itemsPerPage: 5,
  page: null,
};
beforeAll(async () => {
  const service = Object.assign(Object.create(DrepService.prototype), {
    drepRepository: { locateDRepGovAction: locate },
  }) as DrepService;
  const module = await Test.createTestingModule({
    imports: [JwtModule.register({ secret: 'vote-locate-local-tests' })],
    controllers: [DrepController],
    providers: [
      { provide: ConfigService, useValue: new ConfigService() },
      { provide: DrepService, useValue: service },
      { provide: ClaimService, useValue: {} },
      { provide: GovernanceSessionService, useValue: {} },
      { provide: DrepMatchService, useValue: {} },
      { provide: VoterService, useValue: {} },
      { provide: MiscellaneousService, useValue: {} },
    ],
  }).compile();
  app = module.createNestApplication({ logger: false });
  await app.init();
});
afterAll(() => app?.close());
beforeEach(() => {
  locate.mockReset().mockResolvedValue(absent);
});
it('is a validated public read; conflicting filters cannot narrow it', async () => {
  const response = await request(app.getHttpServer() as Server)
    .get(`/dreps/drep1test/gov-actions-votes/locate`)
    .query({
      actionId,
      vote: 'no',
      actionType: 'bad',
      status: 'bad',
      page: 999,
      perPage: 100,
    })
    .expect(200);
  expect(response.body).toEqual(absent);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(locate).toHaveBeenCalledExactlyOnceWith('drep1test', actionId);
});
it.each([
  '',
  '?actionId=bad',
  '?actionId=x&actionId=y',
  '?actionId=%27%20OR%20true--',
])('rejects invalid HTTP input before lookup: %s', async (query) => {
  await request(app.getHttpServer() as Server)
    .get('/dreps/drep/gov-actions-votes/locate' + query)
    .expect(400);
  expect(locate).not.toHaveBeenCalled();
});
it('returns a located page intact, without a second page request', async () => {
  const found = {
    actionId,
    found: true,
    currentPage: 3,
    itemsPerPage: 5,
    page: { data: [{ gov_action_proposal_id: actionId }], currentPage: 3 },
  };
  locate.mockResolvedValue(found);
  const response = await request(app.getHttpServer() as Server)
    .get('/dreps/drep/gov-actions-votes/locate')
    .query({ actionId })
    .expect(200);
  expect(response.body).toEqual(found);
});
it('keeps database failures retryable and does not expose confirmed absence or internal details', async () => {
  locate.mockRejectedValue(new Error('database connection internal details'));
  const response = await request(app.getHttpServer() as Server)
    .get('/dreps/drep/gov-actions-votes/locate')
    .query({ actionId })
    .expect(503);
  const body = response.body as Record<string, unknown>;
  expect(body.found).toBeUndefined();
  expect(body.message).toBe('Voting record lookup temporarily unavailable');
});
it('logs the underlying lookup failure for operators', async () => {
  const error = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
  const cause = new Error('database connection internal details');
  locate.mockRejectedValue(cause);
  await request(app.getHttpServer() as Server)
    .get('/dreps/drep/gov-actions-votes/locate')
    .query({ actionId })
    .expect(503);
  expect(error).toHaveBeenCalledWith(
    'DRep vote locator lookup failed',
    cause.stack,
    'DrepService',
  );
  error.mockRestore();
});
