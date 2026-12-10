import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import type { Server } from 'node:http';
import { randomBytes } from 'node:crypto';
import { bech32 } from 'bech32';
import request from 'supertest';
import { createRequire } from 'node:module';
// Match TypeORM's require-based entity globs, rather than loading duplicate Vite classes.
const require = createRequire(__filename);
const { AppModule } =
  require('../src/app.module') as typeof import('../src/app.module');
const { BlockfrostService } =
  require('../src/blockfrost/blockfrost.service') as typeof import('../src/blockfrost/blockfrost.service');
const { GatewayActions } =
  require('../src/governance/gateway-actions') as typeof import('../src/governance/gateway-actions');
import type {
  ActionAnchor,
  ActionSnapshot,
  ActionWithdrawal,
  GatewayAction,
  ProposalBrowsePage,
  ProposalBrowseQuery,
} from '../src/governance/gateway-actions';
import type { GatewayCommittee } from '../src/governance/committee-gateway';
import type { GovernanceActionsPage } from '../src/governance-actions/governance-actions.types';
import type { GovernanceActionRecord } from '../src/governance-actions/governance-action-record.types';
import type { ProposalDetailInput } from '../src/actions-proposals/proposal-detail.contract';
import { idReads } from './gateway-actions.fake';

const actionId = (hash: string, index: number) =>
  bech32.encode(
    'gov_action',
    bech32.toWords(
      Buffer.concat([Buffer.from(hash, 'hex'), Buffer.from([index])]),
    ),
    128,
  );
const day = (epoch: number) =>
  new Date(Date.UTC(2026, 0, 1 + epoch - 90)).toISOString();

/** The ledger as the gateway serves it: actions, their anchors, withdrawals and the indexed point. */
const ledger = {
  actions: new Map<string, GatewayAction>(),
  anchors: new Map<string, ActionAnchor>(),
  withdrawals: new Map<string, ActionWithdrawal[]>(),
  descriptions: new Map<string, unknown>(),
  updatedAt: '2026-01-08T12:00:00.000Z',
  epoch: 97,
};
const committees = new Map<number, GatewayCommittee>();
const snapshot = (): Promise<ActionSnapshot> =>
  Promise.resolve({
    actions: [...ledger.actions.values()],
    byRef: new Map(ledger.actions),
    updatedAt: ledger.updatedAt,
    epoch: ledger.epoch,
  });
const gateway = {
  snapshot,
  ...idReads(snapshot),
  browseProposals:
    vi.fn<(query: ProposalBrowseQuery) => Promise<ProposalBrowsePage>>(),
  anchor: (a: GatewayAction) =>
    Promise.resolve(
      ledger.anchors.get(a.id) ?? { state: null, document: null },
    ),
  knownAnchor: (a: GatewayAction) =>
    Promise.resolve(
      ledger.anchors.get(a.id) ?? { state: null, document: null },
    ),
  withdrawals: (a: GatewayAction) =>
    Promise.resolve(ledger.withdrawals.get(a.id) ?? []),
  description: (a: GatewayAction) =>
    Promise.resolve(ledger.descriptions.get(a.id) ?? null),
  epochBounds: (epochs: number[]) =>
    Promise.resolve(
      new Map(
        epochs
          .filter((e) => e >= 90 && e <= 103)
          .map((e) => [e, { start: day(e), end: day(e + 1) }]),
      ),
    ),
  warm: () => Promise.resolve(),
};

let app: INestApplication;
let db: DataSource;
const hash = randomBytes(32).toString('hex');
const id = actionId(hash, 0);
const title = `Isolated list acceptance ${hash}`;
const tallied: string[] = [];
const http = () => request(app.getHttpServer() as Server);
const getRecord = async (locator = id) =>
  (
    await http()
      .get(`/governance-actions/${encodeURIComponent(locator)}`)
      .expect(200)
  ).body as GovernanceActionRecord;
