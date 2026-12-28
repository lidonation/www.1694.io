import { GovernanceSessionService } from './governance-session.service';
import { GovtoolSessionService } from './govtool-session.service';
import { ClaimService } from '../drep/claim.service';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import { Controller, INestApplication, Post, UseGuards } from '@nestjs/common';
import request from 'supertest';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CardanoSignerService } from './cardano-signer.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { configureSessionSecurity, SESSION_COOKIE } from './session-cookie';
import { JwtAuthGuard } from './guards/jwt.guard';
import { GOVERNANCE_COOKIE } from './governance-session.contract';

@Controller('session-cookie-test')
class ProtectedController {
  @Post()
  @UseGuards(JwtAuthGuard)
  mutate() {
    return { success: true };
  }
}

vi.mock('src/utils/cardano-utils', () => ({
  verifySignature: vi.fn(),
  verifySignatureFromLoginFile: vi.fn(),
}));

let app: INestApplication;
let token: string;
const origin = 'https://preview.1694.io';
const stakeKey = 'stake_test1test';
const expiresAt = new Date(
  (Math.floor(Date.now() / 1000) + 86400) * 1000,
).toISOString();
const session = { stakeKey, loginMethod: 'hot_wallet', expiresAt };
const login = {
  stakeKey,
  signature: '84',
  signatureKey: 'a4',
  method: 'hot_wallet',
};
beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [JwtModule.register({ secret: 'test-only-secret' })],
    controllers: [AuthController, ProtectedController],
    providers: [
      {
        provide: GovtoolSessionService,
        useValue: { revokeRequest: async () => {} },
      },
      JwtStrategy,
      { provide: ConfigService, useValue: { get: () => 'test-only-secret' } },
      {
        provide: getDataSourceToken(),
        useValue: {
          getRepository: () => ({ findOne: async () => ({ id: 1, stakeKey }) }),
        },
      },
      { provide: CardanoSignerService, useValue: {} },
      { provide: ClaimService, useValue: { linkedAccount: async () => null } },
      {
        provide: GovernanceSessionService,
        useValue: { clearLinkedRoles: async () => {} },
      },
      {
        provide: AuthService,
        useValue: {
          unifiedLogin: async () => ({
            access_token: token,
            user: { stakeKey },
            session,
          }),
        },
      },
    ],
  }).compile();
  token = module.get(JwtService).sign({
    sub: 1,
    stakeKey,
    signatureKey: 'a4',
    loginMethod: 'hot_wallet',
    browserWalletChallengeVerified: true,
    exp: Date.parse(expiresAt) / 1000,
  });
  app = module.createNestApplication({ logger: false });
  configureSessionSecurity(app, origin);
  await app.init();
});
afterAll(() => app.close());
it('sets an unreadable secure cookie with token lifetime and returns no token', async () => {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .set('Origin', origin)
    .send(login)
    .expect(201);
  expect(response.body).toEqual({ user: { stakeKey }, session });
  const cookie = response.headers['set-cookie'][0];
  expect(cookie).toContain(`${SESSION_COOKIE}=${token}`);
  for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/'])
    expect(cookie).toContain(attribute);
  expect(cookie).toMatch(/Max-Age=86\d{3}/);
  expect(cookie).not.toContain('Domain=');
});
it('authenticates only by cookie and exposes safe session metadata', async () => {
  // Never signed in: no session and no error, and a bearer token is not read.
  for (const headers of [
    {},
    { 'Authorization-1694': `Bearer ${token}` },
    { Cookie: 'other=1' },
  ])
    await request(app.getHttpServer())
      .get('/auth/session')
      .set(headers)
      .expect(204)
      .expect('Cache-Control', 'no-store')
      .expect(({ text }) => expect(text).toBe(''));
  await request(app.getHttpServer())
    .get('/auth/session')
    .set('Cookie', `${SESSION_COOKIE}=${token}`)
    .expect(200)
    .expect(({ body, headers }) => {
      expect(body).toEqual(session);
      expect(headers['cache-control']).toBe('no-store');
    });
  const expired = new JwtService({ secret: 'test-only-secret' }).sign({
    sub: 1,
    stakeKey,
    exp: 1,
  });
  await request(app.getHttpServer())
    .get('/auth/session')
    .set('Cookie', `${SESSION_COOKIE}=${expired}`)
    .expect(401);
  for (const cookie of [
    `${SESSION_COOKIE}=`,
    `${SESSION_COOKIE}=invalid`,
    `${SESSION_COOKIE}=%E0%A4%A`,
    `${SESSION_COOKIE}=${token}; ${SESSION_COOKIE}=${token}`,
  ]) {
    await request(app.getHttpServer())
      .get('/auth/session')
      .set('Cookie', cookie)
      .expect(401);
  }
});
it('rejects browser-wallet sessions minted before the challenge requirement', async () => {
  const legacy = new JwtService({ secret: 'test-only-secret' }).sign({
    sub: 1,
    stakeKey,
    signatureKey: 'a4',
    loginMethod: 'hot_wallet',
    exp: Date.parse(expiresAt) / 1000,
  });
  await request(app.getHttpServer())
    .get('/auth/session')
    .set('Cookie', `${SESSION_COOKIE}=${legacy}`)
    .expect(401);
});
it('rejects missing, null and unlisted origins before mutations, including login and logout', async () => {
  for (const path of ['/auth/login', '/auth/logout']) {
    for (const untrusted of [
      undefined,
      'null',
      'https://preview.1694.io.evil.test',
      'https://evil.test',
    ]) {
      const req = request(app.getHttpServer()).post(path);
      if (untrusted) req.set('Origin', untrusted);
      await req.send(login).expect(403);
    }
  }
});
it('requires both the cookie and an allowed origin for a guarded mutation', async () => {
  await request(app.getHttpServer())
    .post('/session-cookie-test')
    .set('Origin', origin)
    .expect(401);
  await request(app.getHttpServer())
    .post('/session-cookie-test')
    .set('Origin', origin)
    .set('Authorization-1694', `Bearer ${token}`)
    .expect(401);
  await request(app.getHttpServer())
    .post('/session-cookie-test')
    .set('Origin', origin)
    .set('Cookie', `${SESSION_COOKIE}=${token}`)
    .expect(201);
  for (const method of ['post', 'put', 'patch', 'delete'] as const) {
    await request(app.getHttpServer())
      [method]('/session-cookie-test')
      .set('Origin', 'https://evil.test')
      .set('Cookie', `${SESSION_COOKIE}=${token}`)
      .expect(403);
  }
});
it('grants credentialed CORS only to explicit site origins', async () => {
  await request(app.getHttpServer())
    .options('/auth/login')
    .set('Origin', origin)
    .set('Access-Control-Request-Method', 'POST')
    .expect(204)
    .expect('Access-Control-Allow-Origin', origin)
    .expect('Access-Control-Allow-Credentials', 'true');
  const denied = await request(app.getHttpServer())
    .options('/auth/login')
    .set('Origin', 'https://evil.test')
    .set('Access-Control-Request-Method', 'POST');
  expect(denied.headers['access-control-allow-origin']).toBeUndefined();
});
it('lets the site read when to retry', async () => {
  const response = await request(app.getHttpServer())
    .get('/auth/session')
    .set('Origin', origin);
  expect(response.headers['access-control-expose-headers']).toBe('Retry-After');
});
it('clears the same cookie on logout even when already signed out', async () => {
  const response = await request(app.getHttpServer())
    .post('/auth/logout')
    .set('Origin', origin)
    .expect(201);
  expect(response.headers['set-cookie'][0]).toContain(`${SESSION_COOKIE}=;`);
  expect(response.headers['set-cookie'][0]).toContain(
    'Expires=Thu, 01 Jan 1970',
  );
  expect(response.headers['set-cookie']).toEqual(
    expect.arrayContaining([expect.stringContaining(`${GOVERNANCE_COOKIE}=;`)]),
  );
});
it('fails startup on missing or wildcard origin configuration', () => {
  for (const value of [undefined, '', '*', 'https://example.com/path'])
    expect(() => configureSessionSecurity(app, value)).toThrow();
});
