import { DRep, PrivateKey } from '@emurgo/cardano-serialization-lib-nodejs';
import { bech32 } from 'bech32';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { BadRequestException, HttpException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GOVERNANCE_COOKIE,
  governanceRoleCookie,
  requestedVotingRole,
  type GovernanceIdentity,
  type GovernanceLogin,
  type GovernanceSignIn,
} from './governance-session.contract';
import { GovernanceSessionService } from './governance-session.service';
import { resetCommitteeGatewayCache } from '../governance/committee-gateway';

const drepId = DRep.new_key_hash(
  PrivateKey.from_normal_bytes(Buffer.alloc(32, 13)).to_public().hash(),
).to_bech32(true);
const drep: GovernanceSignIn = { role: 'drep', credential: drepId };
const delegator: GovernanceSignIn = {
  role: 'delegator',
  credential: 'stake_test1fixture',
};
const poolId = 'pool1pu5jlj4q9w9jlxeu370a3c9myx47md5j5m2str0naunn2q3lkdy';
const chain = {
  getStakeAddressInfo: vi.fn(),
  getDRepInfo: vi.fn(),
  getPool: vi.fn(),
  getPoolUpdates: vi.fn(),
  getPoolRetirements: vi.fn(),
  getPoolMetadata: vi.fn(),
  getLatestEpoch: vi.fn(),
  readGatewayGovernance: vi.fn(),
};
const db = { query: vi.fn() };
const names = vi.hoisted(() => vi.fn());
vi.mock('../drep/gateway-drep-names', () => ({ gatewayDrepNames: names }));
const signer = {
  verifyGovernanceChallenge: vi.fn((identity: GovernanceSignIn) =>
    Promise.resolve({ ...identity, networkId: 0 }),
  ),
  configuredNetworkId: () => 0,
};
const jwt = new JwtService({
  secret: 'test-only-secret',
  signOptions: { expiresIn: '1d' },
});
const newService = () =>
  new GovernanceSessionService(
    jwt,
    chain as never,
    signer as never,
    db as never,
  );
let service = newService();
const proof = (identity: GovernanceSignIn): GovernanceLogin => ({
  ...identity,
  challengeId: 'fixture',
  signature: '84',
  signatureKey: 'a4',
});
const request = (token: string) =>
  ({ headers: { cookie: `${GOVERNANCE_COOKIE}=${token}` } }) as Request;
beforeEach(() => {
  vi.clearAllMocks();
  service = newService();
  resetCommitteeGatewayCache(chain as never);
  chain.getDRepInfo.mockResolvedValue({ retired: false });
  chain.getStakeAddressInfo.mockResolvedValue({ drep_id: drepId });
  chain.getPoolMetadata.mockResolvedValue({
    name: 'Ada Pool Party',
    ticker: 'PARTY',
  });
  names.mockImplementation((_chain: unknown, ids: string[]) =>
    Promise.resolve(new Map(ids.map((id) => [id, 'Kijani Governance']))),
  );
});

it.each(['stakeholder', 'delegator'] as const)(
  'settles the other stake role only after rechecking eligibility for %s',
  async (role) => {
    const other = role === 'stakeholder' ? 'delegator' : 'stakeholder';
    const hash = 'ab'.repeat(32);
    chain.getStakeAddressInfo.mockResolvedValue({
      active: true,
      pool_id: poolId,
      drep_id: drepId,
    });
    const { token } = await service.login(proof({ ...delegator, role }));
    db.query.mockResolvedValueOnce([{ role: other }]);
    await expect(
      service.requireFeeSettlement(request(token), hash),
    ).resolves.toMatchObject({ ...delegator, role: other });
    expect(db.query).toHaveBeenCalledWith(expect.any(String), [
      hash,
      delegator.credential,
      other,
    ]);
    db.query.mockResolvedValueOnce([{ role: other }]);
    if (other === 'delegator')
      chain.getDRepInfo.mockResolvedValue({ retired: true });
    else
      chain.getStakeAddressInfo.mockResolvedValue({
        active: false,
        pool_id: poolId,
        drep_id: drepId,
      });
    await expect(
      service.requireFeeSettlement(request(token), hash),
    ).rejects.toMatchObject({ status: 403 });
  },
);