const seedAction = ({
  hash = randomBytes(32).toString('hex'),
  index = 0,
  ...fields
}: Partial<GatewayAction> & { hash?: string; index?: number } = {}) => {
  const action: GatewayAction = {
    id: actionId(hash, index),
    tx_hash: hash,
    cert_index: index,
    governance_type: 'info_action',
    status: null,
    deposit: null,
    return_address: null,
    submitted_epoch: 90,
    submitted_at: '2026-01-01T12:00:00Z',
    expiration: 103,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    anchor_url: null,
    anchor_hash: null,
    ...fields,
  };
  ledger.actions.set(`${hash}#${index}`, action);
  return action.id;
};
/** The tally still reads `proposals`/`proposal_votes` in this slice. */
const seedTallied = async (
  fields: Parameters<typeof seedAction>[0] = {},
  description: object | null = null,
) => {
  const seeded = seedAction(fields);
  const [a] = [...ledger.actions.values()].filter((x) => x.id === seeded);
  ledger.descriptions.set(seeded, description);
  await db.query(
    `INSERT INTO proposals(id,tx_hash,cert_index,governance_type,submission_epoch,block_time,
    expiration_epoch,ratified_epoch,enacted_epoch,expired_epoch,dropped_epoch,governance_description)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      a.id,
      a.tx_hash,
      a.cert_index,
      a.governance_type,
      a.submitted_epoch,
      a.submitted_at,
      a.expiration,
      a.ratified_epoch,
      a.enacted_epoch,
      a.expired_epoch,
      a.dropped_epoch,
      description,
    ],
  );
  tallied.push(seeded);
  return seeded;
};
const hotKey = (byte: number) => {
  const hash = Buffer.alloc(28, byte);
  return {
    id: bech32.encode(
      'cc_hot',
      bech32.toWords(Buffer.concat([Buffer.from([0x02]), hash])),
      128,
    ),
    hex: hash.toString('hex'),
  };
};

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(BlockfrostService)
    .useValue({
      getLatestBlock: () => Promise.resolve({ epoch: 100 }),
      getEpochParameters: (epoch: number) =>
        Promise.resolve({ epoch, protocol_major_ver: epoch < 99 ? 9 : 10 }),
      readGatewayGovernance: (path: string, query?: { epoch: number }) => {
        if (path === 'tip')
          return Promise.resolve({
            epoch: 100,
            data: { network: process.env.CARDANO_NETWORK },
          });
        const committee =
          path === 'committee' ? committees.get(query?.epoch ?? -1) : null;
        return committee
          ? Promise.resolve({ epoch: 100, data: committee })
          : Promise.reject(new Error(`No fixture for ${path}`));
      },
    })
    .overrideProvider(GatewayActions)
    .useValue(gateway)
    .compile();
  app = module.createNestApplication({ logger: ['error'] });
  await app.init();
  db = module.get(DataSource);
  seedAction({
    hash,
    governance_type: 'treasury_withdrawals',
    submitted_epoch: 99,
    anchor_url: 'ipfs://list',
    anchor_hash: 'list-hash',
  });
  ledger.anchors.set(id, { state: 'match', document: { body: { title } } });
  ledger.withdrawals.set(id, [
    {
      address: 'stake_list',
      amountLovelace: '9007199254740993',
      isScript: false,
    },
  ]);
}, 60_000);
beforeEach(() => {
  ledger.updatedAt = '2026-01-08T12:00:00.000Z';
  ledger.epoch = 97;
});
afterAll(async () => {
  if (db?.isInitialized) {
    await db.query(
      'DELETE FROM proposal_votes WHERE proposal_id=ANY($1::text[])',
      [tallied],
    );
    await db.query('DELETE FROM proposals WHERE id=ANY($1::text[])', [tallied]);
  }
  await app?.close();
});

it('passes browse filters to the gateway and returns its page and total', async () => {
  const row = ledger.actions.get(`${hash}#0`);
  if (!row) throw new Error('Missing browse fixture');
  gateway.browseProposals.mockResolvedValueOnce({
    rows: [
      { ...row, status: 'voting_open', submitted_at: '2026-01-01T12:00:00Z' },
    ],
    total: 14,
    epoch: 97,
    updatedAt: ledger.updatedAt,
  });
  const response = await http()
    .get('/governance-actions')
    .query({
      page: 5,
      pageSize: 1,
      type: 'treasury-withdrawal',
      status: 'voting',
      sort: 'withdrawal',
    })
    .expect(200);
  expect(response.body as GovernanceActionsPage).toMatchObject({
    currentPage: 5,
    totalItems: 14,
    totalPages: 14,
    data: [
      {
        id,
        title,
        status: 'voting',
        withdrawalTotalLovelace: '9007199254740993',
      },
    ],
  });
  expect(gateway.browseProposals).toHaveBeenCalledExactlyOnceWith({
    page: 5,
    limit: 1,
    type: 'treasury_withdrawals',
    status: 'voting_open',
    sort: 'withdrawal',
  });
});

