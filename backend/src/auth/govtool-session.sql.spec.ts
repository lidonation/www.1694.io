import type { RegistryPoll } from '../actions-proposals/budget-registry.contract';
import { BudgetInteractionService } from '../actions-proposals/budget-interaction.service';
import { BUDGET_CYCLE_CONTEXT } from '../actions-proposals/budget-interaction.contract';
import { BUDGET_POLL_REGISTRY } from '../actions-proposals/budget-registry.contract';
import type { FactoryProvider } from '@nestjs/common';
import { GovtoolSessions1796161000000 } from '../migrations/1796161000000-GovtoolSessions';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import requestHttp from 'supertest';
import { GovtoolController } from './govtool.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { SESSION_COOKIE } from './session-cookie';
import { ActionsProposalsController } from '../actions-proposals/actions-proposals.controller';
import { ActionsProposalsService } from '../actions-proposals/actions-proposals.service';
import { BUDGET_SESSION_CONTEXT } from '../actions-proposals/budget-interaction.contract';
import { GovtoolModule } from './govtool.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { ClaimService } from '../drep/claim.service';
import { CardanoSignerService } from './cardano-signer.service';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { JwtService } from '@nestjs/jwt';
import { of, throwError } from 'rxjs';
import {
  Credential,
  PrivateKey,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { bech32 } from 'bech32';
import * as cbor from 'cbor';
import { GovtoolSessionService } from './govtool-session.service';
import { openGovtool, sealGovtool } from './govtool-session.crypto';
import type { GovtoolSession } from './govtool.contract';
import { BlockfrostService } from '../blockfrost/blockfrost.service';

const url = process.env.GOVTOOL_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'GovTool sessions on PostgreSQL with real key proofs',
  () => {
    const schema = 'govtool_' + randomUUID().replaceAll('-', '');
    let db: DataSource;
    let service: GovtoolSessionService;
    const request = vi.fn();
    const key = PrivateKey.from_normal_bytes(Buffer.alloc(32, 7));
    const stake = RewardAddress.new(
      0,
      Credential.from_keyhash(key.to_public().hash()),
    )
      .to_address()
      .to_bech32();
    const drep = bech32.encode(
      'drep',
      bech32.toWords(key.to_public().hash().to_bytes()),
    );
    // The gateway's DRep detail is the registration source; tests retire it here.
    const registration = { retired: false };
    const keyDRep = bech32.encode(
      'drep',
      bech32.toWords(
        Buffer.concat([
          Buffer.from([0x22]),
          Buffer.from(key.to_public().hash().to_bytes()),
        ]),
      ),
    );
    const chain = {
      readGatewayDrepProfile: vi.fn(() =>
        Promise.resolve({
          drep_id: keyDRep,
          active: true,
          retired: registration.retired,
          has_script: false,
        }),
      ),
    } as unknown as BlockfrostService;
    const encryption = Buffer.alloc(32, 9);
    const session = (): GovtoolSession => ({
      stakeKey: stake,
      govtoolSessionId: randomUUID(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    });
    const token = (
      drepId: string | null = null,
      exp = Date.now() + 3600000,
      stakeKey = stake,
    ) =>
      'header.' +
      Buffer.from(
        JSON.stringify({
          exp: Math.floor(exp / 1000),
          stakeKey,
          dRepID: drepId,
        }),
      ).toString('base64url') +
      '.signature';
    const tokens = (
      drepId: string | null = null,
      exp?: number,
      stakeKey?: string,
    ) => ({
      jwt: token(drepId, exp, stakeKey),
      refreshToken: 'server-only-refresh',
      user: { govtool_username: 'ada' },
    });
    async function proof(identifier: string, message = 'one-time-challenge') {
      const address = identifier.startsWith('drep')
        ? Buffer.from(key.to_public().hash().to_bytes())
        : Buffer.from(
            RewardAddress.new(
              0,
              Credential.from_keyhash(key.to_public().hash()),
            )
              .to_address()
              .to_bytes(),
          );
      const header = await cbor.encodeAsync(
        new Map<unknown, unknown>([
          [1, -8],
          ['address', address],
        ]),
      );
      const payload = Buffer.from(message);
      const bytes = await cbor.encodeAsync([
        'Signature1',
        header,
        Buffer.alloc(0),
        payload,
      ]);
      return {
        identifier,
        signedMessage: {
          key: (
            await cbor.encodeAsync(
              new Map<number, unknown>([
                [1, 1],
                [3, -8],
                [-1, 6],
                [-2, Buffer.from(key.to_public().as_bytes())],
              ]),
            )
          ).toString('hex'),
          signature: (
            await cbor.encodeAsync([
              header,
              new Map(),
              payload,
              Buffer.from(key.sign(bytes).to_bytes()),
            ])
          ).toString('hex'),
          expectedSignedMessage: message,
        },
      };
    }
    async function login(s: GovtoolSession, identifier = stake, exp?: number) {
      request.mockReturnValueOnce(
        of({ data: { message: 'one-time-challenge' } }),
      );
      await service.challenge(s, identifier);
      request.mockReturnValueOnce(
        of({ data: tokens(identifier === stake ? null : drep, exp) }),
      );
      return service.login(s, await proof(identifier));
    }
    beforeAll(async () => {
      const setup = new DataSource({ type: 'postgres', url });
      await setup.initialize();
      await setup.query(`CREATE SCHEMA "${schema}"`);
      await setup.destroy();
      db = new DataSource({
        type: 'postgres',
        url,
        extra: { options: `-c search_path=${schema}` },
      });
      await db.initialize();
      await db.query(
        'CREATE TABLE govtool_session(id uuid PRIMARY KEY, expires_at timestamptz NOT NULL, encrypted_state text NOT NULL)',
      );
      service = new GovtoolSessionService(
        db,
        { request } as unknown as HttpService,
        new ConfigService({
          GOVTOOL_SESSION_ENCRYPTION_KEY: encryption.toString('hex'),
          PDF_BASE_URL: 'https://govtool.example',
        }),
        new JwtService({ secret: 'test-secret' }),
        chain,
      );
    });
    afterAll(async () => {
      if (db) {
        await db.query(`DROP SCHEMA "${schema}" CASCADE`);
        await db.destroy();
      }
    });
    beforeEach(() => request.mockReset());
    it('exchanges a real holder proof, encrypts storage, exposes metadata only and isolates sessions', async () => {
      const s = session();
      const expiry = Date.now() + 3600000;
      const result = await login(s, stake, expiry);
      expect(result).toEqual({
        authenticated: true,
        staySignedIn: false,
        user: { govtool_username: 'ada' },
      });
      const [row] = await db.query(
        'SELECT encrypted_state FROM govtool_session WHERE id=$1',
        [s.govtoolSessionId],
      );
      expect(row.encrypted_state).not.toContain('server-only-refresh');
      expect(row.encrypted_state).not.toContain('header.');
      expect((await service.resolve(s)).govTool?.accessToken).toBe(
        token(null, expiry),
      );
      expect(await service.resolve(session())).toEqual({
        ownedDrepId: null,
        govTool: null,
      });
      expect(
        await service.status({
          ...s,
          govtoolSessionId: session().govtoolSessionId,
        }),
      ).toMatchObject({ authenticated: false });
    });
    it('accepts the real wallet hex identifiers and normalizes GovTool hex identity claims', async () => {
      const s = session();
      const stakeHex = RewardAddress.new(
        0,
        Credential.from_keyhash(key.to_public().hash()),
      )
        .to_address()
        .to_hex();
      const drepHex = key.to_public().hash().to_hex();
      request.mockReturnValueOnce(
        of({ data: { message: 'one-time-challenge' } }),
      );
      await service.challenge(s, stakeHex);
      request.mockReturnValueOnce(
        of({ data: tokens(null, undefined, stakeHex) }),
      );
      const stakeProof = await proof(stake);
      await service.login(s, { ...stakeProof, identifier: stakeHex });
      request.mockReturnValueOnce(
        of({ data: { message: 'one-time-challenge' } }),
      );
      await service.challenge(s, drepHex);
      const rawTokens = tokens(null, undefined, stakeHex);
      rawTokens.jwt =
        'header.' +
        Buffer.from(
          JSON.stringify({
            exp: Math.floor(Date.now() / 1000) + 3600,
            stakeKey: stakeHex,
            dRepID: drepHex,
          }),
        ).toString('base64url') +
        '.signature';
      request.mockReturnValueOnce(of({ data: rawTokens }));
      const drepProof = await proof(drep);
      await service.login(s, { ...drepProof, identifier: drepHex });
      expect((await service.resolve(s)).ownedDrepId).toBe(drep);
      expect((await service.resolve(s)).govTool?.stakeKey).toBe(stake);
    });
    it('requires an authenticated session and refuses a different stake before upstream calls', async () => {
      await expect(
        service.challenge({ ...session(), govtoolSessionId: undefined }, stake),
      ).rejects.toMatchObject({ status: 401 });
      const s = session();
      await login(s);
      request.mockClear();
      await expect(
        service.resolve({ ...s, stakeKey: 'other' }),
      ).rejects.toMatchObject({ status: 403 });
      expect(request).not.toHaveBeenCalled();
    });
    it('binds a fresh DRep proof without requiring a profile claim and rechecks it on resolve', async () => {
      const s = session();
      await login(s);
      await login(s, drep);
      request.mockClear();
      expect((await service.resolve(s)).ownedDrepId).toBe(drep);
      expect(request).not.toHaveBeenCalled();
      const [row] = await db.query(
        'SELECT encrypted_state FROM govtool_session WHERE id=$1',
        [s.govtoolSessionId],
      );
      const state = openGovtool<Record<string, unknown>>(
        encryption,
        s.govtoolSessionId,
        row.encrypted_state,
      );
      (state.drepProof as { signature: string }).signature = '00';
      await db.query(
        'UPDATE govtool_session SET encrypted_state=$2 WHERE id=$1',
        [
          s.govtoolSessionId,
          sealGovtool(encryption, s.govtoolSessionId, state),
        ],
      );
      await expect(service.resolve(s)).rejects.toMatchObject({ status: 403 });
      expect(request).not.toHaveBeenCalled();
    });
    it('refuses lost current DRep registration before refresh or any GovTool network call', async () => {
      const s = session();
      await login(s);
      await login(s, drep);
      request.mockClear();
      registration.retired = true;
      try {
        await expect(service.resolve(s)).rejects.toMatchObject({ status: 403 });
        expect(request).not.toHaveBeenCalled();
      } finally {
        registration.retired = false;
      }
    });
    it('refuses mismatched upstream identity, consumes a failed proof and never returns its token', async () => {
      const s = session();
      request.mockReturnValueOnce(
        of({ data: { message: 'one-time-challenge' } }),
      );
      await service.challenge(s, stake);
      request.mockReturnValueOnce(
        of({ data: tokens(null, undefined, 'other') }),
      );
      await expect(service.login(s, await proof(stake))).rejects.toMatchObject({
        status: 403,
      });
      request.mockClear();
      await expect(service.login(s, await proof(stake))).rejects.toMatchObject({
        status: 400,
      });
      expect(request).not.toHaveBeenCalled();
    });
    it('budget session resolution does not refresh before later local refusals', async () => {
      const s = session();
      await login(s, stake, Date.now() + 60000);
      request.mockClear();
      const before = await db.query(
        'SELECT encrypted_state FROM govtool_session WHERE id=$1',
        [s.govtoolSessionId],
      );
      const local = await service.resolve(s, false);
      expect(
        await db.query(
          'SELECT encrypted_state FROM govtool_session WHERE id=$1',
          [s.govtoolSessionId],
        ),
      ).toEqual(before);
      expect(local.govTool?.accessToken).toBeTruthy();
      expect(request).not.toHaveBeenCalled();
    });
    it('serializes refresh across instances and keeps rotating credentials on the server', async () => {
      const s = session();
      await login(s, stake, Date.now() + 60000);
      request.mockClear();
      request.mockReturnValue(of({ data: tokens() }));
      const other = new GovtoolSessionService(
        db,
        { request } as unknown as HttpService,
        new ConfigService({
          GOVTOOL_SESSION_ENCRYPTION_KEY: encryption.toString('hex'),
          PDF_BASE_URL: 'https://govtool.example',
        }),
        new JwtService(),
        chain,
      );
      const results = await Promise.all([service.status(s), other.status(s)]);
      expect(request).toHaveBeenCalledOnce();
      expect(JSON.stringify(results)).not.toMatch(/jwt|refreshToken|header\./);
    });
    it('clears credentials on failed refresh without logging or leaking upstream details', async () => {
      const s = session();
      await login(s, stake, Date.now() + 60000);
      request.mockClear();
      request.mockReturnValueOnce(
        throwError(() => ({
          response: { status: 401, data: 'server-only-refresh' },
          config: { data: 'private body' },
        })),
      );
      await expect(service.status(s)).rejects.toMatchObject({
        status: 401,
        response: { code: 'govtool_rejected' },
      });
      expect(await service.status(s)).toMatchObject({ authenticated: false });
    });
    it('keeps credentials through a transient GovTool outage during refresh', async () => {
      const s = session();
      await login(s, stake, Date.now() + 60000);
      request.mockClear();
      request.mockReturnValueOnce(
        throwError(() => ({ code: 'ECONNRESET', config: { data: 'body' } })),
      );
      await expect(service.status(s)).rejects.toMatchObject({ status: 502 });
      request.mockReturnValueOnce(of({ data: tokens() }));
      expect(await service.status(s)).toMatchObject({ authenticated: true });
    });
    it('reads signed-out status without writing a session row', async () => {
      const s = session();
      expect(await service.status(s)).toMatchObject({ authenticated: false });
      expect(
        await db.query('SELECT id FROM govtool_session WHERE id=$1', [
          s.govtoolSessionId,
        ]),
      ).toEqual([]);
      await login(s);
      const [before] = await db.query(
        'SELECT encrypted_state FROM govtool_session WHERE id=$1',
        [s.govtoolSessionId],
      );
      await service.status(s);
      const [after] = await db.query(
        'SELECT encrypted_state FROM govtool_session WHERE id=$1',
        [s.govtoolSessionId],
      );
      expect(after.encrypted_state).toBe(before.encrypted_state);
    });
    it('revocation survives concurrent operations and prevents exchange resurrection', async () => {
      const s = session();
      await login(s);
      const concurrent = await Promise.allSettled([
        service.status(s),
        service.discard(s, true),
      ]);
      expect(concurrent[1].status).toBe('fulfilled');
      if (concurrent[0].status === 'rejected')
        expect(concurrent[0].reason).toMatchObject({ status: 401 });
      request.mockClear();
      await expect(service.challenge(s, stake)).rejects.toMatchObject({
        status: 401,
      });
      await expect(service.resolve(s)).rejects.toMatchObject({ status: 401 });
      expect(request).not.toHaveBeenCalled();
    });
    it('uses the production exchange behind real cookie guards, relays server credentials, and revokes on logout', async () => {
      const jwt = new JwtService({ secret: 'cookie-test-secret' });
      const config = new ConfigService({
        JWT_SECRET: 'cookie-test-secret',
        PDF_BASE_URL: 'https://govtool.example',
        GOVTOOL_SESSION_ENCRYPTION_KEY: encryption.toString('hex'),
      });
      const post = vi.fn(
        (_url: string, body: { data: Record<string, unknown> }) =>
          of({ data: { data: { id: 99, attributes: body.data } } }),
      );
      const s = session();
      const cookie = (sessionInfo = s, secret = 'cookie-test-secret') =>
        `${SESSION_COOKIE}=${new JwtService({ secret }).sign({ sub: 1, stakeKey: sessionInfo.stakeKey, jti: sessionInfo.govtoolSessionId, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true, exp: Math.floor(Date.parse(sessionInfo.expiresAt) / 1000) })}`;
      await db.query(
        'CREATE TABLE IF NOT EXISTS signature (id int, stake_key text)',
      );
      await db.query('INSERT INTO signature VALUES(1,$1)', [stake]);
      const dataSource = {
        transaction: db.transaction.bind(db),
        query: db.query.bind(db),
        getRepository: () => ({
          findOne: async ({
            where,
          }: {
            where: { id: number; stakeKey: string };
          }) =>
            (
              await db.query(
                'SELECT id,stake_key AS "stakeKey" FROM signature WHERE id=$1 AND stake_key=$2',
                [where.id, where.stakeKey],
              )
            )[0],
        }),
      };
      let localOpen = true;
      const localPoll: RegistryPoll = {
        proposalId: '5',
        pollId: '7',
        open: true,
        responses: [],
      };
      const module = await Test.createTestingModule({
        controllers: [
          GovtoolController,
          ActionsProposalsController,
          AuthController,
        ],
        providers: [
          GovtoolSessionService,
          JwtStrategy,
          ActionsProposalsService,
          BudgetInteractionService,
          {
            provide: BUDGET_CYCLE_CONTEXT,
            useValue: { isOpen: async () => localOpen },
          },
          {
            provide: BUDGET_POLL_REGISTRY,
            useValue: {
              withCurrent: async (
                _id: string,
                operation: (
                  p: unknown,
                  m: unknown,
                  begin: () => Promise<void>,
                ) => unknown,
              ) => operation(localPoll, db.manager, async () => {}),
            },
          },
          (
            Reflect.getMetadata('providers', GovtoolModule) as FactoryProvider[]
          ).find((p) => p.provide === BUDGET_SESSION_CONTEXT),
          { provide: getDataSourceToken(), useValue: dataSource },
          { provide: JwtService, useValue: jwt },
          { provide: ConfigService, useValue: config },
          { provide: HttpService, useValue: { request, post } },
          { provide: AuthService, useValue: {} },
          { provide: ClaimService, useValue: {} },
          { provide: CardanoSignerService, useValue: {} },
          { provide: BlockfrostService, useValue: chain },
        ],
      }).compile();
      expect(module.get(BUDGET_SESSION_CONTEXT)).toHaveProperty('resolve');
      const app = module.createNestApplication({ logger: false });
      await app.init();
      try {
        const http = () => requestHttp(app.getHttpServer());
        await http().get('/auth/govtool/status').expect(401);
        await http()
          .get('/auth/govtool/status')
          .set('Cookie', cookie(s, 'wrong-secret'))
          .expect(401);
        request.mockReturnValueOnce(
          of({ data: { message: 'one-time-challenge' } }),
        );
        await http()
          .post('/auth/govtool/challenge')
          .set('Cookie', cookie())
          .send({ identifier: stake })
          .expect(201);
        const exchangedTokens = tokens();
        request.mockReturnValueOnce(of({ data: exchangedTokens }));
        const response = await http()
          .post('/auth/govtool/login')
          .set('Cookie', cookie())
          .send({
            ...(await proof(stake)),
            jwt: 'browser-token',
            refreshToken: 'browser-refresh',
          })
          .expect(201);
        expect(JSON.stringify(response.body)).not.toMatch(/jwt|Token|header\./);
        expect(response.headers['cache-control']).toBe('no-store');
        const body = {
          data: { bd_proposal_id: '5', comment_text: 'private-comment' },
        };
        await http()
          .post('/actions-proposals/5/comments')
          .set('Cookie', cookie())
          .set('Authorization', 'Bearer browser-token')
          .send(body)
          .expect(201);
        expect(post).toHaveBeenLastCalledWith(
          'https://govtool.example/comments',
          body,
          {
            headers: { Authorization: `Bearer ${exchangedTokens.jwt}` },
            timeout: 15000,
          },
        );
        post.mockClear();
        request.mockClear();
        await http()
          .post('/actions-proposals/5/poll/votes')
          .set('Cookie', cookie())
          .send({ data: { bd_poll_id: '7', vote_result: true } })
          .expect(403);
        await http()
          .post('/actions-proposals/5/comments')
          .set('Cookie', cookie(session()))
          .send(body)
          .expect(403);
        expect(post).not.toHaveBeenCalled();
        expect(request).not.toHaveBeenCalled();
        // A real independently proved Owner now reaches all local registry refusals.
        await login(s, drep);
        request.mockClear();
        post.mockClear();
        const encryptedBefore = await db.query(
          'SELECT encrypted_state FROM govtool_session WHERE id=$1',
          [s.govtoolSessionId],
        );
        await http()
          .post('/actions-proposals/5/poll/votes')
          .set('Cookie', cookie())
          .send({ data: { bd_poll_id: '999', vote_result: true } })
          .expect(400);
        for (const method of ['put', 'delete'] as const)
          await http()
            [method]('/actions-proposals/5/poll/votes')
            .set('Cookie', cookie())
            .send({ data: { vote_result: true, response_id: 'someone-else' } })
            .expect(403);
        localOpen = false;
        await http()
          .post('/actions-proposals/5/poll/votes')
          .set('Cookie', cookie())
          .send({ data: { bd_poll_id: '7', vote_result: true } })
          .expect(403);
        localOpen = true;
        localPoll.open = false;
        await http()
          .post('/actions-proposals/5/comments')
          .set('Cookie', cookie())
          .send(body)
          .expect(403);
        localPoll.open = true;
        registration.retired = true;
        try {
          await http()
            .post('/actions-proposals/5/poll/votes')
            .set('Cookie', cookie())
            .send({ data: { bd_poll_id: '7', vote_result: true } })
            .expect(403);
        } finally {
          registration.retired = false;
        }
        expect(post).not.toHaveBeenCalled();
        expect(request).not.toHaveBeenCalled();
        expect(
          await db.query(
            'SELECT encrypted_state FROM govtool_session WHERE id=$1',
            [s.govtoolSessionId],
          ),
        ).toEqual(encryptedBefore);
        await http().post('/auth/logout').set('Cookie', cookie()).expect(201);
        request.mockClear();
        await http()
          .get('/auth/govtool/status')
          .set('Cookie', cookie())
          .expect(401);
        expect(request).not.toHaveBeenCalled();
      } finally {
        await app.close();
      }
    });
    it('applies and reverses the migration without migrating unbound plaintext credentials', async () => {
      const migrationSchema = schema + '_migration';
      await db.query(`CREATE SCHEMA "${migrationSchema}"`);
      const migrationDb = new DataSource({
        type: 'postgres',
        url,
        extra: { options: `-c search_path=${migrationSchema}` },
      });
      await migrationDb.initialize();
      const runner = migrationDb.createQueryRunner();
      try {
        await runner.query(
          'CREATE TABLE oauth(provider text,"accessToken" text)',
        );
        await runner.query(
          `INSERT INTO oauth VALUES('govtools','legacy-private'),('other','other-private')`,
        );
        const migration = new GovtoolSessions1796161000000();
        await migration.up(runner);
        expect(await runner.query('SELECT provider FROM oauth')).toEqual([
          { provider: 'other' },
        ]);
        expect(await runner.query('SELECT * FROM govtool_session')).toEqual([]);
        await migration.down(runner);
        const [row] = await runner.query(
          "SELECT to_regclass('govtool_session') AS name",
        );
        expect(row.name).toBeNull();
      } finally {
        await runner.release();
        await migrationDb.destroy();
        await db.query(`DROP SCHEMA "${migrationSchema}" CASCADE`);
      }
    });
    it('rejects expired sessions before any upstream call', async () => {
      await expect(
        service.status({ ...session(), expiresAt: new Date(1).toISOString() }),
      ).rejects.toMatchObject({ status: 401 });
      expect(request).not.toHaveBeenCalled();
    });
  },
);
