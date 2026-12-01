import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { VoterChainHistory1796050000000 } from '../migrations/1796050000000-VoterChainHistory';
import { ChainHistorySource, HISTORY_PAGE_SQL } from './chain-history-source';
import { ChainHistoryStore } from './chain-history-store';
import { certifiedPeriods } from './certified-periods';
const url = process.env.METRICS_TEST_DATABASE_URL;
const schema = `history455_${process.pid}`;
const none = { kind: 'none', drep_id: null, source: 'blockfrost' } as const;
describe.skipIf(!url)('complete voter history on PostgreSQL', () => {
  let db: DataSource;
  let source: ChainHistorySource;
  let store: ChainHistoryStore;
  beforeAll(async () => {
    const scoped = new URL(url);
    scoped.searchParams.set('options', `-csearch_path=${schema}`);
    db = await new DataSource({
      type: 'postgres',
      url: scoped.toString(),
    }).initialize();
    await db.query(`CREATE SCHEMA ${schema}`);
    const runner = db.createQueryRunner();
    await new VoterChainHistory1796050000000().up(runner);
    await runner.release();
    await db.query(`CREATE TABLE meta(network_name text); INSERT INTO meta VALUES('preview');
      CREATE TABLE block(id bigint PRIMARY KEY,hash bytea,slot_no bigint,epoch_no integer,time timestamp);
      CREATE TABLE tx(id bigint PRIMARY KEY,hash bytea,block_id bigint,block_index integer,valid_contract boolean);
      CREATE TABLE stake_address(id bigint PRIMARY KEY,view text UNIQUE);
      CREATE TABLE drep_hash(id bigint PRIMARY KEY,view text,raw bytea);
      CREATE TABLE delegation_vote(addr_id bigint,tx_id bigint,cert_index integer,drep_hash_id bigint);
      CREATE TABLE stake_deregistration(addr_id bigint,tx_id bigint,cert_index integer)`);
    source = new ChainHistorySource(
      new ConfigService({
        CARDANO_NETWORK: 'preview',
        VOTER_HISTORY_NETWORK: 'preview',
        VOTER_HISTORY_DBSYNC_COMPLETE: 'true',
        VOTER_HISTORY_DBSYNC_URL: scoped.toString(),
      }),
    );
    store = new ChainHistoryStore(db, source);
  });
  beforeEach(async () => {
    await db.query(`TRUNCATE voter_chain_history,voter_chain_certificate,block,tx,stake_address,drep_hash,delegation_vote,stake_deregistration;
      INSERT INTO stake_address VALUES(1,'stake_test1history');
      INSERT INTO drep_hash VALUES(1,'drepA',decode(repeat('a',56),'hex')),(2,'drep_always_abstain',NULL),(3,'drepB',decode(repeat('b',56),'hex'));
      INSERT INTO block VALUES(1,decode(repeat('1',64),'hex'),100,0,'2026-01-01'),(2,decode(repeat('2',64),'hex'),200,1,'2026-01-02'),
        (3,decode(repeat('3',64),'hex'),300,2,'2026-01-03'),(4,decode(repeat('4',64),'hex'),400,3,clock_timestamp() AT TIME ZONE 'UTC');
      INSERT INTO tx VALUES(1,decode(repeat('a',64),'hex'),1,0,true),(2,decode(repeat('b',64),'hex'),2,0,true),
        (3,decode(repeat('c',64),'hex'),3,0,true),(4,decode(repeat('d',64),'hex'),4,0,true)`);
  });
  afterAll(async () => {
    if (source) await source.onModuleDestroy();
    if (db) {
      await db.query(`DROP SCHEMA ${schema} CASCADE`);
      await db.destroy();
    }
  });
  it('reconstructs A → Abstain → B → deregistration with actual boundaries and a complete receipt', async () => {
    await db.query(
      `INSERT INTO delegation_vote VALUES(1,1,0,1),(1,2,0,2),(1,3,0,3); INSERT INTO stake_deregistration VALUES(1,4,0)`,
    );
    const certificates = await store.load('stake_test1history', none);
    expect(certificates).toHaveLength(4);
    const periods = certifiedPeriods(certificates, none);
    expect(
      periods.map((p) => [p.kind, p.start_epoch, p.end_epoch, p.usable]),
    ).toEqual([
      ['drep', 0, 1, true],
      ['always_abstain', 1, 2, true],
      ['drep', 2, 3, true],
    ]);
    const [marker] = await db.query<Array<Record<string, unknown>>>(
      `SELECT through_slot::text,certificate_count,complete FROM voter_chain_history`,
    );
    expect(marker).toEqual({
      through_slot: '400',
      certificate_count: 4,
      complete: true,
    });
    const read = vi.spyOn(source, 'read');
    expect(await store.load('stake_test1history', none)).toHaveLength(4);
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
  });
  it('keeps complete empty history distinct from failure and never writes a failed receipt', async () => {
    expect(await store.load('stake_test1history', none)).toEqual([]);
    await db.query(
      `UPDATE voter_chain_history SET checked_at=clock_timestamp()-interval '61 seconds'`,
    );
    const read = vi
      .spyOn(source, 'read')
      .mockRejectedValueOnce(new Error('timeout'));
    expect(await store.load('stake_test1history', none)).toBeNull();
    read.mockRestore();
  });
  it('preserves two certificates in one transaction and repeated targets, including epoch zero', async () => {
    await db.query(
      `INSERT INTO delegation_vote VALUES(1,1,0,1),(1,1,1,1); INSERT INTO stake_deregistration VALUES(1,2,0)`,
    );
    const certificates = await store.load('stake_test1history', none);
    expect(certificates.map((c) => c.cert_index)).toEqual([0, 1, 0]);
    expect(certifiedPeriods(certificates, none)).toHaveLength(2);
    expect(certifiedPeriods(certificates, none)[0].usable).toBe(true);
    // Keyset pagination must not skip a second certificate at the same slot/tx.
    const rows = await db.query<Array<{ cert_index: number }>>(
      HISTORY_PAGE_SQL,
      ['stake_test1history', '400', '100', 0, 0, 500],
    );
    expect(rows.map((r) => r.cert_index)).toEqual([1, 0]);
  });
  it('rolls back marker replacement when certificate persistence fails', async () => {
    expect(await store.load('stake_test1history', none)).toEqual([]);
    await db.query(`UPDATE voter_chain_history SET checked_at=clock_timestamp()-interval '61 seconds';
      CREATE FUNCTION reject_history_certificate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test'; END $$;
      CREATE TRIGGER reject_certificate BEFORE INSERT ON voter_chain_certificate FOR EACH ROW EXECUTE FUNCTION reject_history_certificate();
      INSERT INTO delegation_vote VALUES(1,1,0,2)`);
    expect(
      await store.load('stake_test1history', {
        kind: 'always_abstain',
        drep_id: null,
        source: 'blockfrost',
      }),
    ).toBeNull();
    const [marker] = await db.query<Array<Record<string, unknown>>>(
      `SELECT certificate_count,current_key FROM voter_chain_history`,
    );
    expect(marker).toEqual({ certificate_count: 0, current_key: null });
    await db.query(
      `DROP TRIGGER reject_certificate ON voter_chain_certificate; DROP FUNCTION reject_history_certificate()`,
    );
  });
  it('reverts only the application migration and can apply it again', async () => {
    const runner = db.createQueryRunner();
    try {
      await new VoterChainHistory1796050000000().down(runner);
      const [row] = await db.query<Array<{ name: string | null }>>(
        `SELECT to_regclass('voter_chain_history') AS name`,
      );
      expect(row.name).toBeNull();
      await new VoterChainHistory1796050000000().up(runner);
      const [sourceRow] = await db.query<Array<{ count: string }>>(
        'SELECT count(*)::text AS count FROM stake_address',
      );
      expect(sourceRow.count).toBe('1');
    } finally {
      await runner.release();
    }
  });
});