it('serves the real registered list route from the gateway without changing the legacy search', async () => {
  const smaller = seedAction({
    governance_type: 'treasury_withdrawals',
    submitted_epoch: 98,
    submitted_at: '2025-12-31T12:00:00Z',
    anchor_url: 'ipfs://smaller',
    anchor_hash: 'smaller-hash',
  });
  ledger.anchors.set(smaller, {
    state: 'match',
    document: { body: { title: `${title} smaller` } },
  });
  ledger.withdrawals.set(smaller, [
    { address: 'stake_small', amountLovelace: '5', isScript: false },
  ]);
  const list = async (query: Record<string, string | number>) =>
    (await http().get('/governance-actions').query(query).expect(200))
      .body as GovernanceActionsPage;

  const page = await list({
    q: title,
    type: 'treasury-withdrawal',
    status: 'voting',
    sort: 'withdrawal',
  });
  expect(page).toMatchObject({
    totalItems: 2,
    currentPage: 1,
    itemsPerPage: 10,
    totalPages: 1,
    updatedAt: '2026-01-08T12:00:00.000Z',
    epoch: 97,
    chainEpoch: 100,
    stale: true,
  });
  expect(page.data.map((row) => row.id)).toEqual([id, smaller]);
  expect(page.data[0]).toMatchObject({
    id,
    txHash: hash,
    certIndex: 0,
    title,
    type: 'treasury-withdrawal',
    status: 'voting',
    statusEpoch: 103,
    submissionEpoch: 99,
    submissionDate: '2026-01-01T12:00:00.000Z',
    withdrawalTotalLovelace: '9007199254740993',
    group: null,
    cycle: null,
    isMandate: null,
  });
  const second = await list({ q: title, sort: 'oldest', pageSize: 1, page: 2 });
  expect(second).toMatchObject({ totalItems: 2, totalPages: 2 });
  expect(second.data.map((row) => row.id)).toEqual([id]);
  expect((await list({ q: title, status: 'enacted' })).totalItems).toBe(0);
  expect((await list({ q: title, type: 'info' })).totalItems).toBe(0);
  for (const [key, a] of ledger.actions)
    if (a.id === smaller) ledger.actions.delete(key);

  const legacy = await http()
    .get('/proposals')
    .query({ query: hash })
    .expect(200);
  expect(legacy.body).toEqual([
    expect.objectContaining({ id, txHash: hash, title }),
  ]);
  await http().get('/proposals?query=').expect(200);
  const legacyDetail = await http().get(`/proposals/${id}`).expect(200);
  expect(legacyDetail.body).toMatchObject({
    id,
    title,
    withdrawalTotalLovelace: '9007199254740993',
  });
  expect(legacyDetail.body).not.toHaveProperty('committeeDidNotVote');
  await http().get(`/proposals/${hash}%231`).expect(404);
});

