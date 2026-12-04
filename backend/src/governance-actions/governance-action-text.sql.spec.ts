import { afterAll, beforeAll, expect, test } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { ACTION_RECORD_SQL } from './governance-action-record.sql';
import {
  ABSTRACT_SQL,
  MOTIVATION_SQL,
  RATIONALE_SQL,
} from './governance-actions.sql';
const url = process.env.GOVERNANCE_ACTIONS_TEST_DATABASE_URL;
let db: DataSource;
let runner: QueryRunner;
beforeAll(async () => {
  if (!url) return;
  db = await new DataSource({ type: 'postgres', url }).initialize();
  runner = db.createQueryRunner();
  await runner.connect();
  await runner.query(`CREATE TEMP TABLE proposal_metadata (proposal_id text, url text, hash text, json_metadata jsonb, error jsonb, anchor_check text);
    CREATE TEMP TABLE proposals (id text,tx_hash text,cert_index integer,governance_type text,deposit_lovelace bigint,return_stake_address text,block_time timestamptz,submission_epoch integer,expiration_epoch integer,ratified_epoch integer,enacted_epoch integer,expired_epoch integer,dropped_epoch integer,withdrawal_total_lovelace bigint,facts_version integer);
    CREATE TEMP TABLE proposal_withdrawals (proposal_id text,stake_address text,amount_lovelace bigint,is_script boolean);
    CREATE TEMP TABLE governance_epochs (epoch_no integer,start_time timestamptz,end_time timestamptz);
    CREATE TEMP TABLE cardano_sync_completion (scope text,finished_at timestamptz,epoch integer);`);
});
afterAll(async () => {
  await runner?.release();
  if (db?.isInitialized) await db.destroy();
});
test.skipIf(!url).each([
  ['match', null],
  [null, null],
  ['mismatch', null],
  ['unreachable', null],
  ['match', { message: 'private error' }],
])(
  'full narrative SQL preserves readable strings only: %s %s',
  async (state, error) => {
    const abstract = 'Abstract '.repeat(4000);
    const motivation = 'Motivation '.repeat(6000);
    const rationale = 'Rationale final paragraph';
    await runner.query('TRUNCATE proposal_metadata');
    await runner.query(
      'INSERT INTO proposal_metadata(json_metadata,error,anchor_check) VALUES ($1,$2,$3)',
      [
        { body: { abstract, motivation: { '@value': motivation }, rationale } },
        error,
        state,
      ],
    );
    const rows = (await runner.query(
      `SELECT ${ABSTRACT_SQL} AS abstract, ${MOTIVATION_SQL} AS motivation, ${RATIONALE_SQL} AS rationale FROM proposal_metadata m`,
    )) as unknown[];
    const readable = error === null && (state === null || state === 'match');
    expect(rows).toEqual([
      {
        abstract: readable ? abstract : null,
        motivation: readable ? motivation : null,
        rationale: readable ? rationale : null,
      },
    ]);
  },
);
test.skipIf(!url)(
  'missing or malformed narrative is absent, never serialized as raw metadata',
  async () => {
    await runner.query('TRUNCATE proposal_metadata');
    await runner.query(
      "INSERT INTO proposal_metadata(json_metadata,error,anchor_check) VALUES ($1,null,'match')",
      [
        {
          body: {
            motivation: { '@value': 12 },
            rationale: ['not a narrative'],
          },
        },
      ],
    );
    expect(
      await runner.query(
        `SELECT ${MOTIVATION_SQL} AS motivation, ${RATIONALE_SQL} AS rationale FROM proposal_metadata m`,
      ),
    ).toEqual([{ motivation: null, rationale: null }]);
  },
);

test.skipIf(!url)(
  'detail record query includes the complete narrative fields',
  async () => {
    await runner.query('TRUNCATE proposal_metadata, proposals');
    await runner.query(
      `INSERT INTO proposals(id,tx_hash,cert_index,governance_type,expiration_epoch) VALUES ('action','hash',0,'info_action',103)`,
    );
    await runner.query(
      `INSERT INTO proposal_metadata(proposal_id,json_metadata,anchor_check) VALUES ('action',$1,'match')`,
      [
        {
          body: {
            abstract: 'Complete abstract',
            motivation: 'Complete motivation',
            rationale: { '@value': 'Complete rationale' },
          },
        },
      ],
    );
    const rows = (await runner.query(ACTION_RECORD_SQL, [
      100,
      'hash',
      0,
    ])) as unknown[];
    expect(rows).toEqual([
      expect.objectContaining({
        abstract: 'Complete abstract',
        motivation: 'Complete motivation',
        rationale: 'Complete rationale',
      }),
    ]);
  },
);
