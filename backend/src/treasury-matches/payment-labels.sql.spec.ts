import { randomUUID } from 'node:crypto';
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
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { TreasuryPaymentLabels1798707600000 } from '../migrations/1798707600000-TreasuryPaymentLabels';
import record from './data/early-treasury-purposes-2026-12-31.json';
import { loadPaymentLabels } from './payment-labels.loader';
import { readPaymentLabels } from './payment-labels.reader';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const fund8 = 'mir-treasury-341-transfer';
const report = 'mir-reserves-298-transfer';
const open = 'mir-treasury-247-round';
const known = record.entries.map(({ id }) => id);

describe.skipIf(!url)('treasury payment labels (#924, Postgres)', () => {
  const schema = `payment_labels_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  const migration = new TreasuryPaymentLabels1798707600000();
  const logger = { warn: vi.fn() };
  const run = async (direction: 'up' | 'down') => {
    const runner = db.createQueryRunner();
    try {
      await migration[direction](runner);
    } finally {
      await runner.release();
    }
  };
  const read = (ids: string[] = known, network = 'mainnet') =>
    readPaymentLabels(db, network, ids, logger);
  const rows = async () =>
    (
      await db.query<{ n: number }[]>(
        'SELECT count(*)::int n FROM treasury_payment_labels',
      )
    )[0].n;
  /** A later file with one entry of the first one changed, checked unless said otherwise. */
  const correction = (id: string, change: object = {}) => ({
    ...record,
    entries: [
      {
        ...record.entries.find((entry) => entry.id === id),
        checkedBy: 'Second Reader',
        checkedAt: '2027-01-02',
        ...change,
      },
    ],
  });

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await db.initialize();
    // The full migration chain, with the real registry, runs in cms-app-models.sql.spec.ts.
    await db.query(`CREATE TABLE entities(id text PRIMARY KEY, slug text NOT NULL,
        approved_claim_count int NOT NULL DEFAULT 0, active_wallet_link_count int NOT NULL DEFAULT 0);
      CREATE TABLE entity_details(entity_id text, field text, value jsonb);
      INSERT INTO entities VALUES('ent_old','old'),('ent_catalyst','catalyst');
      INSERT INTO entity_details VALUES('ent_catalyst','name','"Catalyst"');
      CREATE TABLE entity_records(id bigint PRIMARY KEY,entity_id text);
      INSERT INTO entity_records VALUES(1,'ent_old');
      CREATE TABLE entity_slugs(slug text PRIMARY KEY,entity_id text);
      CREATE FUNCTION entity_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'Entity record/slug is append-only'; END $$`);
    const runner = db.createQueryRunner();
    await new EntityMerges1796425500000().up(runner);
    await runner.release();
  });
  beforeEach(async () => {
    logger.warn.mockClear();
    await db.query('DROP TABLE IF EXISTS treasury_payment_labels');
    await run('up');
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.destroy();
  });

  it('loads one label for each of the 22 entries, and runs down and up again', async () => {
    expect(await rows()).toBe(22);
    expect(
      await db.query(
        `SELECT pot,epoch,kind,catalyst_funds AS funds FROM treasury_payment_labels WHERE entry_id=$1`,
        ['mir-treasury-495-transfer'],
      ),
    ).toEqual([
      { pot: 'treasury', epoch: 495, kind: 'transfer', funds: [12, 13] },
    ]);
    await run('down');
    expect(
      await db.query(`SELECT to_regclass('treasury_payment_labels') AS name`),
    ).toEqual([{ name: null }]);
    await run('up');
    expect(await rows()).toBe(22);
  });

  it('has no column for an amount or a recipient (T5)', async () => {
    const columns = await db.query<{ name: string }[]>(
      `SELECT column_name AS name FROM information_schema.columns
       WHERE table_schema=$1 AND table_name='treasury_payment_labels' ORDER BY 1`,
      [schema],
    );
    expect(columns.map(({ name }) => name)).toEqual([
      'catalyst_funds',
      'confirmed',
      'entity_id',
      'entry_id',
      'epoch',
      'file',
      'id',
      'kind',
      'loaded_at',
      'network',
      'pot',
      'purpose',
      'read_on',
      'reviewed_on',
      'reviewer',
      'sources',
    ]);
  });

  it('changes nothing when a file is loaded twice, also after a later file', async () => {
    const first = 'early-treasury-purposes-2026-12-31';
    expect(await loadPaymentLabels(db, first, record)).toBe(0);
    await loadPaymentLabels(db, 'labels-2027-01-02', correction(fund8));
    expect(await loadPaymentLabels(db, first, record)).toBe(0);
    expect(await rows()).toBe(23);
    expect([...(await read()).keys()]).toEqual([fund8]);
  });

  it('refuses a loaded file whose content has changed', async () => {
    await expect(
      loadPaymentLabels(db, 'early-treasury-purposes-2026-12-31', {
        ...record,
        entries: record.entries.slice(1),
      }),
    ).rejects.toThrow('has changed since it was loaded');
  });

  it('corrects a label with a later file and keeps the earlier ones', async () => {
    await loadPaymentLabels(db, 'labels-2027-01-02', correction(fund8));
    await loadPaymentLabels(
      db,
      'labels-2027-01-03',
      correction(fund8, { purpose: 'Project Catalyst', catalystFunds: [] }),
    );
    expect((await read()).get(fund8)).toMatchObject({
      purpose: 'Project Catalyst',
      catalystFunds: [],
    });
    expect(
      await db.query(
        'SELECT file,purpose,confirmed FROM treasury_payment_labels WHERE entry_id=$1 ORDER BY id',
        [fund8],
      ),
    ).toEqual([
      {
        file: 'early-treasury-purposes-2026-12-31',
        purpose: 'Project Catalyst Fund 8',
        confirmed: false,
      },
      {
        file: 'labels-2027-01-02',
        purpose: 'Project Catalyst Fund 8',
        confirmed: true,
      },
      {
        file: 'labels-2027-01-03',
        purpose: 'Project Catalyst',
        confirmed: true,
      },
    ]);
    for (const sql of [
      `UPDATE treasury_payment_labels SET purpose='x'`,
      'DELETE FROM treasury_payment_labels',
      'TRUNCATE treasury_payment_labels',
    ])
      await expect(db.query(sql)).rejects.toThrow('append-only');
  });

  it('returns confirmed labels only, and stops when a later file takes the review back', async () => {
    expect(await read()).toEqual(new Map());
    await loadPaymentLabels(db, 'labels-2027-01-02', correction(fund8));
    await loadPaymentLabels(db, 'report-2027-01-02', correction(report));
    const labels = await read();
    expect([...labels.keys()].sort()).toEqual([report, fund8].sort());
    expect(labels.get(fund8)).toEqual({
      purpose: 'Project Catalyst Fund 8',
      catalystFunds: [8],
      entity: null,
      sources: record.entries.find(({ id }) => id === fund8).sources,
      readOn: '2026-12-31',
      reviewer: 'Second Reader',
      reviewedOn: '2027-01-02',
    });
    expect(labels.get(report)).toMatchObject({
      purpose: null,
      sources: [
        { url: expect.stringContaining('investigative-report.pdf') as string },
      ],
    });
    await loadPaymentLabels(
      db,
      'labels-2027-01-03',
      correction(fund8, { checkedBy: null, checkedAt: null }),
    );
    expect([...(await read()).keys()]).toEqual([report]);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('names the entity that a merged one is now part of', async () => {
    await loadPaymentLabels(
      db,
      'labels-2027-01-02',
      correction(fund8, { entityId: 'ent_old' }),
    );
    expect((await read()).get(fund8).entity).toEqual({
      slug: 'old',
      name: 'old',
    });
    await db.query(`INSERT INTO entity_merges(entity_id,into_entity_id,record_id)
      VALUES('ent_old','ent_catalyst',1)`);
    expect((await read()).get(fund8).entity).toEqual({
      slug: 'catalyst',
      name: 'Catalyst',
    });
  });

  it('logs a label for a payment the gateway does not know, and leaves it out', async () => {
    await loadPaymentLabels(db, 'labels-2027-01-02', correction(fund8));
    expect(await read(known.filter((id) => id !== fund8))).toEqual(new Map());
    expect(logger.warn).toHaveBeenCalledOnce();
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(fund8));
  });

  it('has no label on another network', async () => {
    expect(await read([], 'preview')).toEqual(new Map());
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it.each([
    ['a source', { sources: [] }],
    ['a review date', { checkedAt: null }],
    ['a reviewer', { checkedBy: null }],
    ['the day it was read', { readAt: null }],
  ])('refuses a confirmed label without %s (T11)', async (_, change) => {
    await expect(
      loadPaymentLabels(db, 'labels-2027-01-02', correction(fund8, change)),
    ).rejects.toThrow();
    expect(await rows()).toBe(22);
  });

  it.each([
    ['no source', { sources: '[]' }],
    ['a source without a link', { sources: '[{"supports":"x"}]' }],
    [
      'a source that is not https',
      { sources: '[{"url":"http://a.io","supports":"x"}]' },
    ],
    [
      'a source that supports nothing',
      { sources: '[{"url":"https://a.io","supports":" "}]' },
    ],
    [
      'one good source and one empty',
      { sources: '[{"url":"https://a.io","supports":"x"},{}]' },
    ],
    ['no review date', { reviewedOn: null }],
    ['no reviewer', { reviewer: null }],
    ['no day it was read', { readOn: null }],
    ['a review too early', { reviewedOn: '2026-12-30' }],
    ['a fund that is null', { funds: '{8,NULL}' }],
  ])('refuses the same in the table: %s (T11)', async (_, change) => {
    const insert = (row: object) => {
      const { funds, sources, readOn, reviewer, reviewedOn } = {
        funds: '{8}',
        sources: '[{"url":"https://a.io","supports":"x"}]',
        readOn: '2026-12-31',
        reviewer: 'Reader',
        reviewedOn: '2027-01-02',
        ...row,
      };
      return db.query(
        `INSERT INTO treasury_payment_labels
          (network,entry_id,file,purpose,catalyst_funds,sources,read_on,reviewer,reviewed_on)
          VALUES('mainnet',$1,'labels-2027-01-02','x',$2,$3,$4,$5,$6)`,
        [fund8, funds, sources, readOn, reviewer, reviewedOn],
      );
    };
    await expect(insert(change)).rejects.toThrow(/constraint/);
    await expect(insert({})).resolves.toBeDefined();
  });

  it('refuses a review of an entry that is still open', async () => {
    await expect(
      loadPaymentLabels(db, 'labels-2027-01-02', correction(open)),
    ).rejects.toThrow();
  });
});