it.each([
  { active: true, pool_id: poolId, drep_id: null },
  { active: true, pool_id: null, drep_id: 'drep_always_abstain' },
  { active: true, pool_id: null, drep_id: 'drep_always_no_confidence' },
  { active: true, pool_id: null, drep_id: drepId },
])(
  'uses one stake proof, granting Voting Center access only to registered DRep delegators (%j)',
  async (account) => {
    const stakeholder = { ...delegator, role: 'stakeholder' } as const;
    chain.getStakeAddressInfo.mockResolvedValue(account);
    const { token } = await service.login(proof(stakeholder));
    expect(chain.getStakeAddressInfo).toHaveBeenCalledOnce();
    await expect(service.requireSurvey(request(token))).resolves.toMatchObject(
      stakeholder,
    );
    db.query.mockResolvedValueOnce([]);
    await expect(
      service.requireFeeSettlement(request(token), 'ab'.repeat(32)),
    ).resolves.toMatchObject(stakeholder);
    if (account.drep_id === drepId) {
      await expect(
        service.require(request(token), 'delegator'),
      ).resolves.toMatchObject({
        ...delegator,
        delegatedTo: drepId,
      });
      await expect(service.current(request(token))).resolves.toMatchObject({
        ...stakeholder,
        delegatedTo: drepId,
      });
      await expect(
        service.require(request(token), 'drep'),
      ).rejects.toMatchObject({
        response: { code: 'wrong_governance_role' },
      });
      chain.getDRepInfo.mockResolvedValueOnce({ retired: true });
      await expect(
        service.require(request(token), 'delegator'),
      ).rejects.toMatchObject({
        response: { code: 'wrong_governance_role' },
      });
    } else {
      await expect(service.require(request(token))).rejects.toMatchObject({
        response: { code: 'wrong_governance_role' },
      });
      expect(chain.getDRepInfo).not.toHaveBeenCalled();
      // Notifications need no DRep: the same proof manages them as a delegator.
      await expect(
        service.requireNotificationOwner(request(token), 'delegator'),
      ).resolves.toMatchObject({ ...delegator, delegatedTo: undefined });
      await expect(
        service.requireNotificationOwner(request(token), 'drep'),
      ).rejects.toMatchObject({
        response: { code: 'wrong_governance_role' },
      });
    }
    chain.getStakeAddressInfo.mockResolvedValue({ ...account, active: false });
    await expect(
      service.requireNotificationOwner(request(token)),
    ).rejects.toMatchObject({ response: { code: 'not_delegated' } });
    await expect(service.requireSurvey(request(token))).rejects.toMatchObject({
      response: { code: 'not_delegated' },
    });
  },
);

it('refuses a registered stakeholder without a delegation', async () => {
  chain.getStakeAddressInfo.mockResolvedValue({
    active: true,
    drep_id: null,
    pool_id: null,
  });
  await expect(
    service.login(proof({ ...delegator, role: 'stakeholder' })),
  ).rejects.toMatchObject({
    response: { code: 'not_delegated' },
  });
});

it('shares sponsorship only with stakeholders who qualify as Voting Center delegators', async () => {
  const stakeholder = { ...delegator, role: 'stakeholder' } as const;
  chain.getStakeAddressInfo.mockResolvedValue({
    active: true,
    pool_id: null,
    drep_id: drepId,
  });
  const { token } = await service.login(proof(stakeholder));
  const session = await service.requireSurvey(request(token));
  await expect(
    service.requireSurveySponsorship(session),
  ).resolves.toBeUndefined();
  chain.getStakeAddressInfo.mockResolvedValue({
    active: true,
    pool_id: poolId,
    drep_id: null,
  });
  await expect(service.requireSurveySponsorship(session)).rejects.toMatchObject(
    { response: { code: 'not_delegated' } },
  );
  await expect(
    service.requireSurveySponsorship({
      role: 'keyholder',
      credential: 'fixture',
    }),
  ).rejects.toMatchObject({ response: { code: 'sponsorship_unavailable' } });
});

