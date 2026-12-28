import { GovtoolSessionService } from './govtool-session.service';
import { ClaimService } from '../drep/claim.service';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { GovernanceSessionService } from './governance-session.service';
import { GovernanceSessionController } from './governance-session.controller';
import {
  GOVERNANCE_COOKIE,
  governanceRoleCookie,
} from './governance-session.contract';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { claimSigner } from '../../test/fixtures/claim-proof';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CardanoSignerService } from './cardano-signer.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import {
  configureSessionSecurity,
  SESSION_COOKIE,
  type SessionInfo,
} from './session-cookie';
import { SignatureRepository } from 'src/repository/voltaire/signature.repository';

const stakeKey = 'stake_test1test';
const origin = 'https://preview.1694.io';
const identity = { id: 42, stakeKey };
const day = 24 * 60 * 60;
const challengeId = '21ad55eb-5d15-4ae3-a447-35451321e033';
let app: INestApplication<Server>;
let jwt: JwtService;
const linkedAccount = vi.fn();
const drepId = claimSigner(7).drep;
beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [JwtModule.register({ secret: 'test-only-secret' })],
    controllers: [AuthController, GovernanceSessionController],
    providers: [
      {
        provide: GovtoolSessionService,
        useValue: { revokeRequest: async () => {} },
      },
      AuthService,
      JwtStrategy,
      { provide: ConfigService, useValue: { get: () => 'test-only-secret' } },
      {
        provide: getDataSourceToken(),
        useValue: {
          getRepository: () => ({ findOne: () => Promise.resolve(identity) }),
        },
      },
      {
        provide: SignatureRepository,
        useValue: {
          findByStakeKeyAndSignatureKey: () => Promise.resolve(identity),
        },
      },
      { provide: ClaimService, useValue: { linkedAccount } },
      GovernanceSessionService,
      {
        provide: BlockfrostService,
        useValue: {
          getDRepInfo: async () => ({ retired: false }),
          getStakeAddressInfo: async () => null,
        },
      },
      {
        provide: CardanoSignerService,
        useValue: {
          verifyAndConsume: () => Promise.resolve(stakeKey),
          verifyBrowserWallet: () => Promise.resolve(stakeKey),
          configuredNetworkId: () => 0,
          verifyGovernanceChallenge: async () => ({
            role: 'drep',
            credential: drepId,
            networkId: 0,
          }),
        },
      },
    ],
  }).compile();
  jwt = module.get(JwtService);
  app = module.createNestApplication({ logger: false });
  configureSessionSecurity(app, origin);
  await app.init();
});
afterEach(() => {
  vi.useRealTimers();
  linkedAccount.mockReset();
});
afterAll(() => app.close());

it.each(['hot_wallet', 'cardano_signer'])(
  '%s uses only the boolean preference for JWT, cookie and restored session expiry',
  async (method) => {
    const now = Date.parse('2026-11-28T00:00:00.000Z');
    vi.useFakeTimers({ toFake: ['Date'] });
    for (const rememberMe of [undefined, false, true]) {
      vi.setSystemTime(now);
      const lifetime = (rememberMe === true ? 14 : 1) * day;
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .set('Origin', origin)
        .send({
          stakeKey,
          signature: '84',
          signatureKey: 'a4',
          method,
          challengeId,
          ...(rememberMe === undefined ? {} : { rememberMe }),
          expiresIn: '100y',
          duration: 999999999,
        })
        .expect(201);
      expect(response.body).not.toHaveProperty('access_token');
      expect(response.headers['cache-control']).toBe('no-store');
      const setCookie = response.headers['set-cookie'][0];
      for (const attribute of [
        'HttpOnly',
        'Secure',
        'SameSite=Lax',
        'Path=/',
        `Max-Age=${lifetime}`,
      ])
        expect(setCookie).toContain(attribute);
      expect(setCookie).not.toContain('Domain=');
      const cookie = setCookie.split(';')[0];
      const token = decodeURIComponent(cookie.slice(SESSION_COOKIE.length + 1));
      const claims = jwt.verify<{ iat: number; exp: number }>(token);
      expect(claims.exp - claims.iat).toBe(lifetime);
      const expectedSession = (response.body as { session: SessionInfo })
        .session;
      expect(expectedSession).toEqual({
        stakeKey,
        loginMethod: method,
        expiresAt: new Date(now + lifetime * 1000).toISOString(),
      });
      const session = () =>
        request(app.getHttpServer()).get('/auth/session').set('Cookie', cookie);
      await session()
        .expect(200)
        .expect(({ body }) => expect(body).toEqual(expectedSession));
      vi.setSystemTime(now + (day + 1) * 1000);
      await session().expect(rememberMe === true ? 200 : 401);
      vi.setSystemTime(now + (lifetime - 1) * 1000);
      await session().expect(200);
      vi.setSystemTime(now + lifetime * 1000);
      await session().expect(401);
    }
  },
);

it.each(['hot_wallet', 'cardano_signer', 'drep'])(
  'linked %s sign-in restores the site account and both roles',
  async (method) => {
    linkedAccount.mockResolvedValue({ ...identity, drepId });
    const fromDrep = method === 'drep';
    const response = await request(app.getHttpServer())
      .post(fromDrep ? '/auth/governance/login' : '/auth/login')
      .set('Origin', origin)
      .send({
        ...(fromDrep
          ? { role: 'drep', credential: drepId }
          : { method, stakeKey }),
        challengeId,
        signature: '84',
        signatureKey: 'a4',
      })
      .expect(201);
    expect(linkedAccount).toHaveBeenCalledWith(
      fromDrep
        ? { role: 'drep', credential: drepId }
        : { role: 'stakeholder', credential: stakeKey },
    );
    const setCookies: unknown = response.headers['set-cookie'];
    if (!Array.isArray(setCookies))
      throw new Error('Expected Set-Cookie headers');
    const cookies = setCookies.map((part) => String(part).split(';')[0]);
    for (const name of [
      SESSION_COOKIE,
      GOVERNANCE_COOKIE,
      governanceRoleCookie('drep'),
      governanceRoleCookie('stakeholder'),
    ])
      expect(cookies.some((value) => value.startsWith(`${name}=`))).toBe(true);
    const read = (path: string) =>
      request(app.getHttpServer()).get(path).set('Cookie', cookies.join('; '));
    await read('/auth/session')
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ stakeKey, linkedDrepId: drepId }),
      );
    await read('/auth/governance/roles')
      .expect(200)
      .expect(({ body }) =>
        expect(body).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ role: 'drep', credential: drepId }),
            expect.objectContaining({
              role: 'stakeholder',
              credential: stakeKey,
            }),
          ]),
        ),
      );
  },
);

it('reads a role session as absent without its cookie, and refuses one it cannot verify', async () => {
  const read = (cookie?: string) => {
    const pending = request(app.getHttpServer()).get(
      '/auth/governance/session',
    );
    return cookie ? pending.set('Cookie', cookie) : pending;
  };
  for (const cookie of [undefined, `${SESSION_COOKIE}=other`])
    await read(cookie)
      .expect(204)
      .expect('Cache-Control', 'no-store')
      .expect(({ text }) => expect(text).toBe(''));
  await read(`${GOVERNANCE_COOKIE}=`).expect(401);
  await read(`${GOVERNANCE_COOKIE}=invalid`).expect(401);
});
