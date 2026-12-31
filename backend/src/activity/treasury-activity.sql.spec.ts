import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  createTreasuryTables,
  loadTreasuryLedger,
} from '../../test/treasury-ledger';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { ProposalDetails1796210400000 } from '../migrations/1796210400000-ProposalDetails';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { activityItemSchema } from './activity.schemas';
import { TreasuryActivityReader } from './treasury-activity';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const intersect2025 =
  '9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619';
const intersect2026 =
  '51486a2f1496d4d3a688a9b111971aa9b731ed045d900b601345ca4e';
/** Pays six milestones at once. */
const six = '315c3a80f05b6a6c0ef30cc629356cf5182eb04a6618fc0545dab292d72ab3bb';
/** Three milestones and ₳190,000, checked by hand in docs/specs/864-treasury-tracking.md. */
const three =
  'a58458cd9b25c1be615150d7057a70ffa0d46bb5a962bc1d3d12a14c006ea1f1';
const returned =
  'ce63f0c11391080ea89d50f84bd27f13ce56a591ea0cbb6b89ed097e3a4419d4';
const swap = '03ad9a0043afc133ccb5cd1f031ba24b29b5dc8fb1a9d8c0584fd8b7ddc94e0e';

describe.skipIf(!url)('treasury activity (#876, Postgres)', () => {
  const schema = `treasury_activity_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  const reader = (
    network = 'mainnet',
    source: Pick<DataSource, 'query'> = db,
  ) =>
    new TreasuryActivityReader(
      source,
      new ConfigService({ CARDANO_NETWORK: network }),
    );
  const items = async () =>
    new Map((await reader().read()).map((item) => [item.id, item]));

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await db.initialize();
    await db.transaction(async ({ queryRunner }) => {
      await new FundingGroups1796175000000().up(queryRunner);
      await new CycleProposalLists1796202000000().up(queryRunner);
      await new ProposalDetails1796210400000().up(queryRunner);
      await new EntityRegistry1796400000000().up(queryRunner);
      await new EntityMerges1796425500000().up(queryRunner);
    });
    await createTreasuryTables(db);
  });
  beforeEach(() => loadTreasuryLedger(db));
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.destroy();
  });

  it('gives one item for a transaction that paid six milestones, with their total', async () => {
    const paid = (await items()).get(`paid:${six}`);
    const [{ total, count, time }] = await db.query<
      { total: string; count: string; time: Date }[]
    >(
      `SELECT sum(s.amount)/1000000 AS total,count(*) AS count,min(t.block_time) AS time
       FROM treasury_milestone s JOIN treasury_transaction t
         ON t.instance_id=s.instance_id AND t.tx_hash=s.changed_tx
       WHERE s.changed_tx=$1 AND s.state='paid'`,
      [six],
    );
    expect(Number(count)).toBe(6);
    expect(paid.treasury.milestones).toBe(6);
    expect(paid.treasury.amounts).toEqual([
      { asset: 'ADA', amount: String(Number(total)) },
    ]);
    expect(paid.treasury.sources).toHaveLength(1);
    // The time of the block, not of the read.
    expect(paid.at).toBe(time.toISOString());
  });

  it('gives a payout, a return and a direct send as the spec has them', async () => {
    const all = await items();
    expect(all.get(`paid:${three}`).treasury).toMatchObject({
      event: 'paid',
      txHash: three,
      milestones: 3,
      amounts: [{ asset: 'ADA', amount: '190000' }],
    });
    expect(all.get(`returned:${returned}`).treasury).toMatchObject({
      amounts: [{ asset: 'ADA', amount: '21000000' }],
    });
    const sent = all.get(`sent_out:${swap}`).treasury;
    expect(sent.amounts).toEqual([{ asset: 'ADA', amount: '10500000' }]);
    expect(sent).not.toHaveProperty('milestones');
  });

  it('covers the whole history once, and every item meets the public contract', async () => {
    const read = await reader().read();
    const count = (event: string) =>
      read.filter(({ treasury }) => treasury.event === event).length;
    expect(new Set(read.map(({ id }) => id)).size).toBe(read.length);
    expect({
      paid: count('paid'),
      paused: count('paused'),
      resumed: count('resumed'),
      returned: count('returned'),
    }).toEqual({
      // 256 transactions paid vendors, and one of them paid a test project.
      paid: 255,
      paused: 127,
      resumed: 115,
      returned: 9,
    });
    for (const { treasury } of read) {
      expect(() =>
        activityItemSchema.shape.treasury.parse(treasury),
      ).not.toThrow();
      expect(treasury.amounts.length).toBeGreaterThan(0);
      expect(treasury.sources.length).toBeGreaterThan(0);
    }
    // USDM and USDCx are named; the ada that travels with them is not news.
    expect(
      read.some(
        ({ treasury: { amounts } }) =>
          amounts.length > 1 &&
          amounts.some(({ asset, amount }) => asset === 'ADA' && +amount < 25),
      ),
    ).toBe(false);
  });

  it('leaves out test projects, upkeep and very small sends', async () => {
    const read = await reader().read();
    const names = read.flatMap(({ treasury }) =>
      treasury.sources.map(({ name }) => name),
    );
    expect(names.join()).not.toMatch(/PSSC|test/i);
    // 133 transactions sent money directly; six of them sent 14 ada, 10 USDM or less.
    expect(
      read.filter(({ treasury }) => treasury.event === 'sent_out'),
    ).toHaveLength(127);
    // A payout to a project that turns out to be a test goes too.
    await db.query(
      `UPDATE treasury_project SET is_test=true WHERE funding_output IN
         (SELECT funding_output FROM treasury_contract_movement WHERE tx_hash=$1)`,
      [three],
    );
    expect((await items()).has(`paid:${three}`)).toBe(false);
  });

  it('links only to actions that a person confirmed', async () => {
    const [match] = await db.query<{ action_ref: string }[]>(
      `SELECT a.action_ref FROM treasury_action_matches a
       JOIN treasury_project p USING(network,instance_id,project_id)
       JOIN treasury_contract_movement m USING(network,instance_id,funding_output)
       WHERE m.tx_hash=$1 AND m.kind='paid' LIMIT 1`,
      [three],
    );
    const source = async () =>
      (await items()).get(`paid:${three}`).treasury.sources[0];
    const before = await source();
    expect(before.actions).toContain(match.action_ref);
    expect(before.name).toBeTruthy();
    try {
      await db.query(
        'UPDATE treasury_action_matches SET reviewer=NULL,reviewed_on=NULL',
      );
      // The project is still named.
      expect(await source()).toEqual({ name: before.name, actions: [] });
    } finally {
      await db.query(
        `UPDATE treasury_action_matches SET reviewer='1694.io research',reviewed_on='2026-11-19'`,
      );
    }
    // Many actions paid this contract, so nobody can say which one a return belongs to.
    expect(
      (await items()).get(`returned:${returned}`).treasury.sources[0].actions,
    ).toEqual([]);
    // One action alone paid each Amaru contract of 2025.
    const amaru = (await reader().read()).find(
      ({ treasury }) =>
        treasury.event === 'sent_out' &&
        treasury.sources[0].actions[0]?.startsWith('60ed6ab4'),
    );
    expect(amaru.treasury.sources[0].actions).toHaveLength(1);
  });

  it('never links a project to the action of another project in its contract', async () => {
    const matches = await db.query<
      { id: string; action_ref: string; name: string }[]
    >(
      `SELECT a.id,a.action_ref,COALESCE(p.title,p.project_id) AS name
       FROM treasury_action_matches a JOIN treasury_project p USING(network,instance_id,project_id)
       WHERE a.instance_id=$1 ORDER BY a.id`,
      [intersect2026],
    );
    const [{ action_ref: confirmed }] = matches;
    const own = new Set(
      matches
        .filter(({ action_ref }) => action_ref === confirmed)
        .map(({ name }) => name),
    );
    const linked = async () =>
      new Set(
        (await reader().read())
          .flatMap(({ treasury }) => treasury.sources)
          .filter(({ actions }) => actions.includes(confirmed))
          .map(({ name }) => name),
      );
    const client = db.createQueryRunner();
    const saved = await client.query(
      'SELECT * FROM treasury_action_matches WHERE instance_id=$1',
      [intersect2026],
    );
    try {
      // The others wait for a reviewer.
      await client.query(
        `UPDATE treasury_action_matches SET reviewer=NULL,reviewed_on=NULL
         WHERE instance_id=$1 AND action_ref<>$2`,
        [intersect2026, confirmed],
      );
      expect([...(await linked())].filter((name) => !own.has(name))).toEqual(
        [],
      );
      expect((await linked()).size).toBeGreaterThan(0);
      // Or nobody has suggested them yet.
      await client.query(
        'DELETE FROM treasury_action_matches WHERE instance_id=$1 AND action_ref<>$2',
        [intersect2026, confirmed],
      );
      const vendors = await db.query<{ name: string }[]>(
        'SELECT COALESCE(title,project_id) AS name FROM treasury_project WHERE instance_id=$1',
        [intersect2026],
      );
      const others = vendors.filter(({ name }) => !own.has(name));
      expect(others.length).toBeGreaterThan(0);
      const names = await linked();
      expect(others.filter(({ name }) => names.has(name))).toEqual([]);
    } finally {
      await client.query(
        'DELETE FROM treasury_action_matches WHERE instance_id=$1',
        [intersect2026],
      );
      await client.query(
        `INSERT INTO treasury_action_matches OVERRIDING SYSTEM VALUE
         SELECT * FROM jsonb_populate_recordset(NULL::treasury_action_matches,$1)`,
        [JSON.stringify(saved)],
      );
      await client.release();
    }
  });

  it('drops a payout that was rolled back', async () => {
    expect((await items()).has(`paid:${six}`)).toBe(true);
    await db.query('DELETE FROM treasury_transaction WHERE tx_hash=$1', [six]);
    expect((await items()).has(`paid:${six}`)).toBe(false);
  });

  it('says why there is no amount, and never gives zero or a part', async () => {
    await db.query(
      `UPDATE treasury_contract SET unbalanced_since=now(),balance_problem='off by one' WHERE instance_id=$1`,
      [intersect2025],
    );
    const unbalanced = (await items()).get(`paid:${three}`).treasury;
    expect(unbalanced).toMatchObject({
      amounts: null,
      unavailable: 'unbalanced',
    });
    expect(unbalanced).not.toHaveProperty('milestones');
    // Rows saved before pauses had an amount.
    await loadTreasuryLedger(db);
    await db.query(
      `UPDATE treasury_contract_movement SET asset=NULL,amount=NULL WHERE kind='paused' AND asset='lovelace'`,
    );
    const paused = (await reader().read()).find(
      ({ treasury }) => treasury.event === 'paused' && !treasury.amounts,
    );
    expect(paused.treasury.unavailable).toBe('not-read');
  });

  it('reads nothing on another network, shares a read, and keeps the last good one', async () => {
    const query = vi.fn(db.query.bind(db) as DataSource['query']);
    const source = { query } as unknown as Pick<DataSource, 'query'>;
    expect(await reader('preview', source).read()).toEqual([]);
    expect(query).not.toHaveBeenCalled();
    const shared = reader('mainnet', source);
    const [first] = await Promise.all([shared.read(), shared.read()]);
    expect(first.length).toBeGreaterThan(500);
    await shared.read();
    expect(query).toHaveBeenCalledTimes(1);
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ['Date'] });
    try {
      query.mockRejectedValueOnce(new Error('connection lost'));
      expect(await shared.read()).toEqual(first);
      expect(query).toHaveBeenCalledTimes(2);
      await shared.read();
      expect(query).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