it('keeps DRep and delegator proofs independent and refuses the other role', async () => {
  const drepLogin = await service.login(proof(drep));
  expect(chain.getStakeAddressInfo).not.toHaveBeenCalled();
  await expect(
    service.require(request(drepLogin.token), 'delegator'),
  ).rejects.toMatchObject({ response: { code: 'wrong_governance_role' } });
  await expect(
    service.require(request(drepLogin.token), 'drep'),
  ).resolves.toMatchObject(drep);
  const delegatorLogin = await service.login(proof(delegator));
  await expect(
    service.require(request(delegatorLogin.token), 'drep'),
  ).rejects.toMatchObject({ response: { code: 'wrong_governance_role' } });
  await expect(
    service.require(request(delegatorLogin.token), 'delegator'),
  ).resolves.toMatchObject({ ...delegator, delegatedTo: drepId });
});

it.each([
  [null, 'not_delegated'],
  ['drep_always_abstain', 'always_abstain'],
  ['drep_always_no_confidence', 'always_no_confidence'],
])('refuses delegation %s with %s', async (value, code) => {
  chain.getStakeAddressInfo.mockResolvedValue({ drep_id: value });
  await expect(service.login(proof(delegator))).rejects.toMatchObject({
    response: { code },
  });
  expect(chain.getDRepInfo).not.toHaveBeenCalled();
});

it('re-checks a delegator session when the DRep retires', async () => {
  const login = await service.login(proof(delegator));
  chain.getDRepInfo.mockResolvedValue({ retired: true });
  await expect(
    service.require(request(login.token), 'delegator'),
  ).rejects.toMatchObject({ response: { code: 'drep_retired' } });
});

it('fails closed on unavailable ledger data and ordinary account tokens', async () => {
  chain.getStakeAddressInfo.mockResolvedValue({});
  await expect(service.login(proof(delegator))).rejects.toMatchObject({
    response: { code: 'chain_unavailable' },
  });
  await expect(
    service.require(
      request(jwt.sign({ ...drep, networkId: 0 }, { expiresIn: '1h' })),
    ),
  ).rejects.toMatchObject({
    response: { code: 'governance_sign_in_required' },
  });
});

it('refuses a missing, repeated or malformed role cookie', async () => {
  const { token } = await service.login(proof(drep));
  for (const cookie of [
    '',
    `${GOVERNANCE_COOKIE}=`,
    `${GOVERNANCE_COOKIE}=%E0%A4%A`,
    `${GOVERNANCE_COOKIE}=${token}; ${GOVERNANCE_COOKIE}=${token}`,
  ]) {
    await expect(
      service.require({ headers: { cookie } } as Request),
    ).rejects.toMatchObject({
      response: { code: 'governance_sign_in_required' },
    });
  }
  await expect(service.require(request(token))).resolves.toMatchObject(drep);
});

const words = (bytes: Buffer) => bech32.toWords(bytes);
const poolHash = Buffer.alloc(28, 21);
const hotHash = Buffer.alloc(28, 22);
const pool: GovernanceIdentity = {
  role: 'spo',
  credential: bech32.encode('pool', words(poolHash), 128),
};
const cip129 = (header: number, hash: Buffer) =>
  bech32.encode(
    'cc_hot',
    words(Buffer.concat([Buffer.from([header]), hash])),
    128,
  );
const committee: GovernanceIdentity = {
  role: 'committee',
  credential: bech32.encode('cc_hot', words(hotHash), 128),
};
const roleToken = (identity: GovernanceIdentity) =>
  jwt.signAsync(
    { ...identity, networkId: 0 },
    { audience: '1694-voting-center', expiresIn: 3600 },
  );
const member = (overrides: Record<string, unknown> = {}) => ({
  cold_id: 'cc_cold1fixture',
  cold_has_script: false,
  status: 'authorized',
  expiration_epoch: 600,
  hot_id: cip129(0x02, hotHash),
  hot_has_script: false,
  ...overrides,
});
const seat = (
  members: unknown[],
  extra: Record<string, unknown> = {},
  freshness: 'current' | 'stale' = 'current',
) =>
  chain.readGatewayGovernance.mockResolvedValue({
    epoch: 500,
    freshness,
    data: {
      epoch: 500,
      no_confidence: false,
      quorum: { numerator: '2', denominator: '3' },
      proposal_id: null,
      members,
      ...extra,
    },
  });