it('resolves the canonical ID, base hash and encoded index without treating unknown hashes as failures', async () => {
  const another = seedAction({ hash, index: 7 });
  for (const locator of [id, hash, `${hash}#0`])
    expect(await getRecord(locator)).toMatchObject({
      id,
      title,
      identity: { txHash: hash, certIndex: 0, entity: null },
    });
  expect(await getRecord(`${hash}#7`)).toMatchObject({
    id: another,
    identity: { certIndex: 7 },
  });
  for (const locator of [`${hash}#8`, `${hash}#256`, 'unknown'])
    await http()
      .get(`/governance-actions/${encodeURIComponent(locator)}`)
      .expect(404);
});

it('reports observed steps independently from predictions and matches list freshness', async () => {
  const voting = await getRecord();
  expect(voting).toMatchObject({
    status: 'voting',
    updatedAt: '2026-01-08T12:00:00.000Z',
    epoch: 97,
    chainEpoch: 100,
    stale: true,
    lifecycle: {
      submission: { epoch: 99, date: '2026-01-01T12:00:00.000Z' },
      votingDeadline: {
        epoch: 103,
        date: '2026-01-15T00:00:00.000Z',
        epochsLeft: 4,
      },
      votingCloses: null,
      ratification: null,
      enactment: null,
      expiry: null,
      drop: null,
      expectedEnactment: null,
    },
  });
  const ratified = await getRecord(seedAction({ ratified_epoch: 99 }));
  expect(ratified).toMatchObject({
    status: 'ratified',
    lifecycle: {
      votingCloses: { epoch: 99, date: '2026-01-10T00:00:00.000Z' },
      ratification: { epoch: 99, date: '2026-01-10T00:00:00.000Z' },
      expectedEnactment: { epoch: 100, date: '2026-01-11T00:00:00.000Z' },
      enactment: null,
      votingDeadline: null,
    },
  });
  const enacted = await getRecord(
    seedAction({ ratified_epoch: 99, enacted_epoch: 100 }),
  );
  expect(enacted).toMatchObject({
    status: 'enacted',
    lifecycle: {
      votingCloses: { epoch: 99 },
      ratification: { epoch: 99 },
      enactment: { epoch: 100, date: '2026-01-11T00:00:00.000Z' },
      expectedEnactment: null,
    },
  });
  const expired = await getRecord(
    seedAction({ expiration: 96, expired_epoch: 97 }),
  );
  expect(expired).toMatchObject({
    status: 'expired',
    lifecycle: {
      votingCloses: { epoch: 96, date: '2026-01-08T00:00:00.000Z' },
      expiry: { epoch: 97, date: '2026-01-08T00:00:00.000Z' },
      ratification: null,
      enactment: null,
    },
  });
  const elapsed = await getRecord(seedAction({ expiration: 99 }));
  expect(elapsed).toMatchObject({
    status: 'expired',
    lifecycle: {
      votingCloses: { epoch: 99, date: '2026-01-11T00:00:00.000Z' },
      expiry: { epoch: 99, date: '2026-01-11T00:00:00.000Z' },
    },
  });
  const dropped = await getRecord(seedAction({ dropped_epoch: 101 }));
  expect(dropped).toMatchObject({
    status: 'dropped',
    lifecycle: {
      votingCloses: null,
      drop: { epoch: 101, date: '2026-01-12T00:00:00.000Z' },
      expiry: null,
    },
  });
  const missingDate = await getRecord(seedAction({ ratified_epoch: 103 }));
  expect(missingDate.lifecycle.expectedEnactment).toEqual({
    epoch: 104,
    date: null,
  });
  const page = (
    await http().get('/governance-actions').query({ q: title }).expect(200)
  ).body as GovernanceActionsPage;
  expect(voting.stale).toBe(page.stale);

  ledger.updatedAt = '2026-01-10T12:00:00.000Z';
  ledger.epoch = 99;
  const fresh = await getRecord();
  expect(fresh).toMatchObject({
    updatedAt: '2026-01-10T12:00:00.000Z',
    epoch: 99,
    stale: false,
  });
  const freshPage = (
    await http().get('/governance-actions').query({ q: title }).expect(200)
  ).body as GovernanceActionsPage;
  expect(freshPage).toMatchObject({
    updatedAt: fresh.updatedAt,
    epoch: 99,
    stale: false,
  });
});

