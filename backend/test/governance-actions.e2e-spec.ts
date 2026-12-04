import { afterAll, beforeAll, expect, it, vi } from 'vitest';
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
import type { GovernanceActionsPage } from '../src/governance-actions/governance-actions.types';
import type { GovernanceActionRecord } from '../src/governance-actions/governance-action-record.types';
import type { ProposalDetailInput } from '../src/actions-proposals/proposal-detail.contract';

let app: INestApplication;
let db: DataSource;
const hash = randomBytes(32).toString('hex');
const id = bech32.encode(
  'gov_action',
  bech32.toWords(Buffer.concat([Buffer.from(hash, 'hex'), Buffer.from([0])])),
  120,
);
const title = `Isolated list acceptance ${hash}`;
const fixtureIds = [id];
const http = () => request(app.getHttpServer() as Server);
const getRecord = async (locator = id) =>
  (
    await http()
      .get(`/governance-actions/${encodeURIComponent(locator)}`)
      .expect(200)
  ).body as GovernanceActionRecord;
const seedAction = async ({
  hash = randomBytes(32).toString('hex'),
  index = 0,
  type = 'info_action',
  ratified = null,
  enacted = null,
  expired = null,
  dropped = null,
  expiration = 103,
  description = null,
}: {
  hash?: string;
  index?: number;
  type?: string;
  ratified?: number | null;
  enacted?: number | null;
  expired?: number | null;
  dropped?: number | null;
  expiration?: number;
  description?: object | null;
} = {}) => {
  const id = bech32.encode(
    'gov_action',
    bech32.toWords(
      Buffer.concat([Buffer.from(hash, 'hex'), Buffer.from([index])]),
    ),
    128,
  );
  await db.query(
    `INSERT INTO proposals(id,tx_hash,cert_index,governance_type,submission_epoch,block_time,
    expiration_epoch,ratified_epoch,enacted_epoch,expired_epoch,dropped_epoch,governance_description)
    VALUES($1,$2,$3,$4,90,'2026-01-01T12:00:00Z',$5,$6,$7,$8,$9,$10)`,
    [
      id,
      hash,
      index,
      type,
      expiration,
      ratified,
      enacted,
      expired,
      dropped,
      description,
    ],
  );
  fixtureIds.push(id);
  return id;
};
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(BlockfrostService)
    .useValue({
      getLatestBlock: () => Promise.resolve({ epoch: 100 }),
      getEpochParameters: (epoch: number) =>
        Promise.resolve({ epoch, protocol_major_ver: epoch < 99 ? 9 : 10 }),
    })
    .compile();
  app = module.createNestApplication({ logger: ['error'] });
  await app.init();
  db = module.get(DataSource);
  await db.query(
    `INSERT INTO proposals(id,tx_hash,cert_index,governance_type,submission_epoch,block_time,expiration_epoch,withdrawal_total_lovelace)
    VALUES($1,$2,0,'treasury_withdrawals',99,'2026-01-01T12:00:00Z',103,9007199254740993)`,
    [id, hash],
  );
  await db.query(
    `INSERT INTO proposal_metadata(proposal_id,version,json_metadata,anchor_check) VALUES($1,'v1',$2::jsonb,'match')`,
    [id, JSON.stringify({ body: { title } })],
  );
}, 60_000);
afterAll(async () => {
  if (db?.isInitialized)
    await db.query('DELETE FROM proposals WHERE id=ANY($1::text[])', [
      fixtureIds,
    ]);
  await app?.close();
});
it('serves the real registered list route against migrated tables without changing the legacy search', async () => {
  const result = await http()
    .get('/governance-actions')
    .query({
      q: title,
      type: 'treasury-withdrawal',
      status: 'voting',
      sort: 'withdrawal',
    })
    .expect(200);
  const page = result.body as GovernanceActionsPage;
  expect(page).toMatchObject({
    totalItems: 1,
    currentPage: 1,
    itemsPerPage: 10,
    totalPages: 1,
    chainEpoch: 100,
  });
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
  const legacy = await http()
    .get('/proposals')
    .query({ query: hash })
    .expect(200);
  expect(legacy.body).toEqual(
    expect.arrayContaining([expect.objectContaining({ id })]),
  );
  await http().get('/proposals?query=').expect(200);
  const legacyDetail = await http().get(`/proposals/${id}`).expect(200);
  expect(legacyDetail.body).not.toHaveProperty('committeeDidNotVote');
});

it('resolves the canonical ID, base hash and encoded index without treating unknown hashes as failures', async () => {
  const another = await seedAction({ hash, index: 7 });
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
  await db.query(
    `INSERT INTO governance_epochs SELECT e, '2026-01-01Z'::timestamptz + (e-90)*interval '1 day', '2026-01-02Z'::timestamptz + (e-90)*interval '1 day' FROM generate_series(90,103) e`,
  );
  await db.query(
    `INSERT INTO cardano_sync_completion VALUES ('proposals-sync:all',97,'2026-01-08T12:00:00Z')`,
  );
  try {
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
    const ratified = await getRecord(await seedAction({ ratified: 99 }));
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
      await seedAction({ ratified: 99, enacted: 100 }),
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
      await seedAction({ expiration: 96, expired: 97 }),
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
    const elapsed = await getRecord(await seedAction({ expiration: 99 }));
    expect(elapsed).toMatchObject({
      status: 'expired',
      lifecycle: {
        votingCloses: { epoch: 99, date: '2026-01-11T00:00:00.000Z' },
        expiry: { epoch: 99, date: '2026-01-11T00:00:00.000Z' },
      },
    });
    const dropped = await getRecord(await seedAction({ dropped: 101 }));
    expect(dropped).toMatchObject({
      status: 'dropped',
      lifecycle: {
        votingCloses: null,
        drop: { epoch: 101, date: '2026-01-12T00:00:00.000Z' },
        expiry: null,
      },
    });
    const missingDate = await getRecord(await seedAction({ ratified: 103 }));
    expect(missingDate.lifecycle.expectedEnactment).toEqual({
      epoch: 104,
      date: null,
    });
    const page = (
      await http().get('/governance-actions').query({ q: title }).expect(200)
    ).body as GovernanceActionsPage;
    expect(voting.stale).toBe(page.stale);
  } finally {
    await db.query(`DELETE FROM governance_epochs WHERE epoch_no BETWEEN 90 AND 103;
      DELETE FROM cardano_sync_completion WHERE scope='proposals-sync:all'`);
  }
});