const notFound = () => Promise.reject(new HttpException('Not found', 404));

describe('stake pool and committee sessions', () => {
  beforeEach(() => {
    chain.getLatestEpoch.mockResolvedValue({ epoch: 500 });
    chain.getPool.mockResolvedValue({ retirement: [] });
    seat([member()]);
  });

  it('admits a registered pool and re-reads it on every request', async () => {
    const token = await roleToken(pool);
    await expect(service.require(request(token), 'spo')).resolves.toMatchObject(
      pool,
    );
    await expect(service.require(request(token), 'spo')).resolves.toMatchObject(
      pool,
    );
    expect(chain.getPool).toHaveBeenCalledTimes(2);
    expect(chain.getPool).toHaveBeenCalledWith(pool.credential);
    await expect(service.require(request(token), 'drep')).rejects.toMatchObject(
      {
        response: { code: 'wrong_governance_role' },
      },
    );
  });

  it('refuses a pool that was never registered', async () => {
    chain.getPool.mockImplementation(notFound);
    await expect(
      service.require(request(await roleToken(pool)), 'spo'),
    ).rejects.toMatchObject({
      response: { code: 'pool_not_registered' },
    });
  });

  it('refuses a retired pool and admits one still retiring or registered again', async () => {
    const retire = 'ab'.repeat(32);
    chain.getPool.mockResolvedValue({ retirement: [retire] });
    chain.getPoolUpdates.mockResolvedValue([
      { tx_hash: retire, cert_index: 1, action: 'deregistered' },
    ]);
    chain.getPoolRetirements.mockResolvedValue([
      { cert_index: 1, pool_id: pool.credential, retiring_epoch: 500 },
    ]);
    const token = await roleToken(pool);
    await expect(service.require(request(token), 'spo')).rejects.toMatchObject({
      response: { code: 'pool_retired' },
    });
    expect(chain.getPoolRetirements).toHaveBeenCalledWith(retire);
    chain.getPoolRetirements.mockResolvedValue([
      { cert_index: 1, pool_id: pool.credential, retiring_epoch: 501 },
    ]);
    await expect(service.require(request(token), 'spo')).resolves.toMatchObject(
      pool,
    );
    chain.getPoolUpdates.mockResolvedValue([
      { tx_hash: 'cd'.repeat(32), cert_index: 0, action: 'registered' },
    ]);
    await expect(service.require(request(token), 'spo')).resolves.toMatchObject(
      pool,
    );
  });

  it('fails closed when the pool record is unreadable', async () => {
    chain.getPool.mockResolvedValue({});
    await expect(
      service.require(request(await roleToken(pool)), 'spo'),
    ).rejects.toMatchObject({
      response: { code: 'chain_unavailable' },
    });
  });

  it('admits the newest hot credential of a seated member, in either bech32 form', async () => {
    await expect(
      service.require(request(await roleToken(committee)), 'committee'),
    ).resolves.toMatchObject(committee);
    const cip129Session = {
      role: 'committee' as const,
      credential: cip129(0x02, hotHash),
    };
    await expect(
      service.require(request(await roleToken(cip129Session)), 'committee'),
    ).resolves.toMatchObject(cip129Session);
  });

  it.each([
    [
      'hot_credential_not_authorised',
      [member({ hot_id: cip129(0x02, Buffer.alloc(28, 9)) })],
      {},
    ],
    [
      'hot_credential_not_authorised',
      [member({ hot_id: null, status: 'not_authorized' })],
      {},
    ],
    ['committee_member_resigned', [member({ status: 'resigned' })], {}],
    [
      'committee_term_expired',
      [member({ status: 'expired', expiration_epoch: 499 })],
      {},
    ],
    ['committee_term_expired', [member({ expiration_epoch: 499 })], {}],
    ['committee_no_confidence', [], { no_confidence: true, quorum: null }],
  ])('refuses a committee session with %s', async (code, members, extra) => {
    seat(members, extra);
    await expect(
      service.require(request(await roleToken(committee)), 'committee'),
    ).rejects.toMatchObject({ response: { code } });
  });

  it('refuses a script hot credential, which votes through the team flow', async () => {
    const script = {
      role: 'committee' as const,
      credential: cip129(0x03, hotHash),
    };
    await expect(
      service.require(request(await roleToken(script)), 'committee'),
    ).rejects.toMatchObject({
      response: { code: 'committee_script_hot_credential' },
    });
  });

  it('fails closed while the gateway tip is stale: a resignation or key rotation may be missing', async () => {
    seat([member()], {}, 'stale');
    await expect(
      service.require(request(await roleToken(committee)), 'committee'),
    ).rejects.toMatchObject({ response: { code: 'chain_unavailable' } });
  });

  it('fails closed when the committee cannot be read', async () => {
    chain.readGatewayGovernance.mockRejectedValue(new Error('down'));
    await expect(
      service.require(request(await roleToken(committee)), 'committee'),
    ).rejects.toMatchObject({ response: { code: 'chain_unavailable' } });
  });

  it('switches only to a role backed by a verified and eligible cookie', async () => {
    const token = await roleToken(pool);
    const req = {
      headers: { cookie: `${governanceRoleCookie('spo')}=${token}` },
    } as Request;
    await expect(service.roles(req)).resolves.toMatchObject([pool]);
    await expect(service.switchRole(req, 'spo')).resolves.toMatchObject({
      session: pool,
    });
    await expect(service.switchRole(req, 'committee')).rejects.toMatchObject({
      response: { code: 'governance_sign_in_required' },
    });
  });
});

