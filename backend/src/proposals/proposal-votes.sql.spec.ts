import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { proposalVotesSql } from './proposal-votes.sql';

const url = process.env.METRICS_TEST_DATABASE_URL;
const hex = (n: number) => n.toString(16).padStart(56, '0');
const vote = (overrides: Record<string, unknown>) => ({
  voter_hash: null,
  vote_epoch: 5,
  tx_hash: 'tx',
  anchor_url: null,
  anchor_hash: null,
  power: null,
  power_epoch: 5,
  script: null,
  replaced: null,
  ...overrides,
});
const dreps = Array.from({ length: 12 }, (_, index) => {
  const i = index + 1;
  return vote({
    voter: `drep${String(i).padStart(2, '0')}`,
    voter_hash: hex(i),
    voter_role: 'drep',
    vote: i % 2 === 0 ? 'yes' : 'no',
    block_time: new Date((1000 + i) * 1000).toISOString(),
    tx_hash: `tx${i}`,
    power: String(i * 1_000_000_000_000),
    script: i === 1,
    replaced: i === 12 ? { vote: 'no', epoch: 4 } : null,
  });
});
const pool = vote({
  voter: 'pool1',
  voter_role: 'spo',
  vote: 'abstain',
  block_time: new Date(1020 * 1000).toISOString(),
  power: '20',
  anchor_url: 'ipfs://pool',
  anchor_hash: 'hash',
});
const members = [
  vote({
    voter: 'cold1',
    voter_role: 'constitutional_committee',
    vote: 'yes',
    block_time: new Date(1030 * 1000).toISOString(),
    tx_hash: 'cctx',
    anchor_url: 'ipfs://cc',
    anchor_hash: 'hash',
    power_epoch: null,
    replaced: { vote: 'no', epoch: 4 },
  }),
  vote({
    voter: 'cold2',
    voter_role: null,
    vote: null,
    block_time: null,
    vote_epoch: null,
    tx_hash: null,
    power_epoch: null,
  }),
];

describe.skipIf(!url)('governance action vote pages on PostgreSQL', () => {
  let db: DataSource;
  let q: QueryRunner;
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    q = db.createQueryRunner();
    await q.connect();
    await q.query(`CREATE TEMP TABLE dreps(drep_id text,hex text,metadata jsonb,has_script boolean);
      CREATE TEMP TABLE governance_pool_metadata(pool_id text,name text,ticker text);
      CREATE TEMP TABLE committee_member_names(network text,cold_credential text,start_epoch integer,end_epoch integer,name text,source text);`);
    await q.query(
      `INSERT INTO dreps VALUES('drep_legacy_spelling',$1,'{"json_metadata":{"body":{"givenName":"Lovelace"}}}',true)`,
      ['22' + hex(1)],
    );
    await q.query(
      `INSERT INTO committee_member_names VALUES('preview','cold1',1,5,'Member One','curated source')`,
    );
  });
  afterAll(async () => {
    await q?.release();
    if (db?.isInitialized) await db.destroy();
  });
  async function list(
    body = 'dreps',
    voteFilter: string | null = null,
    search = '',
    sort: 'power' | 'newest' | 'oldest' = 'power',
    limit = 10,
    offset = 0,
    rows: unknown[] = [...dreps, pool],
  ) {
    const [result] = await q.query(proposalVotesSql(sort), [
      JSON.stringify(rows),
      JSON.stringify(members),
      'preview',
      5,
      body,
      voteFilter,
      search,
      limit,
      offset,
    ]);
    return result;
  }
  it('defaults ten rows, exact bigint order, second page and replaced epoch', async () => {
    const r = await list();
    expect(r.total).toBe(12);
    expect(r.items).toHaveLength(10);
    expect(r.items[0]).toMatchObject({
      voterId: 'drep12',
      votingPowerLovelace: '12000000000000',
      powerEpoch: 5,
      powerSource: 'stored_vote',
      replacedVote: { vote: 'no', epoch: 4 },
    });
    expect((await list('dreps', null, '', 'power', 10, 10)).items).toHaveLength(
      2,
    );
    expect((await list('dreps', null, '', 'power', 10, 100)).items).toEqual([]);
  });
  it('filters without changing body counts, and supports five-row cards', async () => {
    const r = await list('dreps', 'no');
    expect(r.total).toBe(6);
    expect(r.counts.dreps).toMatchObject({ yes: 6, no: 6, abstain: 0 });
    expect(r.counts.pools.abstain).toBe(1);
    expect((await list('dreps', null, '', 'power', 5)).items).toHaveLength(5);
  });
  it('names DReps by credential hash whatever ID spelling the directory keeps', async () => {
    expect((await list('dreps', null, 'lovelace')).items[0]).toMatchObject({
      voterId: 'drep01',
      name: 'Lovelace',
      isScript: true,
    });
    expect((await list('pools', null, 'pool1')).items[0]).toMatchObject({
      name: null,
      rationale: { url: 'ipfs://pool', hash: 'hash' },
    });
    expect((await list('dreps', null, '%', 'power')).total).toBe(0);
    expect((await list('dreps', null, '', 'oldest')).items[0].voterId).toBe(
      'drep01',
    );
    expect((await list('dreps', null, '', 'newest')).items[0].voterId).toBe(
      'drep12',
    );
  });
  it('lists every committee member, null power, no-vote row, term name, anchors and replaced vote', async () => {
    const r = await list('committee');
    expect(r.total).toBe(2);
    expect(r.counts.committee).toMatchObject({ yes: 1, didNotVote: 1 });
    expect(r.items[0]).toMatchObject({
      voterId: 'cold1',
      name: 'Member One',
      vote: 'yes',
      votingPowerLovelace: null,
      rationale: { url: 'ipfs://cc', hash: 'hash' },
      replacedVote: { vote: 'no', epoch: 4 },
    });
    expect(r.items[1]).toMatchObject({
      voterId: 'cold2',
      vote: null,
      epoch: null,
      votingPowerLovelace: null,
    });
    expect((await list('committee', 'yes')).total).toBe(1);
  });
  it('returns an empty voted-body page with no raw counts for an action without votes', async () => {
    const r = await list('dreps', null, '', 'power', 10, 0, []);
    expect(r.items).toEqual([]);
    expect(r.total).toBe(0);
    expect(r.counts.dreps).toBeUndefined();
  });
});
