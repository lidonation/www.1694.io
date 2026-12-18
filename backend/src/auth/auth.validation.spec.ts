import { GovtoolSessionService } from './govtool-session.service';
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
import { GovernanceSessionService } from './governance-session.service';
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
    linkedAccount: vi.fn(async () => null),
    verify: vi.fn(() => Promise.resolve({ publicKeyMatch: true })),
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createValidationTestApp(
      AuthController,
      [
        {
          provide: GovtoolSessionService,
          useValue: {
            revokeRequest: async () => {},
            status: async () => ({ authenticated: false }),
            discard: async () => ({ authenticated: false }),
          },
        },
        { provide: AuthService, useValue: authService },
        {
          provide: GovernanceSessionService,
          useValue: { clearLinkedRoles: async () => {} },
        },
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

  describe('retired browser credential imports', () => {
    it.each(['/auth/oauth/add', '/auth/oauth/update'])(
      'refuses %s without importing credentials',
      async (url) => {
        await http()
          .post(url)
          .send({
            accessToken: 'do-not-import',
            refreshToken: 'do-not-import',
            stakeKeyBech32: 'other',
          })
          .expect(410);
        expect(authService.addOAuthProvider).not.toHaveBeenCalled();
        expect(authService.updateOAuthProvider).not.toHaveBeenCalled();
      },
    );
    it.each([
      '/auth/oauth/providers',
      '/auth/oauth/provider',
      '/auth/oauth/provider/check',
    ])('returns only current session metadata from %s', async (url) => {
      const response = await http()
        .get(url)
        .query({ stakeKeyBech32: 'victim', provider: 'govtools' })
        .expect(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(JSON.stringify(response.body)).not.toMatch(
        /accessToken|refreshToken|victim/,
      );
      expect(authService.getOAuthProviderBy).not.toHaveBeenCalled();
      expect(
        authService.getOAuthProvidersByStakeKeyBech32,
      ).not.toHaveBeenCalled();
    });
  });
});
