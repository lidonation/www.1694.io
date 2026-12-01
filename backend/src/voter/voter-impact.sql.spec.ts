import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import {
  buildImpactPeriods,
  IMPACT_VOTES_SQL,
  mapImpactVote,
  type ImpactEvent,
  type ImpactQueryResult,
} from './voter-impact';
const url = process.env.METRICS_TEST_DATABASE_URL;
interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Index Name'?: string;
  'Index Cond'?: string;
  Plans?: PlanNode[];
}
describe.skipIf(!url)('voter impact on PostgreSQL', () => {
  let db: DataSource;
  let runner: QueryRunner;
  const run = (sql: string, params: unknown[]): Promise<ImpactQueryResult[]> =>
    runner.query(sql, params) as Promise<ImpactQueryResult[]>;
  const events: ImpactEvent[] = [
    {
      id: '1',
      drep_id: 'A',
      drep_name: 'Alice',
      chain_id: null,
      event_type: 'delegation',
      timestamp: '2026-01-10',
      epoch: 10,
      slot: '100',
      tx_hash: 'start-A',
    },
    {
      id: '2',
      drep_id: 'B',
      drep_name: 'Bob',
      chain_id: null,
      event_type: 'delegation',
      timestamp: '2026-01-12',
      epoch: 10,
      slot: '200',
      tx_hash: 'start-B',
    },
  ];
  const periods = () =>
    buildImpactPeriods(events, {
      kind: 'drep',
      drep_id: 'B',
      source: 'blockfrost',
    });
  const query = async (
    filter: string | null = null,
    size = 100,
    offset = 0,
    direct: string | null = null,
  ) => {
    const [result] = await run(IMPACT_VOTES_SQL, [
      JSON.stringify(periods()),
      direct,
      direct ? `id:${direct}` : null,
      filter,
      filter ? `id:${filter}` : null,
      size,
      offset,
      20,
    ]);
    return result;
  };
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE TEMP TABLE dreps(drep_id text,hex text,metadata jsonb);
    CREATE TEMP TABLE proposals(id text,tx_hash text,cert_index integer,governance_type text,expiration_epoch integer,ratified_epoch integer,enacted_epoch integer,dropped_epoch integer,expired_epoch integer);
    CREATE TEMP TABLE proposal_metadata(proposal_id text,json_metadata jsonb,url text);
    CREATE TEMP TABLE proposal_votes(id bigserial,proposal_id text,voter text,voter_role text,vote text,tx_hash text,block_time timestamptz,vote_epoch integer,block_slot bigint,tx_index integer);`);
  });
  afterAll(async () => {
    await runner?.release();
    await db?.destroy();
  });
  beforeEach(async () => {
    await runner.query(`TRUNCATE proposal_votes,proposals,dreps;
    INSERT INTO dreps VALUES ('A','',NULL),('B','',NULL);
    INSERT INTO proposals(id,tx_hash,cert_index,governance_type) SELECT v,'action-'||v,0,'info_action' FROM unnest(ARRAY['early','a','b','unknown','missed','other','same-block'])v;
    INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,tx_hash,block_time,vote_epoch,block_slot,tx_index) VALUES
    ('early','B','drep','yes','vote-early','2026-01-11',10,150,0),
    ('a','A','drep','yes','vote-a','2026-01-11',10,150,0),
    ('b','B','drep','no','vote-b','2026-01-13',10,250,0),
    ('unknown','B','drep','abstain','vote-unknown',NULL,10,260,0),
    ('missed','B','drep','did_not_vote','never-cast','2026-01-14',10,270,0),
    ('other','B','spo','yes','other-body','2026-01-14',10,270,0),
    ('same-block','B','drep','yes','ambiguous','2026-01-12',10,200,0);`);
  });
  it('matches the right side of a same-epoch switch, excludes early/unknown/uncast/same-block votes and orders by chain time', async () => {
    const result = await query();
    expect(result.rows.map((r) => r.proposal_id)).toEqual(['b', 'a']);
    expect(result).toMatchObject({ total_items: 2, actions: 2 });
    expect(result.by_drep.map((d) => [d.drep_id, d.actions])).toEqual([
      ['A', 1],
      ['B', 1],
    ]);
    const row = mapImpactVote(result.rows[0], periods());
    expect(row).toMatchObject({
      time_voted: '2026-01-13T00:00:00.000Z',
      epoch_no: 10,
      drep_id: 'B',
      drep_name: 'Bob',
      delegation_period: { id: '2' },
    });
    expect(row).not.toHaveProperty('vote_rationale');
  });
  it('filters the unpaginated summary, keeps totals on a past-end page, and isolates addresses by periods', async () => {
    const result = await query('B', 1, 9);
    expect(result).toMatchObject({
      rows: [],
      total_items: 1,
      actions: 1,
      by_drep: [{ drep_id: 'B', actions: 1 }],
    });
    const [empty] = await run(IMPACT_VOTES_SQL, [
      '[]',
      null,
      null,
      null,
      null,
      6,
      0,
      20,
    ]);
    expect(empty).toMatchObject({ rows: [], total_items: 0, actions: 0 });
  });
  it('keeps direct DRep mode working, unknown block times last and null rather than insertion time', async () => {
    const result = await query(null, 100, 0, 'B');
    expect(result.rows.at(-1).proposal_id).toBe('unknown');
    expect(mapImpactVote(result.rows.at(-1), [])).toMatchObject({
      time_voted: null,
      epoch_no: null,
      delegation_period: null,
    });
  });
  it('counts one action once in the overall summary even when both delegated DReps voted', async () => {
    await runner.query(
      `INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,tx_hash,block_time,vote_epoch,block_slot) VALUES ('a','B','drep','no','second-a','2026-01-14',10,280)`,
    );
    expect(await query()).toMatchObject({ total_items: 3, actions: 2 });
  });
  it('collapses aliases before matching, without resurrecting a replaced vote', async () => {
    await runner.query(`UPDATE dreps SET hex=repeat('a',56) WHERE drep_id='A';
      INSERT INTO dreps VALUES ('alias-A','22'||repeat('a',56),NULL);
      INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,tx_hash,block_time,vote_epoch,block_slot) VALUES ('a','alias-A','drep','no','replacement','2026-01-14',10,280)`);
    const history = events.map((e) =>
      e.drep_id === 'A' ? { ...e, chain_id: 'a'.repeat(56) } : e,
    );
    const [result] = await run(IMPACT_VOTES_SQL, [
      JSON.stringify(
        buildImpactPeriods(history, {
          kind: 'drep',
          drep_id: 'B',
          source: 'blockfrost',
        }),
      ),
      null,
      null,
      null,
      null,
      6,
      0,
      20,
    ]);
    expect(result.rows.map((r) => r.proposal_id)).toEqual(['b']);
  });
  it('looks votes up by voter ID so the proposal_votes voter index serves both modes', async () => {
    await runner.query(`CREATE INDEX IF NOT EXISTS impact_test_voter ON proposal_votes(voter);
    INSERT INTO dreps SELECT 'other-'||g,'',NULL FROM generate_series(1,500) g;
    INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,tx_hash,block_time,vote_epoch,block_slot)
      SELECT 'a','other-'||(g%500),'drep','yes','bulk-'||g,'2026-01-11',10,150 FROM generate_series(1,20000) g;
    ANALYZE proposal_votes; ANALYZE dreps;`);
    for (const direct of [null, 'B']) {
      const [{ 'QUERY PLAN': plan }] = (await runner.query(
        `EXPLAIN (FORMAT JSON) ${IMPACT_VOTES_SQL}`,
        [
          JSON.stringify(periods()),
          direct,
          direct ? `id:${direct}` : null,
          null,
          null,
          100,
          0,
          20,
        ],
      )) as Array<{ 'QUERY PLAN': Array<{ Plan: PlanNode }> }>;
      const nodes: PlanNode[] = [];
      const walk = (node: PlanNode) => {
        nodes.push(node);
        node.Plans?.forEach(walk);
      };
      walk(plan[0].Plan);
      expect(
        nodes.some(
          (node) =>
            node['Index Name'] === 'impact_test_voter' &&
            String(node['Index Cond']).includes('voter'),
        ),
      ).toBe(true);
      expect(
        nodes.some(
          (node) =>
            node['Node Type'] === 'Seq Scan' &&
            node['Relation Name'] === 'proposal_votes',
        ),
      ).toBe(false);
    }
  });
  it('does not generate fake votes for an automatic delegation period', async () => {
    const automatic = buildImpactPeriods(
      [{ ...events[0], drep_id: 'drep_always_abstain' }],
      { kind: 'always_abstain', drep_id: null, source: 'blockfrost' },
    );
    const [result] = await run(IMPACT_VOTES_SQL, [
      JSON.stringify(automatic),
      null,
      null,
      null,
      null,
      6,
      0,
      20,
    ]);
    expect(result.rows).toEqual([]);
  });
  const automaticPeriods = (
    kind: 'always_abstain' | 'always_no_confidence' = 'always_abstain',
    current = false,
  ) =>
    buildImpactPeriods(
      [
        events[0],
        { ...events[1], id: 'auto', drep_id: `drep_${kind}`, epoch: 12 },
        ...(!current
          ? [
              {
                ...events[1],
                id: 'last',
                timestamp: '2026-01-16',
                epoch: 16,
                slot: '400',
              },
            ]
          : []),
      ],
      current
        ? {
            kind,
            drep_id: null,
            source: 'blockfrost',
          }
        : { kind: 'drep', drep_id: 'B', source: 'blockfrost' },
    );
  const automaticQuery = async (
    history = automaticPeriods(),
    filter: string | null = null,
    size = 100,
    offset = 0,
    epoch: number | null = 20,
  ) =>
    (
      await run(IMPACT_VOTES_SQL, [
        JSON.stringify(history),
        null,
        null,
        filter,
        filter ? `id:${filter}` : null,
        size,
        offset,
        epoch,
      ])
    )[0];
  const seedBoundaries = async () => {
    await runner.query(`TRUNCATE proposals,proposal_votes;
      INSERT INTO proposals(id,tx_hash,cert_index,governance_type,ratified_epoch,expired_epoch,dropped_epoch,expiration_epoch,enacted_epoch) VALUES
      ('ratified','ratified-tx',0,'treasury_withdrawals',13,NULL,19,30,14),
      ('expired','expired-tx',0,'info_action',NULL,14,NULL,13,NULL),
      ('dropped','dropped-tx',0,'no_confidence',NULL,NULL,16,30,NULL),
      ('before','before-tx',0,'info_action',11,NULL,NULL,30,NULL),
      ('start','start-tx',0,'info_action',12,NULL,NULL,30,NULL),
      ('after','after-tx',0,'info_action',17,NULL,NULL,30,NULL),
      ('open','open-tx',0,'info_action',NULL,NULL,NULL,25,NULL),
      ('overdue','overdue-tx',0,'info_action',NULL,NULL,NULL,19,NULL),
      ('unknown','unknown-tx',0,'info_action',NULL,NULL,NULL,NULL,NULL),
      ('enacted-only','enacted-tx',0,'info_action',NULL,NULL,NULL,25,15);`);
  };
  it('lists ratified, expired and dropped evaluations inside an automatic period, with null cast provenance', async () => {
    await seedBoundaries();
    const history = automaticPeriods();
    const result = await automaticQuery(history);
    expect(result.rows.map((r) => r.proposal_id)).toEqual([
      'dropped',
      'expired',
      'ratified',
    ]);
    expect(result).toMatchObject({
      total_items: 3,
      actions: 3,
      by_drep: [],
      by_automatic: [{ kind: 'always_abstain', actions: 3 }],
    });
    for (const raw of result.rows) {
      expect(mapImpactVote(raw, history)).toMatchObject({
        row_kind: 'counted',
        vote: 'counted_abstain',
        voter: null,
        drep_id: null,
        drep_name: null,
        view: null,
        time_voted: null,
        epoch_no: null,
        vote_tx_hash: null,
        delegation_period: { id: 'auto', kind: 'always_abstain' },
      });
    }
    expect(mapImpactVote(result.rows[0], history)).toHaveProperty(
      'counted_epoch',
      16,
    );
    expect(
      (
        (await runner.query(
          'SELECT COUNT(*)::integer AS n FROM proposal_votes',
        )) as Array<{ n: number }>
      )[0].n,
    ).toBe(0);
  });
  it('includes known-open actions only for the current usable option with a known current epoch', async () => {
    await seedBoundaries();
    expect(
      (await automaticQuery(automaticPeriods('always_abstain', true))).rows.map(
        (r) => r.proposal_id,
      ),
    ).toEqual(['open', 'after', 'dropped', 'expired', 'ratified']);
    expect(
      (
        await automaticQuery(
          automaticPeriods('always_abstain', true),
          null,
          100,
          0,
          null,
        )
      ).rows.map((r) => r.proposal_id),
    ).toEqual(['after', 'dropped', 'expired', 'ratified']);
    expect(
      (
        await automaticQuery(
          automaticPeriods().map((p) => ({ ...p, usable: false })),
        )
      ).rows,
    ).toEqual([]);
    expect((await automaticQuery([], null)).rows).toEqual([]);
  });
  it('counts no confidence as Yes only on a motion of no confidence, otherwise No', async () => {
    await seedBoundaries();
    const result = await automaticQuery(
      automaticPeriods('always_no_confidence'),
    );
    expect(
      result.rows.map((r) => [r.proposal_id, mapImpactVote(r, []).vote]),
    ).toEqual([
      ['dropped', 'counted_yes'],
      ['expired', 'counted_no'],
      ['ratified', 'counted_no'],
    ]);
    expect(result.by_automatic).toEqual([
      { kind: 'always_no_confidence', actions: 3 },
    ]);
  });
  it('uses one stable mixed pager and summary, while the DRep filter returns cast votes only', async () => {
    await seedBoundaries();
    await runner.query(`INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,tx_hash,block_time,vote_epoch,block_slot) VALUES
      ('ratified','A','drep','yes','cast-A','2026-01-11',11,150),
      ('ratified','B','drep','no','cast-B','2026-01-17',17,450)`);
    const result = await automaticQuery();
    expect(result.rows.map((r) => [r.proposal_id, r.period_id])).toEqual([
      ['ratified', 'last'],
      ['dropped', 'auto'],
      ['expired', 'auto'],
      ['ratified', 'auto'],
      ['ratified', '1'],
    ]);
    expect(result).toMatchObject({
      total_items: 5,
      actions: 3,
      by_drep: [
        { drep_id: 'A', actions: 1 },
        { drep_id: 'B', actions: 1 },
      ],
    });
    const pages = await Promise.all(
      [0, 2, 4].map((offset) => automaticQuery(undefined, null, 2, offset)),
    );
    expect(pages.flatMap((p) => p.rows)).toEqual(result.rows);
    expect(await automaticQuery(undefined, 'A')).toMatchObject({
      total_items: 1,
      actions: 1,
      by_automatic: [],
      rows: [{ drep_id: 'A' }],
    });
    expect(await automaticQuery(undefined, null, 2, 99)).toMatchObject({
      rows: [],
      total_items: 5,
      actions: 3,
      by_automatic: [{ actions: 3 }],
    });
  });
  it('groups repeated option periods once without double-counting a shared boundary', async () => {
    await seedBoundaries();
    const history = automaticPeriods();
    const repeated = [
      { ...history[1], end_epoch: 14 },
      { ...history[1], id: 'again', start_epoch: 14, end_epoch: 16 },
    ];
    const result = await automaticQuery(repeated);
    expect(result).toMatchObject({
      total_items: 3,
      actions: 3,
      by_automatic: [{ kind: 'always_abstain', actions: 3 }],
    });
    expect(result.rows.map((r) => r.period_id)).toEqual([
      'again',
      'auto',
      'auto',
    ]);
  });
  it('orders cast times ahead of their epoch boundary, breaks boundary ties stably, and excludes counted rows from direct mode', async () => {
    await seedBoundaries();
    await runner.query(`INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,tx_hash,block_time,vote_epoch,block_slot) VALUES
      ('ratified','B','drep','no','cast-B','2026-01-16T12:00:00Z',16,450);
      INSERT INTO proposals(id,tx_hash,cert_index,governance_type,expired_epoch)
      VALUES ('expired-b','extra',0,'info_action',14)`);
    const result = await automaticQuery();
    expect(result.rows.map((r) => r.proposal_id)).toEqual([
      'ratified',
      'dropped',
      'expired',
      'expired-b',
      'ratified',
    ]);
    const pages = await Promise.all(
      [0, 1, 2, 3, 4].map((offset) =>
        automaticQuery(undefined, null, 1, offset),
      ),
    );
    expect(pages.flatMap((p) => p.rows)).toEqual(result.rows);
    const [direct] = await run(IMPACT_VOTES_SQL, [
      JSON.stringify(automaticPeriods()),
      'B',
      'id:B',
      null,
      null,
      100,
      0,
      20,
    ]);
    expect(direct).toMatchObject({
      total_items: 1,
      by_automatic: [],
      rows: [{ row_kind: 'cast', voter: 'B' }],
    });
    expect(await automaticQuery(undefined, 'missing')).toMatchObject({
      rows: [],
      actions: 0,
      by_drep: [],
      by_automatic: [],
    });
  });
});
