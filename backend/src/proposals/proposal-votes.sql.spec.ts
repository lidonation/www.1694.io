import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { committeeVotesSql } from './proposal-votes.sql';

const url = process.env.METRICS_TEST_DATABASE_URL;
const members = [
  {
    voter: 'cold1',
    vote: 'yes',
    block_time: new Date(1030 * 1000).toISOString(),
    vote_epoch: 5,
    tx_hash: 'cctx',
    anchor_url: 'ipfs://cc',
    anchor_hash: 'hash',
    replaced: { vote: 'no', epoch: 4 },
  },
  {
    voter: 'cold2',
    vote: null,
    block_time: null,
    vote_epoch: null,
    tx_hash: null,
    anchor_url: null,
    anchor_hash: null,
    replaced: null,
  },
  {
    voter: 'cold3',
    vote: 'no',
    block_time: new Date(1040 * 1000).toISOString(),
    vote_epoch: 5,
    tx_hash: 'cctx3',
    anchor_url: null,
    anchor_hash: null,
    replaced: null,
  },
];

describe.skipIf(!url)('committee vote pages on PostgreSQL', () => {
  let db: DataSource;
  let q: QueryRunner;
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    q = db.createQueryRunner();
    await q.connect();
    await q.query(
      `CREATE TEMP TABLE committee_member_names(network text,cold_credential text,start_epoch integer,end_epoch integer,name text,source text)`,
    );
    await q.query(
      `INSERT INTO committee_member_names VALUES('preview','cold1',1,5,'Member One','curated source'),
        ('preview','cold3',6,9,'Later Term','curated source')`,
    );
  });
  afterAll(async () => {
    await q?.release();
    if (db?.isInitialized) await db.destroy();
  });
  async function list(
    voteFilter: string | null = null,
    search = '',
    sort: 'power' | 'newest' | 'oldest' = 'power',
    limit = 10,
    offset = 0,
  ) {
    const [result] = (await q.query(committeeVotesSql(sort), [
      JSON.stringify(members),
      'preview',
      5,
      voteFilter,
      search,
      limit,
      offset,
    ])) as [{ total: number; items: Array<Record<string, unknown>> }];
    return result;
  }
  it('lists every seated member, a no-vote row, term names, anchors and the replaced vote', async () => {
    const r = await list();
    expect(r.total).toBe(3);
    expect(r.items.map((i) => i.voterId)).toEqual(['cold1', 'cold2', 'cold3']);
    expect(r.items[0]).toMatchObject({
      voterId: 'cold1',
      name: 'Member One',
      vote: 'yes',
      votingPowerLovelace: null,
      isScript: null,
      rationale: { url: 'ipfs://cc', hash: 'hash' },
      replacedVote: { vote: 'no', epoch: 4 },
    });
    expect(r.items[1]).toMatchObject({
      voterId: 'cold2',
      vote: null,
      epoch: null,
    });
    expect(r.items[2]).toMatchObject({ voterId: 'cold3', name: null });
  });
  it('filters by choice and by member ID or term name, then pages', async () => {
    expect((await list('yes')).total).toBe(1);
    expect((await list(null, 'member one')).items).toEqual([
      expect.objectContaining({ voterId: 'cold1' }),
    ]);
    expect((await list(null, 'COLD3')).total).toBe(1);
    expect((await list(null, '%')).total).toBe(0);
    const second = await list(null, '', 'power', 2, 2);
    expect(second.total).toBe(3);
    expect(second.items).toHaveLength(1);
    expect((await list(null, '', 'power', 2, 10)).items).toEqual([]);
  });
  it('orders by vote time with non-voters last, ties by member ID', async () => {
    const ids = async (sort: 'newest' | 'oldest') =>
      (await list(null, '', sort)).items.map((i) => i.voterId);
    expect(await ids('newest')).toEqual(['cold3', 'cold1', 'cold2']);
    expect(await ids('oldest')).toEqual(['cold1', 'cold3', 'cold2']);
  });
});