it('uses the canonical tally for info, bootstrap, security-relevant parameters and seated participation', async () => {
  const info = await getRecord(await seedAction());
  expect(
    info.votes.cast.find((b) => b.body === 'committee')?.didNotVote,
  ).toBeNull();
  expect(info.votes.tallies.length).toBeGreaterThan(0);
  expect(info.votes.tallies.every((body) => body.threshold === null)).toBe(
    true,
  );
  const bootstrap = await getRecord(
    await seedAction({
      ratified: 98,
      type: 'parameter_change',
      description: { min_fee_a: 1 },
    }),
  );
  expect(bootstrap.votes).toMatchObject({
    securityRelevant: true,
    bootstrapPhase: true,
    tallyState: 'final',
    votingBodies: ['drep', 'spo', 'committee'],
  });

  vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
  const action = await seedAction({
    type: 'treasury_withdrawals',
    ratified: 98,
  });
  try {
    await db.query(`INSERT INTO committee_epoch_states(network,epoch_no,source,complete,expected_member_count,confidence,threshold_numerator,threshold_denominator)
      VALUES ('preview',98,'fixture',true,2,'normal',1,2);
      INSERT INTO committee_epoch_members VALUES
      ('preview',98,'cold-a','new',ARRAY['old','new'],100,false),('preview',98,'cold-b','other',ARRAY['other'],100,false);`);
    await db.query(
      `INSERT INTO proposal_votes(proposal_id,tx_hash,cert_index,voter_role,voter,vote) VALUES
      ($1,repeat('e',64),0,'constitutional_committee','old','yes'),
      ($1,repeat('f',64),0,'constitutional_committee','inactive','no')`,
      [action],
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
    await db.query(
      `DELETE FROM committee_epoch_states WHERE network='preview' AND epoch_no=98`,
    );
  }
});

it('uses curated reverse links for carried proposals and mandate awards, and preserves treasury provenance', async () => {
  const action = await seedAction({
    hash: '8ad3d454f3496a35cb0d07b0fd32f687f66338b7d60e787fc0a22939e5d8833e',
    type: 'treasury_withdrawals',
    ratified: 97,
    enacted: 98,
  });
  await db.query(
    `UPDATE proposals SET facts_version=1,withdrawal_total_lovelace=9007199254740993,
    deposit_lovelace=100000000000,return_stake_address='stake_return' WHERE id=$1`,
    [action],
  );
  await db.query(
    `INSERT INTO proposal_withdrawals VALUES ($1,'stake_script',9007199254740993,true)`,
    [action],
  );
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
    await seedAction({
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

it('does not translate a failed index lookup into an unknown action', async () => {
  const query = vi
    .spyOn(db, 'query')
    .mockRejectedValueOnce(new Error('Index read failed'));
  try {
    await http().get(`/governance-actions/${id}`).expect(500);
  } finally {
    query.mockRestore();
  }
});

it.each(['match', 'mismatch', 'unreachable'] as const)(
  'returns the %s anchor state but never raw error, or untrusted text',
  async (state) => {
    const action = await seedAction();
    await db.query(
      `INSERT INTO proposal_metadata(proposal_id,version,url,hash,json_metadata,error,anchor_check)
    VALUES($1,'v1','ipfs://anchor','recorded-hash',$2,$3,$4)`,
      [
        action,
        {
          body: {
            title: 'Anchor title',
            abstract: { '@value': 'Published abstract' },
            motivation: 'Complete published motivation',
            rationale: { '@value': 'Complete published rationale' },
          },
        },
        state === 'match' ? null : { message: 'not for the client' },
        state,
      ],
    );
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
    expect(JSON.stringify(record)).not.toContain('not for the client');
  },
);

it('#500 names the explicitly tied entity, never the wallet-link projection of a different entity', async () => {
  const actionId = await seedAction();
  const tx = Buffer.from(bech32.fromWords(bech32.decode(actionId, 128).words))
    .subarray(0, 32)
    .toString('hex');
  const ref = `${tx}#0`;
  expect((await getRecord(actionId)).identity.entity).toBeNull();
  try {
    await db.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
      VALUES('ent_amaru','preview',$1,'public_record','2026-11-19','Fixture')`,
      [ref],
    );
    expect((await getRecord(actionId)).identity.entity).toBeNull();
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
    expect((await getRecord(actionId)).identity.entity).toEqual(expected);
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
    expect((await getRecord(actionId)).identity.entity).toBeNull();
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
