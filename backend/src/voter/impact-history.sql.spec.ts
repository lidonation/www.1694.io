import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { bech32 } from 'bech32';
import { ChainHistorySource } from './chain-history-source';
import { ImpactAggregateStore } from './impact-aggregate-store';
import { VoterImpactHistory1796140000000 } from '../migrations/1796140000000-VoterImpactHistory';
const url = process.env.METRICS_TEST_DATABASE_URL;
const id = (hex: string) =>
  bech32.encode('drep', bech32.toWords(Buffer.from(hex.repeat(56), 'hex')));
const A = id('a'),
  B = id('b');
const current = {
  kind: 'drep' as const,
  drep_id: B,
  source: 'blockfrost' as const,
};
describe.skipIf(!url)('Impact history real PostgreSQL', () => {
  let db: DataSource;
  let source: ChainHistorySource;
  let store: ImpactAggregateStore;
  const schema = `impact456_${process.pid}`;
  const migration = new VoterImpactHistory1796140000000();
  beforeAll(async () => {
    const scoped = new URL(url);
    scoped.searchParams.set('options', `-c search_path=${schema}`);
    db = await new DataSource({
      type: 'postgres',
      url: scoped.toString(),
    }).initialize();
    await db.query(`CREATE SCHEMA ${schema}`);
    const r = db.createQueryRunner();
    try {
      await migration.up(r);
    } finally {
      await r.release();
    }
    await db.query(`CREATE TABLE meta(network_name text);INSERT INTO meta VALUES('preview');
    CREATE TABLE block(id bigint PRIMARY KEY,hash bytea,slot_no bigint,epoch_no integer,time timestamp);
    CREATE TABLE tx(id bigint PRIMARY KEY,hash bytea,block_id bigint,block_index integer,valid_contract boolean);
    CREATE TABLE stake_address(id bigint PRIMARY KEY,view text);
    CREATE TABLE drep_hash(id bigint PRIMARY KEY,view text,raw bytea);
    CREATE TABLE delegation_vote(addr_id bigint,tx_id bigint,cert_index integer,drep_hash_id bigint);
    CREATE TABLE stake_deregistration(addr_id bigint,tx_id bigint,cert_index integer);
    CREATE TABLE gov_action_proposal(id bigint,tx_id bigint,index bigint,type text,ratified_epoch integer,enacted_epoch integer,expired_epoch integer,dropped_epoch integer,expiration integer);
    CREATE TABLE voting_procedure(tx_id bigint,index integer,gov_action_proposal_id bigint,drep_voter bigint,voter_role text,vote text,invalid bigint);
    CREATE TABLE treasury_withdrawal(gov_action_proposal_id bigint,amount numeric);
    CREATE TABLE proposals(tx_hash text,cert_index integer,ratified_epoch integer,enacted_epoch integer,expired_epoch integer,dropped_epoch integer);
    CREATE TABLE proposal_votes(proposal_id text,voter text,vote text,UNIQUE(proposal_id,voter));`);
    source = new ChainHistorySource(
      new ConfigService({
        CARDANO_NETWORK: 'preview',
        VOTER_HISTORY_NETWORK: 'preview',
        VOTER_HISTORY_DBSYNC_COMPLETE: 'true',
        VOTER_IMPACT_DBSYNC_COMPLETE: 'true',
        VOTER_HISTORY_DBSYNC_URL: scoped.toString(),
      }),
    );
    store = new ImpactAggregateStore(db, source);
  });
  beforeEach(async () => {
    await db.query(`TRUNCATE voter_impact_history CASCADE;TRUNCATE block,tx,stake_address,drep_hash,delegation_vote,stake_deregistration,gov_action_proposal,voting_procedure,treasury_withdrawal,proposals,proposal_votes;
    INSERT INTO stake_address VALUES(1,'stake_test456');
    INSERT INTO block SELECT e,decode(lpad(to_hex(e),64,'0'),'hex'),e*100,e,CASE WHEN e=10 THEN clock_timestamp() AT TIME ZONE 'UTC' ELSE '2026-01-01'::timestamp+e*interval '1 day' END FROM generate_series(1,10)e;
    INSERT INTO tx SELECT e,decode(lpad(to_hex(e+10),64,'0'),'hex'),e,0,true FROM generate_series(1,10)e;
    INSERT INTO gov_action_proposal VALUES(1,2,0,'TreasuryWithdrawals',6,7,NULL,NULL,12);
    INSERT INTO treasury_withdrawal VALUES(1,900719925474099300001),(1,2),(1,3);
    INSERT INTO voting_procedure VALUES(4,0,1,2,'DRep','Yes',NULL),(5,0,1,2,'DRep','No',NULL),(6,0,1,2,'DRep','Yes',NULL);
    INSERT INTO proposals VALUES(lpad(to_hex(12),64,'0'),0,NULL,NULL,NULL,NULL);
    INSERT INTO proposal_votes VALUES('unchanged','B','Yes');`);
    await db.query(
      "INSERT INTO drep_hash VALUES(1,$1,decode(repeat('a',56),'hex')),(2,$2,decode(repeat('b',56),'hex')),(3,'drep_always_abstain',NULL)",
      [A, B],
    );
    await db.query('INSERT INTO delegation_vote VALUES(1,1,0,1),(1,3,0,2)');
  });
  afterAll(async () => {
    if (source) await source.onModuleDestroy();
    if (db) {
      await db.query(`DROP SCHEMA ${schema} CASCADE`);
      await db.destroy();
    }
  });
  it('retains three revisions, selects No before epoch 6, sums three recipients once and repairs boundaries', async () => {
    const result = await store.load('stake_test456', current);
    expect(result.treasury?.no).toEqual({
      lovelace: '900719925474099300006',
      count: 1,
    });
    expect(result.byType).toHaveLength(7);
    expect(
      await db.query('SELECT vote FROM voter_impact_vote ORDER BY slot'),
    ).toEqual([{ vote: 'yes' }, { vote: 'no' }, { vote: 'yes' }]);
    expect(
      await db.query('SELECT ratified_epoch,enacted_epoch FROM proposals'),
    ).toEqual([{ ratified_epoch: 6, enacted_epoch: 7 }]);
    expect(await db.query('SELECT * FROM proposal_votes')).toEqual([
      { proposal_id: 'unchanged', voter: 'B', vote: 'Yes' },
    ]);
    const read = vi.spyOn(source, 'readImpact');
    expect(
      (await store.load('stake_test456', current, A)).treasury?.total.count,
    ).toBe(0);
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
  });
  it('places a move in the boundary epoch after the boundary, filters by alias and ignores post-boundary votes', async () => {
    await db.query(
      'DELETE FROM delegation_vote WHERE drep_hash_id=2;INSERT INTO delegation_vote VALUES(1,6,0,2)',
    );
    const result = await store.load('stake_test456', current, A);
    expect(result.treasury?.abstainedOrNoVote.count).toBe(1);
    expect(
      (await store.load('stake_test456', current, B)).treasury?.total.count,
    ).toBe(0);
  });
  it.each(['expired_epoch', 'dropped_epoch'])(
    'uses %s, open actions follow today; neither counts in treasury',
    async (field) => {
      await db.query(
        `UPDATE gov_action_proposal SET ratified_epoch=NULL,enacted_epoch=NULL,${field}=3`,
      );
      expect(
        (await store.load('stake_test456', current, A)).byType?.find(
          (r) => r.type === 'treasury_withdrawals',
        )?.noVote,
      ).toBe(1);
      await db.query(
        `UPDATE gov_action_proposal SET ${field}=NULL;DELETE FROM voter_impact_history`,
      );
      const result = await store.load('stake_test456', current, B);
      expect(
        result.byType?.find((r) => r.type === 'treasury_withdrawals')?.yes,
      ).toBe(1);
      expect(result.treasury?.total.count).toBe(0);
    },
  );
  it('excludes automatic and deregistered boundaries, keeping complete zeros distinct from failure', async () => {
    await db.query('INSERT INTO delegation_vote VALUES(1,5,0,3)');
    const automatic = {
      kind: 'always_abstain' as const,
      drep_id: 'drep_always_abstain',
      source: 'blockfrost' as const,
    };
    expect(
      (await store.load('stake_test456', automatic)).byType?.every(
        (r) => r.total === 0,
      ),
    ).toBe(true);
    await db.query(
      'DELETE FROM voter_impact_history;INSERT INTO stake_deregistration VALUES(1,5,1)',
    );
    expect(
      (
        await store.load('stake_test456', {
          kind: 'none',
          drep_id: null,
          source: 'blockfrost',
        })
      ).treasury?.total.count,
    ).toBe(0);
    expect((await store.load('stake_test456', current)).byType).toBeNull();
  });
  it('withholds missing boundaries and preserves byType on missing treasury amounts', async () => {
    await db.query('UPDATE gov_action_proposal SET ratified_epoch=NULL');
    expect(await store.load('stake_test456', current)).toMatchObject({
      byType: null,
      treasury: null,
      reason: 'action_boundaries_unavailable',
    });
    await db.query(
      'DELETE FROM voter_impact_history;UPDATE gov_action_proposal SET ratified_epoch=6;DELETE FROM treasury_withdrawal',
    );
    const result = await store.load('stake_test456', current);
    expect(result.byType).toHaveLength(7);
    expect(result.treasuryReason).toBe('treasury_amounts_unavailable');
  });
  it('does not publish partial writes or use another address/network receipt', async () => {
    await db.query(`CREATE FUNCTION reject_impact_vote() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'fixture failure'; END$$;
    CREATE TRIGGER reject_impact_vote BEFORE INSERT ON voter_impact_vote FOR EACH ROW EXECUTE FUNCTION reject_impact_vote()`);
    try {
      expect((await store.load('stake_test456', current)).byType).toBeNull();
      expect(await db.query('SELECT * FROM voter_impact_history')).toEqual([]);
      expect(await db.query('SELECT ratified_epoch FROM proposals')).toEqual([
        { ratified_epoch: null },
      ]);
    } finally {
      await db.query(
        'DROP TRIGGER reject_impact_vote ON voter_impact_vote;DROP FUNCTION reject_impact_vote()',
      );
    }
    expect(
      (
        await store.load('other_address', {
          kind: 'none',
          drep_id: null,
          source: 'blockfrost',
        })
      ).treasury?.total.count,
    ).toBe(0);
    const result = await store.load('stake_test456', current);
    expect(result.treasury?.no.count).toBe(1);
    await db.query(
      `UPDATE voter_impact_history SET checked_at=clock_timestamp()-interval '61 seconds';UPDATE meta SET network_name='mainnet'`,
    );
    try {
      expect((await store.load('stake_test456', current)).byType).toBeNull();
    } finally {
      await db.query("UPDATE meta SET network_name='preview'");
    }
  });
  it('ignores invalid and failed-script votes, orders same-block replacements and fills every source type', async () => {
    await db.query(`UPDATE voting_procedure SET invalid=1 WHERE tx_id=5;
      UPDATE tx SET valid_contract=false WHERE id=6`);
    expect(
      (await store.load('stake_test456', current)).treasury?.yes.count,
    ).toBe(1);
    await db.query(`DELETE FROM voter_impact_history;UPDATE tx SET block_id=4,block_index=1,valid_contract=true WHERE id=5;
      UPDATE voting_procedure SET invalid=NULL WHERE tx_id=5`);
    expect(
      (await store.load('stake_test456', current)).treasury?.no.count,
    ).toBe(1);
    await db.query(`DELETE FROM voter_impact_history;DELETE FROM gov_action_proposal;
      INSERT INTO gov_action_proposal(id,tx_id,index,type,expiration)
      SELECT n,2,n,v,20 FROM unnest(ARRAY['HardForkInitiation','NewCommittee','NewConstitution','InfoAction','NoConfidence','ParameterChange','TreasuryWithdrawals']) WITH ORDINALITY AS t(v,n)`);
    const result = await store.load('stake_test456', current);
    expect(result.byType?.map((row) => row.total)).toEqual([
      1, 1, 1, 1, 1, 1, 1,
    ]);
    expect(result.treasury?.total.count).toBe(0);
  });
  it('repairs missing lifecycle fields without rewriting unchanged proposal rows', async () => {
    await db.query('UPDATE proposals SET ratified_epoch=99');
    const result = await store.load('stake_test456', current);
    expect(result.treasury?.no.count).toBe(1);
    expect(
      await db.query('SELECT ratified_epoch,enacted_epoch FROM proposals'),
    ).toEqual([{ ratified_epoch: 99, enacted_epoch: 7 }]);
    const [before] = await db.query<{ version: string }[]>(
      'SELECT xmin::text AS version FROM proposals',
    );
    await db.query('DELETE FROM voter_impact_history');
    expect(
      (await store.load('stake_test456', current)).treasury?.no.count,
    ).toBe(1);
    const [after] = await db.query<{ version: string }[]>(
      'SELECT xmin::text AS version FROM proposals',
    );
    expect(after.version).toBe(before.version);
  });
  it('reverses and reapplies only its own schema', async () => {
    const r = db.createQueryRunner();
    try {
      await migration.down(r);
      await migration.up(r);
    } finally {
      await r.release();
    }
    expect(await db.query('SELECT * FROM voter_impact_history')).toEqual([]);
  });
});
