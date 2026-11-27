import { ClaimService } from '../drep/claim.service';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import * as request from 'supertest';
import * as Cardano from '@emurgo/cardano-serialization-lib-nodejs';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionStrategy } from './strategies/session.strategy';
import { JwtStrategy } from './strategies/jwt.strategy';
import { getDataSourceToken } from '@nestjs/typeorm';
import { OAuthRepository } from 'src/repository/voltaire/oAuth.repository';
import { SignatureRepository } from 'src/repository/voltaire/signature.repository';
import { DRepRepository } from 'src/repository/voltaire/dRep.repository';
import { GovtoolsOAuthProvider } from './providers/govtools-oauth.provider';
import { QueueService } from 'src/queue/queue.service';
import { OAuth, OAuthProviderType } from 'src/entities/oauth.entity';

const stake = (seed: number) =>
  Cardano.RewardAddress.new(
    0,
    Cardano.Credential.from_keyhash(
      Cardano.PrivateKey.from_normal_bytes(Buffer.alloc(32, seed))
        .to_public()
        .hash(),
    ),
  )
    .to_address()
    .to_bech32();
const A = stake(1),
  B = stake(2);
const routes = [
  ['get', 'providers'],
  ['get', 'provider'],
  ['get', 'provider/check'],
  ['post', 'add'],
  ['post', 'refresh'],
  ['post', 'update'],
  ['delete', 'delete'],
] as const;