it('uses the canonical tally for info, bootstrap, security-relevant parameters and seated participation', async () => {
  const untallied = await getRecord(seedAction());
  expect(untallied.votes).toMatchObject({
    tallyState: 'unknown',
    tallies: [],
    cast: [],
  });
  const info = await getRecord(await seedTallied());
  expect(
    info.votes.cast.find((b) => b.body === 'committee')?.didNotVote,
  ).toBeNull();
  expect(info.votes.tallies.length).toBeGreaterThan(0);
  expect(info.votes.tallies.every((body) => body.threshold === null)).toBe(
    true,
  );
  const bootstrap = await getRecord(
    await seedTallied(
      { ratified_epoch: 98, governance_type: 'parameter_change' },
      { min_fee_a: 1 },
    ),
  );
  expect(bootstrap.votes).toMatchObject({
    securityRelevant: true,
    bootstrapPhase: true,
    tallyState: 'final',
    votingBodies: ['drep', 'spo', 'committee'],
  });

  vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', process.env.CARDANO_NETWORK);
  vi.stubEnv('COMMITTEE_EPOCH_SEMANTICS', 'closing_epoch');
  const [seated, absent] = [hotKey(0xa1), hotKey(0xb2)];
  committees.set(98, {
    epoch: 98,
    no_confidence: false,
    quorum: { numerator: '1', denominator: '2' },
    proposal_id: null,
    members: [seated, absent].map((hot, i) => ({
      cold_id: `cold-${i}`,
      cold_has_script: false,
      status: 'authorized',
      expiration_epoch: 200,
      hot_id: hot.id,
      hot_has_script: false,
    })),
  });
  const action = await seedTallied({
    governance_type: 'treasury_withdrawals',
    ratified_epoch: 98,
  });
  try {
    await db.query(
      `INSERT INTO proposal_votes(proposal_id,tx_hash,cert_index,voter_role,voter,vote) VALUES
      ($1,repeat('e',64),0,'constitutional_committee',$2,'yes'),
      ($1,repeat('f',64),0,'constitutional_committee','inactive','no')`,
      [action, seated.hex],
    );
    const record = await getRecord(action);
    expect(record.votes.cast.find((b) => b.body === 'committee')).toEqual({
      body: 'committee',
      yes: 1,
      no: 0,
      abstain: 0,
      didNotVote: 1,
    });
  } finally {
    vi.unstubAllEnvs();
  }
});