describe('who sees a delegator signal (spec 25, section 7.5)', () => {
  const staked = () =>
    chain.getStakeAddressInfo.mockResolvedValue({
      drep_id: drepId,
      pool_id: poolId,
    });

  it('names the DRep and the pool on sign-in and on the session read', async () => {
    staked();
    const { token, session } = await service.login(proof(delegator));
    const audience = {
      delegatedTo: drepId,
      drepName: 'Kijani Governance',
      pool: { id: poolId, name: 'Ada Pool Party', ticker: 'PARTY' },
    };
    expect(session).toMatchObject(audience);
    await expect(service.current(request(token))).resolves.toMatchObject(
      audience,
    );
    expect(chain.getPoolMetadata).toHaveBeenCalledWith(poolId);
    expect(names).toHaveBeenCalledWith(chain, [drepId]);
  });

  it('returns a null pool for a wallet not staked with one', async () => {
    const { token, session } = await service.login(proof(delegator));
    expect(session.pool).toBeNull();
    await expect(service.current(request(token))).resolves.toMatchObject({
      pool: null,
      drepName: 'Kijani Governance',
    });
    expect(chain.getPoolMetadata).not.toHaveBeenCalled();
  });

  it('keeps the pool by ID when its labels are missing, blank or unreadable', async () => {
    staked();
    for (const metadata of [
      () => Promise.resolve({}),
      () => Promise.resolve({ name: '  ', ticker: 7 }),
      () => Promise.reject(new HttpException('down', 503)),
      () => Promise.reject(new HttpException('no metadata', 404)),
    ]) {
      chain.getPoolMetadata.mockImplementationOnce(metadata);
      const { session } = await newService().login(proof(delegator));
      expect(session.pool).toEqual({ id: poolId, name: null, ticker: null });
    }
    names.mockResolvedValueOnce(new Map([[drepId, null]]));
    const { session } = await service.login(proof(delegator));
    expect(session).toMatchObject({ delegatedTo: drepId, drepName: null });
  });

  it("reads a pool's labels once per window and retries a failed read", async () => {
    staked();
    chain.getPoolMetadata.mockRejectedValueOnce(new HttpException('down', 503));
    const first = await service.login(proof(delegator));
    expect(first.session.pool).toMatchObject({ name: null, ticker: null });
    const { token, session } = await service.login(proof(delegator));
    expect(session.pool).toMatchObject({ ticker: 'PARTY' });
    await expect(service.current(request(token))).resolves.toMatchObject({
      pool: { id: poolId, name: 'Ada Pool Party', ticker: 'PARTY' },
    });
    expect(chain.getPoolMetadata).toHaveBeenCalledTimes(2);
  });

  it('names the DRep and pool by ID when their labels are slow, without holding up sign-in', async () => {
    vi.useFakeTimers();
    try {
      staked();
      chain.getPoolMetadata.mockReturnValue(new Promise(() => {}));
      names.mockReturnValue(new Promise(() => {}));
      const pending = service.login(proof(delegator));
      await vi.advanceTimersByTimeAsync(2000);
      await expect(pending).resolves.toMatchObject({
        session: {
          delegatedTo: drepId,
          drepName: null,
          pool: { id: poolId, name: null, ticker: null },
        },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses a wallet staked with a pool but delegated to no DRep, as before', async () => {
    chain.getStakeAddressInfo.mockResolvedValue({
      drep_id: null,
      pool_id: poolId,
    });
    await expect(service.login(proof(delegator))).rejects.toMatchObject({
      response: { code: 'not_delegated' },
    });
    expect(chain.getPoolMetadata).not.toHaveBeenCalled();
  });

  it('adds no DRep or pool to a stake pool session', async () => {
    chain.getPool.mockResolvedValue({ retirement: [] });
    const session = await service.current(request(await roleToken(pool)));
    expect(session).toMatchObject(pool);
    expect(session).not.toHaveProperty('pool');
    expect(chain.getPoolMetadata).not.toHaveBeenCalled();
    expect(db.query).not.toHaveBeenCalled();
  });

  it('leaves DRep sessions and role checks without the extra reads', async () => {
    staked();
    const drepLogin = await service.login(proof(drep));
    expect(drepLogin.session).not.toHaveProperty('pool');
    await expect(
      service.current(request(drepLogin.token)),
    ).resolves.not.toHaveProperty('drepName');
    const { token } = await service.login(proof(delegator));
    vi.clearAllMocks();
    const checked = await service.require(request(token), 'delegator');
    expect(Object.keys(checked).sort()).toEqual([
      'credential',
      'delegatedTo',
      'expiresAt',
      'role',
    ]);
    expect(chain.getPoolMetadata).not.toHaveBeenCalled();
    expect(db.query).not.toHaveBeenCalled();
  });
});

it('keeps a verified role for two weeks only when the person asked to stay signed in', async () => {
  const hour = await service.login(proof(drep));
  expect(hour.lifetime).toBe(60 * 60);
  const remembered = await service.login({ ...proof(drep), rememberMe: true });
  expect(remembered.lifetime).toBe(14 * 24 * 60 * 60);
  const lasts = Date.parse(remembered.session.expiresAt) - Date.now();
  expect(lasts).toBeGreaterThan(13 * 24 * 60 * 60 * 1000);
  await expect(
    service.require(request(remembered.token), 'drep'),
  ).resolves.toMatchObject(drep);
});

describe('verified roles act independently of the active role', () => {
  const cookies = (entries: [string, string][]) =>
    ({
      headers: { cookie: entries.map(([k, v]) => `${k}=${v}`).join('; ') },
    }) as Request;
  const stakeholder: GovernanceIdentity = {
    role: 'stakeholder',
    credential: delegator.credential,
  };
  const linked = (identity: GovernanceIdentity) =>
    jwt.signAsync(
      { ...identity, networkId: 0, linked: true },
      { audience: '1694-voting-center', expiresIn: 3600 },
    );
  beforeEach(() =>
    chain.getStakeAddressInfo.mockResolvedValue({
      active: true,
      pool_id: poolId,
      drep_id: drepId,
    }),
  );

  it('authorizes a linked DRep while the stakeholder role is active', async () => {
    const drepToken = await linked(drep);
    const stakeToken = await linked(stakeholder);
    const req = cookies([
      [GOVERNANCE_COOKIE, stakeToken],
      [governanceRoleCookie('drep'), drepToken],
      [governanceRoleCookie('stakeholder'), stakeToken],
    ]);
    await expect(service.require(req, 'drep')).resolves.toMatchObject(drep);
    await expect(service.require(req, 'delegator')).resolves.toMatchObject({
      role: 'delegator',
      credential: delegator.credential,
    });
    await expect(service.require(req)).resolves.toMatchObject({
      role: 'delegator',
    });
  });

  it('grants the DRep role from the claim link without any delegation', async () => {
    chain.getStakeAddressInfo.mockResolvedValue({
      active: true,
      pool_id: poolId,
      drep_id: null,
    });
    const stakeToken = await linked(stakeholder);
    const req = cookies([
      [GOVERNANCE_COOKIE, stakeToken],
      [governanceRoleCookie('drep'), await linked(drep)],
      [governanceRoleCookie('stakeholder'), stakeToken],
    ]);
    await expect(service.require(req, 'drep')).resolves.toMatchObject(drep);
    await expect(service.require(req, 'delegator')).rejects.toMatchObject({
      response: { code: 'wrong_governance_role' },
    });
  });

  it('satisfies a delegator requirement from the stakeholder role cookie alone', async () => {
    const req = cookies([
      [governanceRoleCookie('stakeholder'), await roleToken(stakeholder)],
    ]);
    await expect(service.require(req, 'delegator')).resolves.toMatchObject({
      role: 'delegator',
      credential: delegator.credential,
    });
  });

  it('falls back to the active cookie only for the role it holds', async () => {
    const req = cookies([[GOVERNANCE_COOKIE, await roleToken(drep)]]);
    await expect(service.require(req, 'drep')).resolves.toMatchObject(drep);
    await expect(service.require(req, 'delegator')).rejects.toMatchObject({
      response: { code: 'wrong_governance_role' },
    });
  });

  it('refuses a role the browser never proved', async () => {
    const stakeToken = await roleToken(stakeholder);
    const req = cookies([
      [GOVERNANCE_COOKIE, stakeToken],
      [governanceRoleCookie('stakeholder'), stakeToken],
    ]);
    await expect(service.require(req, 'drep')).rejects.toMatchObject({
      response: { code: 'wrong_governance_role' },
    });
  });
});

describe('shared role selection', () => {
  it('maps a named role to the Voting Center role it acts as', () => {
    expect(requestedVotingRole(undefined)).toBeUndefined();
    expect(requestedVotingRole('drep')).toBe('drep');
    expect(requestedVotingRole('stakeholder')).toBe('delegator');
    for (const value of ['keyholder', 'admin', ['drep'], 1])
      expect(() => requestedVotingRole(value)).toThrow(BadRequestException);
  });

  it('lists every verified identity once, active first, and throws when none is valid', async () => {
    chain.getStakeAddressInfo.mockResolvedValue({
      active: true,
      pool_id: poolId,
      drep_id: drepId,
    });
    const stake = await roleToken({
      role: 'stakeholder',
      credential: delegator.credential,
    });
    const req = {
      headers: {
        cookie: [
          `${GOVERNANCE_COOKIE}=${stake}`,
          `${governanceRoleCookie('stakeholder')}=${stake}`,
          `${governanceRoleCookie('drep')}=${await roleToken(drep)}`,
        ].join('; '),
      },
    } as Request;
    await expect(service.verifiedIdentities(req)).resolves.toMatchObject([
      { role: 'delegator', credential: delegator.credential },
      drep,
    ]);
    await expect(
      service.verifiedIdentities({ headers: {} } as Request),
    ).rejects.toMatchObject({
      response: { code: 'governance_sign_in_required' },
    });
  });

  it('lists a delegated stakeholder role with its delegation', async () => {
    chain.getStakeAddressInfo.mockResolvedValue({
      active: true,
      pool_id: poolId,
      drep_id: drepId,
    });
    const stake = await roleToken({
      role: 'stakeholder',
      credential: delegator.credential,
    });
    const req = {
      headers: { cookie: `${governanceRoleCookie('stakeholder')}=${stake}` },
    } as Request;
    await expect(service.roles(req)).resolves.toMatchObject([
      { role: 'stakeholder', delegatedTo: drepId },
    ]);
  });
});
