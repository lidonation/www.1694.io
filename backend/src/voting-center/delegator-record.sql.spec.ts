import { afterAll, beforeAll, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { RECORD_VOTES_SQL } from './delegator-record.sql';

const url = process.env.METRICS_TEST_DATABASE_URL;
let db: DataSource;
const schema = `record585_${process.pid}`;
beforeAll(async () => {
  if (!url) return;
  const scoped = new URL(url);
  scoped.searchParams.set('options', `-csearch_path=${schema}`);
  db = await new DataSource({
    type: 'postgres',
    url: scoped.toString(),
  }).initialize();
  await db.query(`CREATE SCHEMA ${schema};
    CREATE TABLE block(id bigint,slot_no bigint,epoch_no integer,time timestamp);
    CREATE TABLE tx(id bigint,hash bytea,block_id bigint,block_index integer,valid_contract boolean);
    CREATE TABLE gov_action_proposal(id bigint,tx_id bigint,index integer,ratified_epoch integer,enacted_epoch integer,expired_epoch integer,dropped_epoch integer,expiration integer);
    CREATE TABLE voting_procedure(index integer,tx_id bigint,drep_voter bigint,gov_action_proposal_id bigint,voter_role text,invalid text,vote text,voting_anchor_id bigint);
    CREATE TABLE drep_hash(id bigint,view text);
    CREATE TABLE voting_anchor(id bigint,url text);
    INSERT INTO block VALUES(1,10,5,now()),(2,20,5,now()),(3,30,5,now()),(4,40,6,now());
    INSERT INTO tx VALUES(1,decode(repeat('a',64),'hex'),1,0,true),(2,NULL,2,0,true),(3,NULL,3,2,true),(4,NULL,4,0,true);
    INSERT INTO gov_action_proposal VALUES(1,1,0,NULL,NULL,NULL,NULL,6),(2,1,1,NULL,NULL,NULL,NULL,7);
    INSERT INTO drep_hash VALUES(1,'old'),(2,'new');
    INSERT INTO voting_anchor VALUES(1,'ipfs://fixture');
    INSERT INTO voting_procedure VALUES(0,2,1,1,'DRep',NULL,'Abstain',1),
      (0,3,1,1,'DRep',NULL,'No',NULL),(0,2,2,1,'DRep',NULL,'Yes',NULL),
      (0,4,2,1,'DRep','invalid','Yes',NULL),(0,3,2,2,'DRep',NULL,'Yes',NULL)`);
});
afterAll(async () => {
  if (!db) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});
it.skipIf(!url)(
  'uses the vote inside the delegation period, including an intra-epoch redelegation',
  async () => {
    const hash = 'a'.repeat(64);
    const periods = [
      {
        id: 'first',
        drep: 'old',
        start_slot: '10',
        start_tx: 0,
        end_slot: '30',
        end_tx: 1,
      },
      {
        id: 'second',
        drep: 'new',
        start_slot: '30',
        start_tx: 1,
        end_slot: null,
        end_tx: null,
      },
    ];
    const rows = await db.query<unknown[]>(RECORD_VOTES_SQL, [
      [`${hash}#0`, `${hash}#1`],
      JSON.stringify(periods),
      '40',
      6,
    ]);
    expect(rows).toEqual([
      {
        action: `${hash}#0`,
        period: 'first',
        vote: 'abstain',
        rationale: 'ipfs://fixture',
        open: true,
      },
      {
        action: `${hash}#1`,
        period: 'second',
        vote: 'yes',
        rationale: null,
        open: true,
      },
    ]);
  },
);