it('uses curated reverse links for carried proposals and mandate awards, and preserves treasury provenance', async () => {
  const action = seedAction({
    hash: '8ad3d454f3496a35cb0d07b0fd32f687f66338b7d60e787fc0a22939e5d8833e',
    governance_type: 'treasury_withdrawals',
    ratified_epoch: 97,
    enacted_epoch: 98,
    deposit: '100000000000',
    return_address: 'stake_return',
  });
  ledger.withdrawals.set(action, [
    {
      address: 'stake_script',
      amountLovelace: '9007199254740993',
      isScript: true,
    },
  ]);
  const carried = await getRecord(action);
  expect(carried).toMatchObject({
    origin: {
      kind: 'linked',
      proposals: [
        {
          id: '8ad3d454f3496a35cb0d07b0fd32f687f66338b7d60e787fc0a22939e5d8833e#0',
          group: { slug: 'intersect' },
          cycle: { label: '2025 Cardano Budget' },
          decision: { mechanism: { kind: 'drep-poll' } },
        },
      ],
      mandates: [],
    },
    treasury: {
      withdrawalsAvailability: 'measured',
      withdrawals: [
        {
          address: 'stake_script',
          amountLovelace: '9007199254740993',
          isScript: true,
        },
      ],
      awarded: { availability: 'measured', amountLovelace: '9007199254740993' },
      distributed: { availability: 'measured', value: 1823371, unit: 'ADA' },
      returned: { availability: 'not attributable', scope: 'cycle' },
      distribution: { mode: 'ada', matched: true },
    },
    identity: {
      depositLovelace: '100000000000',
      depositState: 'released',
      depositReturnAddress: 'stake_return',
    },
  });
  expect(carried.votes).not.toHaveProperty('decision');
  const runner = db.createQueryRunner();
  await runner.startTransaction();
  try {
    await runner.query(`INSERT INTO budget_cycle_close(id,group_slug,cycle_slug,close_txid,captured_at,epoch,source,powers)
      VALUES ('fixture-close','intersect','2025-cardano-budget',0,'2026-01-02T12:00:00Z',100,'fixture','[]');
      INSERT INTO budget_cycle_snapshot VALUES ('fixture-close');`);
    await runner.query(
      `INSERT INTO budget_poll_result VALUES ('fixture-poll',$1,'fixture-close',$2)`,
      [
        carried.origin.proposals[0].id,
        {
          yes: { sharePercent: '71.2' },
          no: { sharePercent: '28.8' },
          responders: [{ id: 'private-test-response', withdrawn: true }],
        },
      ],
    );
    const query = vi
      .spyOn(db, 'query')
      .mockImplementation((sql, params) => runner.query(sql, params));
    try {
      const decision = (await getRecord(action)).origin.proposals[0].decision;
      expect(JSON.stringify(decision)).not.toContain('private-test-response');
      expect(decision.finalTally).toEqual({
        yesSharePercent: '71.2',
        noSharePercent: '28.8',
        capturedAt: '2026-01-02T12:00:00.000Z',
      });
    } finally {
      query.mockRestore();
    }
  } finally {
    await runner.rollbackTransaction();
    await runner.release();
  }
  const mandate = await getRecord(
    seedAction({
      hash: 'e14de8d9dc4f4ddf3fe9250a8a926e20f10e99b86bd0610b77d7a054981591ee',
    }),
  );
  expect(mandate).toMatchObject({
    isMandate: true,
    origin: {
      kind: 'linked',
      proposals: [],
      mandates: [
        {
          group: { slug: 'intersect' },
          cycle: { label: '2025 Cardano Budget' },
          fundedProposalCount: 37,
        },
      ],
    },
    treasury: null,
  });
  expect(mandate.origin.mandates[0].fundedProposals).toHaveLength(4);

  const cycle = ['intersect', '2025-cardano-budget'];
  const [snapshot] = await db.query<
    Array<{
      list: {
        rows: Array<{ id: string; detail: ProposalDetailInput }>;
      };
    }>
  >(
    `SELECT record->'proposalList' AS list FROM funding_cycles WHERE group_slug=$1 AND slug=$2`,
    cycle,
  );
  const changed = structuredClone(snapshot.list);
  const detail = changed.rows[0].detail;
  const [source] = detail.sources;
  detail.returned = {
    availability: 'measured',
    unit: 'ADA',
    value: 0,
    source,
    mark: 'verified',
    scanned: 'Seeded chain scan covering all withdrawal recipients',
    note: 'No donations found',
  };
  delete detail.adaParts;
  detail.contracts = [
    {
      ...detail.contracts[0],
      currency: 'USDM',
      milestones: [
        { id: 'paid', amount: '15.20', state: 'paid' },
        { id: 'pending', amount: '16.50', state: 'scheduled' },
      ],
    },
  ];
  const save = (list: object) =>
    db.query(
      `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList}',$3::jsonb) WHERE group_slug=$1 AND slug=$2`,
      [...cycle, list],
    );
  await save(changed);
  try {
    expect((await getRecord(action)).treasury).toMatchObject({
      distributed: { availability: 'not published' },
      returned: {
        availability: 'measured',
        value: 0,
        scanned: 'Seeded chain scan covering all withdrawal recipients',
      },
      distribution: {
        mode: 'milestones',
        availability: 'measured',
        completed: 1,
        total: 2,
      },
    });
    changed.rows.push({ ...changed.rows[0], id: 'second-fixture-proposal' });
    await save(changed);
    const shared = await getRecord(action);
    expect(shared.origin.proposals).toHaveLength(2);
    expect(shared.treasury).toMatchObject({
      distributed: { availability: 'not published' },
      returned: { availability: 'not published' },
      distribution: null,
    });
  } finally {
    await save(snapshot.list);
  }
  expect(await getRecord()).toMatchObject({
    isMandate: false,
    origin: { kind: 'none', proposals: [], mandates: [] },
    treasury: {
      awarded: { availability: 'measured', amountLovelace: '0' },
      distributed: null,
      returned: null,
      distribution: null,
    },
  });
});

