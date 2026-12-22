import { GovernanceSessionService } from 'src/auth/governance-session.service';
import { DrepMatchService } from 'src/drep/drep-match.service';
import { PROFILE_LIMITS } from 'src/common/profile-limits';
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from 'vitest';
import { BadRequestException, INestApplication } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from 'src/auth/guards/jwt.guard';
import request from 'supertest';
import { of } from 'rxjs';
import { DrepController } from './drep.controller';
import { DrepService } from './drep.service';
import { VoterService } from 'src/voter/voter.service';
import { DrepMediaService } from './drep-media.service';
import { ClaimService } from './claim.service';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';

describe('DrepController request validation', () => {
  let app: INestApplication;
  const drepService = {
    getAllDReps: vi.fn(
      async (..._args: Parameters<DrepService['getAllDReps']>) => ({}),
    ),
    verifyOwnership: vi.fn(async () => ({ result: true })),
    getSessionClaimedProfiles: vi.fn(async () => []),
    getSingleDrepViaVoterID: vi.fn(async () => ({})),
    getVoltaireDRepViaVoterID: vi.fn(async () => ({ id: 1 })),
    getDrepTimelineWithMinItems: vi.fn(() => of([])),
    registerDrep: vi.fn(async () => ({})),
    updateDrepInfo: vi.fn(async () => ({})),
    validateMetadata: vi.fn(async () => ({ valid: true })),
    saveMetadata: vi.fn(async () => ({})),
    getDrepDelegatorsPage: vi.fn(async () => ({})),
    getVoteRationale: vi.fn(async () => ({})),
    getDRepVotedGovActions: vi.fn(async () => ({})),
  };
  const voterService = {
    getAdaHolderCurrentDelegation: vi.fn(async () => null),
  };
  const media = {
    read: vi.fn<DrepMediaService['read']>(async () => ({
      bytes: Buffer.from('webp'),
      immutable: true,
    })),
  };
  const claimService = {
    issue: vi.fn(() => Promise.resolve({ challengeId: 'c' })),
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createValidationTestApp(
      DrepController,
      [
        { provide: DrepService, useValue: drepService },
        { provide: VoterService, useValue: voterService },
        { provide: DrepMediaService, useValue: media },
        { provide: ClaimService, useValue: claimService },
        { provide: GovernanceSessionService, useValue: {} },
        { provide: DrepMatchService, useValue: {} },
      ],
      { stakeKey: 'stake_session' },
    );
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  it('limits session claims to the authenticated stake key and prevents caching', async () => {
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        DrepController.prototype.getMyClaimedProfiles,
      ),
    ).toContain(JwtAuthGuard);
    await http()
      .get('/dreps/my-claimed-profiles')
      .query({ stakeKey: 'attacker' })
      .expect('Cache-Control', 'private, no-store')
      .expect(200);
    expect(drepService.getSessionClaimedProfiles).toHaveBeenCalledWith(
      'stake_session',
    );
  });

  describe('GET /dreps', () => {
    it('applies the defaults of the former DefaultValuePipe/ParseIntPipe', async () => {
      await http().get('/dreps').expect(200);
      expect(drepService.getAllDReps).toHaveBeenCalledWith(
        '',
        1,
        24,
        undefined,
        undefined,
        undefined,
        undefined,
        false,
        undefined,
      );
    });

    it.each(['false', 'undefined', 'yes'])(
      'does not include retired DReps for %s',
      async (includeRetired) => {
        await http().get('/dreps').query({ includeRetired }).expect(200);
        expect(drepService.getAllDReps.mock.calls[0][7]).toBe(false);
      },
    );

    it('passes the list page filters through', async () => {
      await http()
        .get('/dreps')
        .query({
          s: 'ada',
          page: '2',
          sort: 'voting_power',
          order: 'desc',
          onChainStatus: 'active',
          campaignStatus: 'claimed',
          includeRetired: 'true',
          type: 'has_script',
          unknown: 'dropped',
        })
        .expect(200);
      expect(drepService.getAllDReps).toHaveBeenCalledWith(
        'ada',
        2,
        24,
        'voting_power',
        'desc',
        'active',
        'claimed',
        true,
        'has_script',
      );
    });

    it.each([
      ['page', { page: 'two' }],
      ['page', { page: '0' }],
      ['perPage', { perPage: '500' }],
    ])('rejects a bad %s', async (path, query) => {
      const res = await http().get('/dreps').query(query).expect(400);
      expectValidationError(res.body, 'query', path);
    });
  });

  it('requires the on-chain anchor hash for safe rationale content fetching', async () => {
    await http()
      .get('/dreps/vote-rationale')
      .query({ url: 'https://example.test/vote', hash: 'a'.repeat(64) })
      .expect(200);
    expect(drepService.getVoteRationale).toHaveBeenCalledWith(
      'https://example.test/vote',
      'a'.repeat(64),
    );
    await http()
      .get('/dreps/vote-rationale')
      .query({ url: 'https://example.test/vote' })
      .expect(400);
  });

  it('passes combined voting filters through and rejects invalid filters at HTTP boundary', async () => {
    await http()
      .get('/dreps/drep1x/gov-actions-votes')
      .query({
        vote: 'did_not_vote',
        actionType: 'info_action',
        status: 'voting_open',
      })
      .expect(200);
    expect(drepService.getDRepVotedGovActions).toHaveBeenCalledWith(
      'drep1x',
      1,
      5,
      {
        vote: 'did_not_vote',
        actionType: 'info_action',
        status: 'voting_open',
      },
    );
    const res = await http()
      .get('/dreps/drep1x/gov-actions-votes')
      .query({ status: 'invalid' })
      .expect(400);
    expectValidationError(res.body, 'query', 'status');
  });

  it('GET /dreps/verify-ownership requires both ids', async () => {
    await http()
      .get('/dreps/verify-ownership')
      .query({ voterId: 'stake1u', drepId: 'drep1x' })
      .expect(200);
    const res = await http()
      .get('/dreps/verify-ownership')
      .query({ voterId: 'stake1u' })
      .expect(400);
    expectValidationError(res.body, 'query', 'drepId');
  });

  it('GET /dreps/media requires assetUrl', async () => {
    await http()
      .get('/dreps/media')
      .query({ assetUrl: 'ipfs://bafy' })
      .expect(200);
    const res = await http().get('/dreps/media').expect(400);
    expectValidationError(res.body, 'query', 'assetUrl');
  });

  it('GET /dreps/media serves only inert, cacheable WebP', async () => {
    const get = () =>
      http().get('/dreps/media').query({ assetUrl: 'ipfs://bafy' });
    const pinned = await get().expect(200);
    expect(pinned.headers).toMatchObject({
      'content-type': 'image/webp',
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    });
    media.read.mockResolvedValueOnce({
      bytes: Buffer.from('webp'),
      immutable: false,
    });
    expect((await get()).headers['cache-control']).toBe(
      'public, max-age=86400',
    );
    media.read.mockRejectedValueOnce(new BadRequestException());
    const refused = await get().expect(400);
    expect(refused.headers['cache-control']).toBe('no-store');
    const invalid = await http().get('/dreps/media').expect(400);
    expect(invalid.headers['cache-control']).toBe('no-store');
  });

  describe('GET /dreps/:voterId/activity', () => {
    it('accepts canonical filters and strips every caller-supplied reader identifier', async () => {
      await http()
        .get('/dreps/drep1x/activity')
        .query({
          stakeKey: 'owner',
          stakeKeyBech32: 'owner',
          minItems: 20,
          filterValues: ['voting_activity', 'delegation'],
        })
        .expect(200);
      expect(voterService.getAdaHolderCurrentDelegation).not.toHaveBeenCalled();
      expect(drepService.getDrepTimelineWithMinItems).toHaveBeenCalledWith({
        voterId: 'drep1x',
        readerStakeKey: undefined,
        filterValues: ['voting_activity', 'delegation'],
        minItems: 20,
        loadDirection: 'older',
      });
    });
    it('parses an epoch cursor and caps the requested event minimum', async () => {
      await http()
        .get('/dreps/drep1x/activity')
        .query({
          cursor: '604',
          filterValues: 'note',
          loadDirection: 'newer',
          minItems: '1000',
        })
        .expect(200);
      expect(drepService.getDrepTimelineWithMinItems).toHaveBeenCalledWith({
        voterId: 'drep1x',
        readerStakeKey: undefined,
        cursor: '604',
        filterValues: ['note'],
        loadDirection: 'newer',
        minItems: 100,
      });
    });
    it.each([
      ['cursor', { cursor: 'undefined' }],
      ['cursor', { cursor: 'yesterday' }],
      ['minItems', { minItems: '-1' }],
      ['filterValues.0', { filterValues: 'va' }],
      ['loadDirection', { loadDirection: 'sideways' }],
    ])('rejects a bad %s', async (path, query) => {
      const res = await http()
        .get('/dreps/drep1x/activity')
        .query(query)
        .expect(400);
      expectValidationError(res.body, 'query', path);
      expect(drepService.getDrepTimelineWithMinItems).not.toHaveBeenCalled();
    });
  });

  describe('POST /dreps/claim-challenge, /dreps/new and /dreps/:id/update', () => {
    const claimProof = {
      challengeId: '00000000-0000-4000-8000-000000000000',
      kind: 'transaction',
      key: 'a401',
      signature: '8458',
      body: 'a0',
    };
    // What the claim form sends; `signatures` is legacy and never trusted.
    const claim = {
      signatures: [{ signature: '845846', key: 'a40101', type: 'drep' }],
      stake_addr: 'stake_body',
      voter_id: 'drep1voter',
      drep_bech32: 'drep1claim',
      claimProof,
    };
    const drep = {
      signatures: claim.signatures,
      stake_addr: 'stake_test1uq',
      voter_id: 'drep1voter',
      drep_bech32: 'drep1claim',
    };

    it('issues the challenge to the session claimant', async () => {
      await http()
        .post('/dreps/claim-challenge')
        .send({ drepId: 'drep1claim', stakeKey: 'stake_body' })
        .expect(201);
      expect(claimService.issue).toHaveBeenCalledWith(
        'stake_session',
        'drep1claim',
      );
      const res = await http()
        .post('/dreps/claim-challenge')
        .send({})
        .expect(400);
      expectValidationError(res.body, 'body', 'drepId');
    });

    it('passes the session stake key, never the body one, and drops voter_id and unproved signatures', async () => {
      await http().post('/dreps/new').send(claim).expect(201);
      expect(drepService.registerDrep).toHaveBeenCalledWith(
        { stake_addr: 'stake_body', drep_bech32: 'drep1claim', claimProof },
        'stake_session',
      );
    });

    it('strips unknown keys on update and passes the session for the owner check', async () => {
      await http()
        .post('/dreps/3/update')
        .send({ ...drep, deletedAt: '2020-01-01' })
        .expect(201);
      expect(drepService.updateDrepInfo).toHaveBeenCalledWith(
        3,
        drep,
        'stake_session',
      );
    });

    it.each([
      ['claimProof', { ...claim, claimProof: undefined }],
      [
        'claimProof.challengeId',
        { ...claim, claimProof: { ...claimProof, challengeId: 'x' } },
      ],
      [
        'claimProof.kind',
        { ...claim, claimProof: { ...claimProof, kind: 'x' } },
      ],
      ['drep_bech32', { ...claim, drep_bech32: undefined }],
      ['stake_addr', { ...claim, stake_addr: 5 }],
    ])('rejects a bad %s', async (path, body) => {
      const res = await http().post('/dreps/new').send(body).expect(400);
      expectValidationError(res.body, 'body', path);
      expect(drepService.registerDrep).not.toHaveBeenCalled();
    });
  });

  describe('metadata', () => {
    it('serves the same read-only limits the validators use', async () => {
      const res = await http().get('/dreps/metadata/limits').expect(200);
      expect(res.body).toEqual(PROFILE_LIMITS);
    });
    it.each([
      ['givenName', 'x'.repeat(PROFILE_LIMITS.nameCharacters + 1)],
      ['objectives', 'x'.repeat(PROFILE_LIMITS.statementCharacters + 1)],
      [
        'references',
        Array(PROFILE_LIMITS.linksPerKind + 1).fill({
          label: 'Link',
          uri: 'https://example.org',
        }),
      ],
      ['references', [{ label: 'Link', uri: 'javascript:alert(1)' }]],
      ['references', [{ label: 'Link', uri: 'http://example.org' }]],
    ])(
      'refuses invalid metadata %s before pinning, with a field-level error',
      async (field, value) => {
        const res = await http()
          .post('/dreps/metadata/save')
          .send({ metadata: { body: { givenName: 'Ada', [field]: value } } })
          .expect(400);
        expect(
          res.body.issues.some((issue) =>
            issue.path.startsWith(`metadata.body.${field}`),
          ),
        ).toBe(true);
        expect(drepService.saveMetadata).not.toHaveBeenCalled();
      },
    );
    it('POST /dreps/metadata/validate accepts { hash, url } and an optional standard', async () => {
      await http()
        .post('/dreps/metadata/validate')
        .send({ hash: 'ab', url: 'https://example.org/m.jsonld' })
        .expect(201);
      expect(drepService.validateMetadata).toHaveBeenCalledWith({
        hash: 'ab',
        url: 'https://example.org/m.jsonld',
      });
      await http()
        .post('/dreps/metadata/validate')
        .send({ hash: 'ab', url: 'u', standard: 'CIP119' })
        .expect(201);
    });

    it('POST /dreps/metadata/validate rejects a missing hash or unknown standard', async () => {
      const res = await http()
        .post('/dreps/metadata/validate')
        .send({ url: 'u' })
        .expect(400);
      expectValidationError(res.body, 'body', 'hash');
      const bad = await http()
        .post('/dreps/metadata/validate')
        .send({ hash: 'ab', url: 'u', standard: 'CIP999' })
        .expect(400);
      expectValidationError(bad.body, 'body', 'standard');
    });

    it('POST /dreps/metadata/save keeps the JSON-LD document verbatim', async () => {
      const metadata = {
        '@context': { CIP100: 'x' },
        body: { givenName: { '@value': 'Ada' } },
      };
      await http().post('/dreps/metadata/save').send({ metadata }).expect(201);
      expect(drepService.saveMetadata).toHaveBeenCalledWith(metadata);
    });

    it('POST /dreps/metadata/save passes prepared text unchanged and rejects malformed text', async () => {
      const metadataText =
        JSON.stringify({ body: { givenName: 'Ada 文' } }, null, 2) + '\n';
      await http()
        .post('/dreps/metadata/save')
        .send({ metadataText })
        .expect(201);
      expect(drepService.saveMetadata).toHaveBeenCalledWith(metadataText);
      for (const text of ['null', '{', '{}']) {
        const res = await http()
          .post('/dreps/metadata/save')
          .send({ metadataText: text })
          .expect(400);
        expectValidationError(res.body, 'body', 'metadataText');
      }
    });

    it('POST /dreps/metadata/save rejects a missing or non-object document', async () => {
      for (const body of [{}, { metadata: 'x' }, { metadata: [1] }]) {
        const res = await http()
          .post('/dreps/metadata/save')
          .send(body)
          .expect(400);
        expectValidationError(res.body, 'body', 'metadata');
      }
    });
  });

  it('GET /dreps/:voterId/gov-actions-votes defaults perPage to 5', async () => {
    await http().get('/dreps/drep1x/gov-actions-votes').expect(200);
    expect(drepService.getDRepVotedGovActions).toHaveBeenCalledWith(
      'drep1x',
      1,
      5,
      {},
    );
    const res = await http()
      .get('/dreps/drep1x/gov-actions-votes')
      .query({ page: '1.5' })
      .expect(400);
    expectValidationError(res.body, 'query', 'page');
  });

  it('GET /dreps/:voterId/delegators pages newest first by gateway cursor', async () => {
    await http().get('/dreps/drep1x/delegators').expect(200);
    expect(drepService.getDrepDelegatorsPage).toHaveBeenCalledWith('drep1x', {
      order: 'desc',
      limit: 24,
    });
    await http()
      .get('/dreps/drep1x/delegators')
      .query({ after: 'c2', order: 'asc', limit: '50' })
      .expect(200);
    expect(drepService.getDrepDelegatorsPage).toHaveBeenLastCalledWith(
      'drep1x',
      { after: 'c2', order: 'asc', limit: 50 },
    );
    const res = await http()
      .get('/dreps/drep1x/delegators')
      .query({ order: 'power' })
      .expect(400);
    expectValidationError(res.body, 'query', 'order');
  });
});
