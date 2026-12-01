import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from 'vitest';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AuthController } from './auth.controller';
import { CardanoSignerService } from './cardano-signer.service';
import { AuthService } from './auth.service';
import { ClaimService } from '../drep/claim.service';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';

vi.mock('src/utils/cardano-utils', () => ({
  verifySignature: vi.fn(() => ({ payloadResultMatch: true })),
  verifySignatureFromLoginFile: vi.fn(() => ({ payloadResultMatch: true })),
}));
import * as cardanoUtils from 'src/utils/cardano-utils';

describe('AuthController request validation', () => {
  let app: INestApplication;
  const authService = {
    unifiedLogin: vi.fn(async () => ({
      access_token: 't',
      session: { expiresAt: new Date(Date.now() + 86400000).toISOString() },
    })),
    getOAuthProvidersByStakeKeyBech32: vi.fn(async () => []),
    getOAuthProviderBy: vi.fn(async () => ({})),
    getOAuthProviderCheck: vi.fn(async () => ({ hasProvider: true })),
    addOAuthProvider: vi.fn(async () => ({ id: 1 })),
    refreshOAuthProvider: vi.fn(async () => ({})),
    updateOAuthProvider: vi.fn(async () => ({})),
    deleteOAuthProvider: vi.fn(async () => ({})),
  };
  const claimService = {
    verify: vi.fn(() => Promise.resolve({ publicKeyMatch: true })),
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createValidationTestApp(
      AuthController,
      [
        { provide: AuthService, useValue: authService },
        { provide: ClaimService, useValue: claimService },
        {
          provide: CardanoSignerService,
          useValue: {
            createChallenge: vi.fn(() => Promise.resolve({ dataHex: '00' })),
          },
        },
      ],
      { stakeKey: 'stake_session' },
    );
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  it('validates challenge requests before calling authentication', async () => {
    await http()
      .post('/auth/cardano-signer/challenge')
      .send({ stakeAddress: 'stake_test1' })
      .expect(201);
    await http()
      .post('/auth/cardano-signer/challenge')
      .send({ stakeAddress: '' })
      .expect(400);
    await http()
      .post('/auth/cardano-signer/challenge')
      .send({ stakeAddress: 'x'.repeat(129) })
      .expect(400);
  });

  describe('POST /auth/login', () => {
    const login = {
      stakeKey: 'stake_test1uq',
      signature: '845846a2',
      signatureKey: 'a4010103272006',
      method: 'hot_wallet',
    };

    it('accepts the frontend payload and strips unknown keys', async () => {
      await http()
        .post('/auth/login')
        .send({ ...login, extra: 'x' })
        .expect(201);
      expect(authService.unifiedLogin).toHaveBeenCalledWith(login);
    });

    it.each([true, false])(
      'accepts boolean rememberMe=%s but strips client durations',
      async (rememberMe) => {
        await http()
          .post('/auth/login')
          .send({ ...login, rememberMe, expiresIn: '100y', duration: 1 })
          .expect(201);
        expect(authService.unifiedLogin).toHaveBeenCalledWith({
          ...login,
          rememberMe,
        });
      },
    );

    it.each(['true', 'false', 1, 0, null, {}, []])(
      'rejects a non-boolean rememberMe=%j before authentication',
      async (rememberMe) => {
        await http()
          .post('/auth/login')
          .send({ ...login, rememberMe })
          .expect(400);
        expect(authService.unifiedLogin).not.toHaveBeenCalled();
      },
    );

    it('requires bounded hex and a challenge only for CardanoSigner', async () => {
      const signer = {
        ...login,
        method: 'cardano_signer',
        challengeId: '21ad55eb-5d15-4ae3-a447-35451321e033',
      };
      await http().post('/auth/login').send(signer).expect(201);
      await http()
        .post('/auth/login')
        .send({ ...signer, challengeId: undefined })
        .expect(400);
      await http()
        .post('/auth/login')
        .send({ ...signer, signature: 'not hex' })
        .expect(400);
      await http()
        .post('/auth/login')
        .send({ ...signer, signature: 'ab'.repeat(20000) })
        .expect(400);
    });

    it('accepts the login-file method with an address', async () => {
      await http()
        .post('/auth/login')
        .send({ ...login, method: 'login_file', address: 'addr_test1' })
        .expect(201);
    });

    it.each([
      ['method', { ...login, method: 'password' }],
      ['signature', { ...login, signature: '' }],
      ['stakeKey', { ...login, stakeKey: undefined }],
    ])('rejects a bad %s', async (path, body) => {
      const res = await http().post('/auth/login').send(body).expect(400);
      expectValidationError(res.body, 'body', path);
      expect(authService.unifiedLogin).not.toHaveBeenCalled();
    });

    it('rejects a missing body', async () => {
      const res = await http().post('/auth/login').expect(400);
      expect(res.body.statusCode).toBe(400);
    });
  });

  describe('signature and witness verification', () => {
    const pair = { signature: '84', vkey: 'a4' };

    it('POST /auth/signatures/verify accepts { signatures, address }', async () => {
      await http()
        .post('/auth/signatures/verify')
        .send({ signatures: pair, address: 'drep1x' })
        .expect(201);
      expect(cardanoUtils.verifySignature).toHaveBeenCalledWith({
        signatures: pair,
        address: 'drep1x',
      });
    });

    it('POST /auth/signatures/verify rejects a missing vkey', async () => {
      const res = await http()
        .post('/auth/signatures/verify')
        .send({ signatures: { signature: '84' }, address: 'drep1x' })
        .expect(400);
      expectValidationError(res.body, 'body', 'signatures.vkey');
    });

    it.each(['/auth/login/verify-sigs', '/auth/login/link-sigs-to-drep'])(
      'POST %s accepts { payload: { signature, vkey } }',
      async (url) => {
        await http().post(url).send({ payload: pair }).expect(201);
        expect(cardanoUtils.verifySignatureFromLoginFile).toHaveBeenCalledWith(
          pair,
        );
      },
    );

    it.each(['/auth/login/verify-sigs', '/auth/login/link-sigs-to-drep'])(
      'POST %s rejects a bare pair without the payload wrapper',
      async (url) => {
        const res = await http().post(url).send(pair).expect(400);
        expectValidationError(res.body, 'body', 'payload');
      },
    );

    const proof = {
      challengeId: '00000000-0000-4000-8000-000000000000',
      kind: 'message',
      key: 'a401',
      signature: '8458',
    };

    it('POST /auth/witnesses/verify checks the proof for the session claimant', async () => {
      await http()
        .post('/auth/witnesses/verify')
        .send({ drepId: 'drep1claim', proof, stakeKey: 'stake_body' })
        .expect(201);
      expect(claimService.verify).toHaveBeenCalledWith(
        'stake_session',
        'drep1claim',
        proof,
      );
    });

    it.each([
      ['drepId', { proof }],
      [
        'proof.challengeId',
        { drepId: 'drep1claim', proof: { ...proof, challengeId: 'x' } },
      ],
      [
        'proof.kind',
        { drepId: 'drep1claim', proof: { ...proof, kind: 'witness' } },
      ],
    ])('POST /auth/witnesses/verify rejects a bad %s', async (path, body) => {
      const res = await http()
        .post('/auth/witnesses/verify')
        .send(body)
        .expect(400);
      expectValidationError(res.body, 'body', path);
      expect(claimService.verify).not.toHaveBeenCalled();
    });
  });

  describe('OAuth queries', () => {
    it('GET /auth/oauth/providers requires stakeKeyBech32', async () => {
      await http()
        .get('/auth/oauth/providers')
        .query({ stakeKeyBech32: 'stake1u' })
        .expect(200);
      expect(
        authService.getOAuthProvidersByStakeKeyBech32,
      ).toHaveBeenCalledWith('stake1u');
      const res = await http().get('/auth/oauth/providers').expect(400);
      expectValidationError(res.body, 'query', 'stakeKeyBech32');
    });

    it.each(['/auth/oauth/provider', '/auth/oauth/provider/check'])(
      'GET %s validates provider',
      async (url) => {
        await http()
          .get(url)
          .query({ stakeKeyBech32: 'stake1u', provider: 'govtools' })
          .expect(200);
        const res = await http()
          .get(url)
          .query({ stakeKeyBech32: 'stake1u', provider: 'github' })
          .expect(400);
        expectValidationError(res.body, 'query', 'provider');
      },
    );

    it('DELETE /auth/oauth/delete coerces providerId', async () => {
      await http()
        .delete('/auth/oauth/delete')
        .query({ stakeKeyBech32: 'stake1u', providerId: 7 })
        .expect(200);
      expect(authService.deleteOAuthProvider).toHaveBeenCalledWith(
        'stake1u',
        7,
      );
      const res = await http()
        .delete('/auth/oauth/delete')
        .query({ stakeKeyBech32: 'stake1u', providerId: 'x' })
        .expect(400);
      expectValidationError(res.body, 'query', 'providerId');
    });
  });

  describe('OAuth bodies', () => {
    const create = {
      provider: 'govtools',
      accessToken: 'jwt',
      stakeKeyBech32: 'stake1u',
      metadata: { keyType: 'drep' },
      expiresAt: '2026-12-01T00:00:00.000Z',
    };

    it('POST /auth/oauth/add accepts the frontend payload (object metadata, ISO date, null refresh token)', async () => {
      await http()
        .post('/auth/oauth/add')
        .send({ ...create, refreshToken: null, id: 99 })
        .expect(201);
      expect(authService.addOAuthProvider).toHaveBeenCalledWith({
        ...create,
        refreshToken: null,
        expiresAt: new Date(create.expiresAt),
      });
    });

    it.each([
      ['provider', { ...create, provider: 'x' }],
      ['accessToken', { ...create, accessToken: '' }],
      ['stakeKeyBech32', { ...create, stakeKeyBech32: undefined }],
      ['expiresAt', { ...create, expiresAt: 'soon' }],
      ['metadata', { ...create, metadata: '{"keyType":"drep"}' }],
    ])('POST /auth/oauth/add rejects a bad %s', async (path, body) => {
      const res = await http().post('/auth/oauth/add').send(body).expect(400);
      expectValidationError(res.body, 'body', path);
      expect(authService.addOAuthProvider).not.toHaveBeenCalled();
    });

    it.each(['/auth/oauth/add', '/auth/oauth/update'])(
      'POST %s rejects epoch milliseconds outside the Date range',
      async (url) => {
        const res = await http()
          .post(url)
          .send({ ...create, expiresAt: 8640000000000001 })
          .expect(400);
        expectValidationError(res.body, 'body', 'expiresAt');
        expect(authService.addOAuthProvider).not.toHaveBeenCalled();
        expect(authService.updateOAuthProvider).not.toHaveBeenCalled();
      },
    );

    it.each([0, 1796083200000, null])(
      'preserves a valid epoch expiry or explicit null: %p',
      async (expiresAt) => {
        await http()
          .post('/auth/oauth/add')
          .send({ ...create, expiresAt })
          .expect(201);
        expect(authService.addOAuthProvider).toHaveBeenCalledWith({
          ...create,
          expiresAt: expiresAt === null ? null : new Date(expiresAt),
        });
      },
    );

    it('POST /auth/oauth/update accepts a partial update and strips id', async () => {
      await http()
        .post('/auth/oauth/update')
        .send({ stakeKeyBech32: 'stake1u', accessToken: 'new', id: 1 })
        .expect(201);
      expect(authService.updateOAuthProvider).toHaveBeenCalledWith({
        stakeKeyBech32: 'stake1u',
        accessToken: 'new',
      });
    });

    it('POST /auth/oauth/update requires stakeKeyBech32', async () => {
      const res = await http()
        .post('/auth/oauth/update')
        .send({ accessToken: 'new' })
        .expect(400);
      expectValidationError(res.body, 'body', 'stakeKeyBech32');
    });

    it('POST /auth/oauth/refresh validates both fields', async () => {
      await http()
        .post('/auth/oauth/refresh')
        .send({ stakeKeyBech32: 'stake1u', provider: 'govtools' })
        .expect(201);
      const res = await http()
        .post('/auth/oauth/refresh')
        .send({ stakeKeyBech32: 'stake1u' })
        .expect(400);
      expectValidationError(res.body, 'body', 'provider');
    });
  });
});