it('does not translate a failed gateway lookup into an unknown action', async () => {
  const find = vi
    .spyOn(gateway, 'findWithPoint')
    .mockRejectedValueOnce(new Error('Gateway read failed'));
  try {
    await http().get(`/governance-actions/${id}`).expect(500);
  } finally {
    find.mockRestore();
  }
});

it.each(['match', 'mismatch', 'unreachable'] as const)(
  'returns the %s anchor state but never untrusted text',
  async (state) => {
    const action = seedAction({
      anchor_url: 'ipfs://anchor',
      anchor_hash: 'recorded-hash',
    });
    // A non-matching document is served to prove the record never trusts it.
    ledger.anchors.set(action, {
      state,
      document: {
        body: {
          title: 'Anchor title',
          abstract: { '@value': 'Published abstract' },
          motivation: 'Complete published motivation',
          rationale: { '@value': 'Complete published rationale' },
        },
      },
    });
    const record = await getRecord(action);
    expect(record).toMatchObject({
      title: state === 'match' ? 'Anchor title' : null,
      anchor: {
        url: 'ipfs://anchor',
        hash: 'recorded-hash',
        state,
        abstract: state === 'match' ? 'Published abstract' : null,
        motivation: state === 'match' ? 'Complete published motivation' : null,
        rationale: state === 'match' ? 'Complete published rationale' : null,
      },
    });
    if (state !== 'match')
      expect(JSON.stringify(record)).not.toContain('Anchor title');
  },
);

it('#500 names the explicitly tied entity, never the wallet-link projection of a different entity', async () => {
  const tx = randomBytes(32).toString('hex');
  const tiedAction = seedAction({ hash: tx });
  const ref = `${tx}#0`;
  expect((await getRecord(tiedAction)).identity.entity).toBeNull();
  try {
    await db.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
      VALUES('ent_amaru','preview',$1,'public_record','2026-11-19','Fixture')`,
      [ref],
    );
    expect((await getRecord(tiedAction)).identity.entity).toBeNull();
    await db.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
      VALUES('ent_intersect','mainnet',$1,'action_metadata','2026-12-04','Fixture')`,
      [ref],
    );
    const expected = {
      slug: 'intersect',
      name: 'Intersect',
      status: 'unclaimed',
      logo: expect.objectContaining({ permission: expect.any(String) }),
      tie: { basis: 'action_metadata', recordedOn: '2026-12-04' },
    };
    expect((await getRecord(tiedAction)).identity.entity).toEqual(expected);
    // #496's only wallet-link fact is this projection; #516 owns proof/link persistence.
    await db.query(
      "UPDATE entities SET approved_claim_count=1,active_wallet_link_count=1 WHERE id='ent_amaru'",
    );
    expect((await getRecord(ref)).identity.entity).toEqual(expected);
    expect((await getRecord(tx)).identity.entity).toEqual(expected);
    await db.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
      VALUES('ent_amaru','mainnet',$1,'public_record','2026-11-19','Fixture')`,
      [ref],
    );
    expect((await getRecord(tiedAction)).identity.entity).toBeNull();
  } finally {
    await db.query(
      'DELETE FROM entity_governance_actions WHERE action_ref=$1',
      [ref],
    );
    await db.query(
      "UPDATE entities SET approved_claim_count=0,active_wallet_link_count=0 WHERE id='ent_amaru'",
    );
  }
});