describe('Stored provider HTTP contract', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let rows: OAuth[];
  const repo = {
    findByStakeKey: jest.fn(async (owner: string) =>
      rows.filter((r) => r.stakeKeyBech32 === owner),
    ),
    findByProviderAndStakeKey: jest.fn(
      async (provider: OAuthProviderType, owner: string) =>
        rows.find((r) => r.provider === provider && r.stakeKeyBech32 === owner),
    ),
    findByStakeKeyAndId: jest.fn(async (owner: string, id: number) =>
      rows.find((r) => r.id === Number(id) && r.stakeKeyBech32 === owner),
    ),
    createOAuth: jest.fn(async (data: Partial<OAuth>) => {
      const row = { ...data, id: 3 } as OAuth;
      rows.push(row);
      return row;
    }),
    updateOAuth: jest.fn(async (id: number, data: Partial<OAuth>) =>
      Object.assign(
        rows.find((r) => r.id === id),
        data,
      ),
    ),
    deleteOAuth: jest.fn(async (id: number) => {
      rows = rows.filter((r) => r.id !== id);
    }),
  };
  const provider = {
    refreshToken: jest.fn(async () => ({
      jwt: 'new-access',
      refreshToken: 'new-refresh',
    })),
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({ secret: 'local-test-secret' }),
      ],
      controllers: [AuthController],
      providers: [
        { provide: ClaimService, useValue: {} },
        AuthService,
        JwtStrategy,
        SessionStrategy,
        {
          provide: ConfigService,
          useValue: { get: () => 'local-test-secret' },
        },
        {
          provide: getDataSourceToken(),
          useValue: { getRepository: () => ({ findOne: async () => null }) },
        },
        { provide: OAuthRepository, useValue: repo },
        { provide: SignatureRepository, useValue: {} },
        { provide: DRepRepository, useValue: {} },
        { provide: GovtoolsOAuthProvider, useValue: provider },
        { provide: QueueService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    jwt = module.get(JwtService);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    rows = [A, B].map((owner, i) => ({
      id: i + 1,
      provider: OAuthProviderType.GOVTOOLS,
      stakeKeyBech32: owner,
      accessToken: `access-${i}`,
      refreshToken: `refresh-${i}`,
      metadata: { refreshToken: 'nested-secret' },
    }));
  });
  afterAll(async () => {
    await app.close();
  });
  function call(
    method: string,
    route: string,
    token?: string,
    owner?: string,
    extra = {},
  ) {
    const data = {
      provider: 'govtools',
      providerId: 1,
      accessToken: 'replacement',
      ...extra,
      ...(owner === undefined ? {} : { stakeKeyBech32: owner }),
    };
    const req = request(app.getHttpServer())[method](`/auth/oauth/${route}`);
    if (token) req.set('Authorization-1694', `Bearer ${token}`);
    return method === 'post' ? req.send(data) : req.query(data);
  }
  const session = () =>
    jwt.sign({ stakeKey: A, signatureKey: 'key', sessionVersion: 1 });
  it.each(routes)(
    '%s %s rejects missing, invalid, expired and old sessions without repository access',
    async (method, route) => {
      const tokens = [
        undefined,
        'invalid',
        jwt.sign({ stakeKey: A, sessionVersion: 1 }, { expiresIn: -1 }),
        new JwtService({ secret: 'wrong' }).sign({
          stakeKey: A,
          sessionVersion: 1,
        }),
        jwt.sign({ stakeKey: A }),
      ];
      for (const token of tokens)
        await call(method, route, token, A).expect(401);
      for (const fn of Object.values(repo)) expect(fn).not.toHaveBeenCalled();
      expect(provider.refreshToken).not.toHaveBeenCalled();
    },
  );
  it.each(routes)(
    '%s %s rejects a different owner in body OR query',
    async (method, route) => {
      await call(method, route, session(), B).expect(403);
      const req = call(method, route, session(), A);
      if (method === 'post') req.query({ stakeKeyBech32: B });
      else req.send({ stakeKeyBech32: B });
      await req.expect(403);
      for (const fn of Object.values(repo)) expect(fn).not.toHaveBeenCalled();
      expect(provider.refreshToken).not.toHaveBeenCalled();
    },
  );
  it.each(routes)(
    '%s %s accepts matching or omitted owner for an unclaimed wallet',
    async (method, route) => {
      for (const owner of [A, undefined]) {
        const response = await call(method, route, session(), owner);
        expect(response.status).toBeLessThan(300);
        expect(JSON.stringify(response.body)).not.toContain('refreshToken');
        expect(JSON.stringify(response.body)).not.toContain(B);
        expect(rows.find((r) => r.id === 2)?.accessToken).toBe('access-1');
        if (route === 'delete')
          rows.push({
            id: 1,
            stakeKeyBech32: A,
            provider: OAuthProviderType.GOVTOOLS,
            accessToken: 'access-0',
          });
      }
    },
  );
  it('lists only the single-provider response shape', async () => {
    const list = await call('get', 'providers', session()).expect(200);
    const single = await call('get', 'provider', session()).expect(200);
    expect(list.body).toEqual([single.body]);
    expect(single.body.accessToken).toBe('access-0');
  });
  it('cannot move or retarget a row through update or add', async () => {
    for (const route of ['update', 'add']) {
      await call('post', route, session(), A, {
        id: 2,
        createdAt: '2000-01-01',
        metadata: { refreshToken: 'hidden' },
      }).expect(201);
      expect(rows[0].id).toBe(1);
      expect(rows[0].stakeKeyBech32).toBe(A);
      expect(rows[1].accessToken).toBe('access-1');
    }
  });
  it('cannot delete another owner’s row', async () => {
    await call('delete', 'delete', session(), A, { providerId: 2 }).expect(404);
    expect(rows).toHaveLength(2);
    expect(repo.deleteOAuth).not.toHaveBeenCalled();
  });
  it('handles missing saved providers without refreshing upstream', async () => {
    rows = [];
    expect(
      (await call('get', 'providers', session()).expect(200)).body,
    ).toEqual([]);
    expect(
      (await call('get', 'provider/check', session()).expect(200)).body,
    ).toEqual({ hasProvider: false });
    await call('post', 'refresh', session()).expect(404);
    expect(provider.refreshToken).not.toHaveBeenCalled();
  });
});
