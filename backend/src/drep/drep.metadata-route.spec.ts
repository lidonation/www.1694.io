import { GovernanceSessionService } from 'src/auth/governance-session.service';
import { DrepMatchService } from 'src/drep/drep-match.service';
import { ClaimService } from './claim.service';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { blake2bHex } from 'blakejs';
import { DrepController } from './drep.controller';
import { DrepService } from './drep.service';
import { VoterService } from 'src/voter/voter.service';
import { MiscellaneousService } from 'src/miscellaneous/miscellaneous.service';
import { JwtStrategy } from 'src/auth/strategies/jwt.strategy';
import { SESSION_COOKIE } from 'src/auth/session-cookie';
import { MetadataRateGuard } from './metadata-rate.guard';

const store = vi.hoisted(() => ({
  eval: vi.fn(),
  disconnect: vi.fn(),
  on: vi.fn(),
}));
vi.mock('ioredis', () => ({
  default: class {
    constructor() {
      return store;
    }
  },
}));
let app: INestApplication;
let token: string;
const fetch = vi.fn();
const bytes = Buffer.from(
  '{"hashAlgorithm":"blake2b-256","body":{"givenName":"Ada"}}',
);
const body = {
  hash: blake2bHex(bytes, undefined, 32),
  url: 'https://example.org/metadata',
};
beforeAll(async () => {
  const service = Object.assign(Object.create(DrepService.prototype), {
    metadataFetcher: { fetch },
  }) as DrepService;
  const module = await Test.createTestingModule({
    imports: [JwtModule.register({ secret: 'metadata-test-only-secret' })],
    controllers: [DrepController],
    providers: [
      JwtStrategy,
      MetadataRateGuard,
      {
        provide: ConfigService,
        useValue: new ConfigService({
          JWT_SECRET: 'metadata-test-only-secret',
        }),
      },
      {
        provide: getDataSourceToken(),
        useValue: {
          getRepository: () => ({
            findOne: () => Promise.resolve({ id: 1, stakeKey: 'stake1test' }),
          }),
        },
      },
      { provide: DrepService, useValue: service },
      { provide: ClaimService, useValue: {} },
      { provide: GovernanceSessionService, useValue: {} },
      { provide: DrepMatchService, useValue: {} },
      { provide: VoterService, useValue: {} },
      { provide: MiscellaneousService, useValue: {} },
    ],
  }).compile();
  token = module.get(JwtService).sign({
    sub: 1,
    stakeKey: 'stake1test',
    loginMethod: 'hot_wallet',
    browserWalletChallengeVerified: true,
    exp: Math.floor(Date.now() / 1000) + 600,
  });
  app = module.createNestApplication({ logger: false });
  await app.init();
});
beforeEach(() => {
  fetch.mockReset().mockResolvedValue(bytes);
  store.eval.mockReset().mockResolvedValue([1, 60000]);
});
afterAll(() => app.close());
it('refuses an absent, invalid or expired session before the limiter or fetch', async () => {
  const expired = new JwtService({ secret: 'metadata-test-only-secret' }).sign({
    sub: 1,
    stakeKey: 'stake1test',
    loginMethod: 'hot_wallet',
    browserWalletChallengeVerified: true,
    exp: 1,
  });
  for (const cookie of [
    '',
    `${SESSION_COOKIE}=invalid`,
    `${SESSION_COOKIE}=${expired}`,
  ]) {
    await request(app.getHttpServer() as Server)
      .post('/dreps/metadata/validate')
      .set('Cookie', cookie)
      .send(body)
      .expect(401);
  }
  expect(store.eval).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
it('returns matched for a signed-in request, without leaking the fetched document', async () => {
  const response = await request(app.getHttpServer() as Server)
    .post('/dreps/metadata/validate')
    .set('Cookie', `${SESSION_COOKIE}=${token}`)
    .send(body)
    .expect(201);
  expect(response.body).toEqual({ valid: true });
  expect(fetch).toHaveBeenCalledWith(body.url);
});
it('refuses a throttled request before any fetch', async () => {
  store.eval.mockResolvedValue([11, 60000]);
  await request(app.getHttpServer() as Server)
    .post('/dreps/metadata/validate')
    .set('Cookie', `${SESSION_COOKIE}=${token}`)
    .send(body)
    .expect(429)
    .expect('Retry-After', '60');
  expect(fetch).not.toHaveBeenCalled();
});
it('rejects malformed request bodies without fetching', async () => {
  await request(app.getHttpServer() as Server)
    .post('/dreps/metadata/validate')
    .set('Cookie', `${SESSION_COOKIE}=${token}`)
    .send({ hash: 1, url: body.url })
    .expect(400);
  expect(fetch).not.toHaveBeenCalled();
});
