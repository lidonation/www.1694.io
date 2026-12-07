import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { Cip179Surveys1796425200000 } from '../../../backend/src/migrations/1796425200000-Cip179Surveys';
import { NOTE_KEY_LABEL, dbSyncChain } from './chain-source';
import {
  CIP179_FIXTURES,
  Encodable,
  encodeCbor,
  filled,
  fromHex,
} from './cip179.fixtures';
import { Cip179Indexer, DEFAULT_OPTIONS } from './indexer';

const url = process.env.CIP179_TEST_DATABASE_URL;
const schema = `cip179_${process.pid}`;

const DBSYNC = `CREATE TABLE meta(network_name text);
  CREATE TABLE block(id bigint PRIMARY KEY, hash bytea UNIQUE, slot_no bigint, epoch_no integer);
  CREATE TABLE tx(id bigint PRIMARY KEY, hash bytea, block_id bigint REFERENCES block ON DELETE CASCADE, block_index integer,
    invalid_before numeric, invalid_hereafter numeric, valid_contract boolean DEFAULT true);
  CREATE TABLE tx_metadata(id bigserial, key numeric, bytes bytea, tx_id bigint REFERENCES tx ON DELETE CASCADE);
  CREATE TABLE extra_key_witness(id bigserial, hash bytea, tx_id bigint REFERENCES tx ON DELETE CASCADE);
  CREATE TABLE script(id bigserial, tx_id bigint, hash bytea, type text, json jsonb);
  CREATE TABLE gov_action_proposal(id bigint PRIMARY KEY, tx_id bigint, index bigint, expiration integer);
  CREATE TABLE drep_hash(id bigint PRIMARY KEY, raw bytea, view text, has_script boolean);
  CREATE TABLE pool_hash(id bigint PRIMARY KEY, hash_raw bytea, view text);
  CREATE TABLE committee_hash(id bigint PRIMARY KEY, raw bytea, has_script boolean);
  CREATE TABLE voting_procedure(id bigserial, tx_id bigint REFERENCES tx ON DELETE CASCADE, index integer, gov_action_proposal_id bigint,
    voter_role text, committee_voter bigint, drep_voter bigint, pool_voter bigint, vote text, invalid bigint);
  CREATE TABLE drep_registration(id bigserial, tx_id bigint, cert_index integer, deposit bigint, drep_hash_id bigint);
  CREATE TABLE pool_update(id bigserial, hash_id bigint, cert_index integer, active_epoch_no bigint, registered_tx_id bigint);
  CREATE TABLE pool_retire(id bigserial, hash_id bigint, cert_index integer, announced_tx_id bigint, retiring_epoch integer);
  CREATE TABLE committee_registration(id bigserial, tx_id bigint, cert_index integer, cold_key_id bigint, hot_key_id bigint);
  CREATE TABLE committee_de_registration(id bigserial, tx_id bigint, cert_index integer, cold_key_id bigint);
  CREATE TABLE committee_member(id bigserial, committee_id bigint, committee_hash_id bigint, expiration_epoch numeric);
  CREATE TABLE epoch_state(id bigserial, committee_id bigint, epoch_no integer);
  CREATE TABLE stake_address(id bigint PRIMARY KEY, hash_raw bytea UNIQUE, view text);
  CREATE TABLE stake_registration(id bigserial, addr_id bigint, cert_index integer, tx_id bigint);
  CREATE TABLE stake_deregistration(id bigserial, addr_id bigint, cert_index integer, tx_id bigint);
  CREATE TABLE delegation(id bigserial, addr_id bigint, cert_index integer, pool_hash_id bigint, tx_id bigint);
  CREATE TABLE delegation_vote(id bigserial, addr_id bigint, cert_index integer, drep_hash_id bigint, tx_id bigint);
  CREATE TABLE proposals(id text PRIMARY KEY, tx_hash text, cert_index integer, expiration_epoch integer);
  CREATE TABLE proposal_metadata(proposal_id text PRIMARY KEY, anchor_check text, json_metadata jsonb);
  INSERT INTO meta VALUES ('preview')`;

const OWNER = 'cd'.repeat(28);
const ALICE = 'a1'.repeat(28);
const BOB = 'b0'.repeat(28);
const CAROL = 'c0'.repeat(28);
const DREP = 'd0'.repeat(28);
const ACTION_TX = 'aa'.repeat(32);
const hex = (h: string) => Buffer.from(h, 'hex');

describe.skipIf(!url)('CIP-179 index on PostgreSQL', () => {
  let db: DataSource;
  let nextBlock = 1;
  let nextTx = 1;
  const q = (sql: string, params?: unknown[]) => db.query(sql, params);

  const block = async (
    slot: number,
    epoch: number,
    hash = filled((nextBlock % 250).toString(16).padStart(2, '0'), 32),
  ) => {
    const id = nextBlock++;
    await q('INSERT INTO block VALUES ($1,$2,$3,$4)', [
      id,
      Buffer.from(hash),
      slot,
      epoch,
    ]);
    return id;
  };
  const tx = async (
    blockId: number,
    index: number,
    o: {
      label17?: string | Uint8Array;
      noteKey?: Encodable;
      signers?: string[];
      before?: number;
      hereafter?: number;
    } = {},
  ) => {
    const id = nextTx++;
    const hash = id.toString(16).padStart(64, '0');
    await q('INSERT INTO tx VALUES ($1,$2,$3,$4,$5,$6,true)', [
      id,
      hex(hash),
      blockId,
      index,
      o.before ?? null,
      o.hereafter ?? null,
    ]);
    if (o.label17 !== undefined)
      await q('INSERT INTO tx_metadata(key, bytes, tx_id) VALUES (17,$1,$2)', [
        Buffer.from(
          typeof o.label17 === 'string' ? fromHex(o.label17) : o.label17,
        ),
        id,
      ]);
    if (o.noteKey !== undefined)
      await q('INSERT INTO tx_metadata(key, bytes, tx_id) VALUES ($1,$2,$3)', [
        NOTE_KEY_LABEL,
        Buffer.from(encodeCbor(o.noteKey)),
        id,
      ]);
    for (const s of o.signers ?? [])
      await q('INSERT INTO extra_key_witness(hash, tx_id) VALUES ($1,$2)', [
        hex(s),
        id,
      ]);
    return { id, hash };
  };
  const definition = (endEpoch = 12, roles: number[] = [0, 3]) =>
    encodeCbor([
      0,
      [
        new Map<number, Encodable>([
          [0, 5],
          [1, [0, hex(OWNER)]],
          [2, 'Treasury withdrawal X'],
          [3, ['Do you support', ' this action?']],
          [4, roles],
          [5, endEpoch],
          [6, [0]],
          [7, [[1, 'Yes, No or Abstain', ['Yes', 'No', 'Abstain'], 1]]],
        ]),
      ],
    ]);
  const answer = (
    survey: string,
    credential: string,
    option: number,
    role = 3,
  ): Map<number, Encodable> =>
    new Map<number, Encodable>([
      [0, 5],
      [1, [hex(survey), 0]],
      [2, role],
      [3, [0, hex(credential)]],
      [4, [[1, 0, option]]],
    ]);
  const responses = (...items: Map<number, Encodable>[]) =>
    encodeCbor([1, items]);
  const stakeholder = async (credential: string, txId: number, id: number) => {
    await q('INSERT INTO stake_address VALUES ($1,$2,$3)', [
      id,
      hex('e0' + credential),
      `stake_test${id}`,
    ]);
    await q(
      'INSERT INTO stake_registration(addr_id, cert_index, tx_id) VALUES ($1,0,$2)',
      [id, txId],
    );
    await q(
      'INSERT INTO delegation_vote(addr_id, cert_index, drep_hash_id, tx_id) VALUES ($1,1,1,$2)',
      [id, txId],
    );
  };
  const indexer = (options = {}) =>
    new Cip179Indexer(q, dbSyncChain(q as never, 'preview'), {
      ...DEFAULT_OPTIONS,
      windowTxIds: 3n,
      ...options,
    });
  type Row = Record<string, unknown>;
  const rows = (sql: string, params?: unknown[]): Promise<Row[]> =>
    q(sql, params);
  type Decided = {
    tx: string;
    i: number;
    counted: boolean;
    reason: string | null;
    proof: string | null;
    latest: boolean;
    phase: string;
  };
  const decisions = (): Promise<Decided[]> =>
    q(
      `SELECT substr(tx_hash, 61) AS tx, response_index AS i, counted, exclusion_reason AS reason, proof, is_latest AS latest, phase
       FROM cip179_responses ORDER BY tx_hash, response_index`,
    );

  /** Survey in block 1; Alice and Bob are registered, delegated stakeholders. */
  const surveyed = async () => {
    const b0 = await block(50, 9);
    const setup = await tx(b0, 0);
    await stakeholder(ALICE, setup.id, 1);
    await stakeholder(BOB, setup.id, 2);
    const b1 = await block(100, 10);
    return tx(b1, 0, { label17: definition(), signers: [OWNER] });
  };

  beforeAll(async () => {
    const scoped = new URL(url);
    scoped.searchParams.set('options', `-csearch_path=${schema}`);
    db = await new DataSource({
      type: 'postgres',
      url: scoped.toString(),
    }).initialize();
  });
  beforeEach(async () => {
    nextBlock = 1;
    nextTx = 1;
    await q(`DROP SCHEMA IF EXISTS ${schema} CASCADE; CREATE SCHEMA ${schema}`);
    const runner = db.createQueryRunner();
    await new Cip179Surveys1796425200000().up(runner);
    await runner.release();
    await q(DBSYNC);
  });
  afterAll(async () => {
    if (db?.isInitialized) {
      await q(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await db.destroy();
    }
  });

  it('indexes a definition with questions and counts proven answers, newest per credential winning', async () => {
    const survey = await surveyed();
    const b2 = await block(200, 11);
    await tx(b2, 0, {
      label17: responses(answer(survey.hash, ALICE, 0)),
      signers: [ALICE],
    });
    await tx(b2, 1, {
      label17: responses(answer(survey.hash, ALICE, 1)),
      signers: [ALICE],
    });
    await tx(b2, 2, {
      label17: responses(
        answer(survey.hash, BOB, 0),
        answer(survey.hash, BOB, 2),
      ),
      signers: [BOB],
    });

    const result = await indexer().run();
    expect(result).toMatchObject({
      status: 'indexed',
      rows: 4,
      caughtUp: true,
    });
    expect(
      await rows(
        'SELECT valid, owner_proven, title, description, eligible_roles, end_epoch, spec_version FROM cip179_surveys',
      ),
    ).toEqual([
      {
        valid: true,
        owner_proven: true,
        title: 'Treasury withdrawal X',
        description: 'Do you support this action?',
        eligible_roles: [0, 3],
        end_epoch: 12,
        spec_version: 5,
      },
    ]);
    expect(
      await rows(
        'SELECT question_index, type_tag, required, options, spec_version FROM cip179_questions',
      ),
    ).toEqual([
      {
        question_index: 0,
        type_tag: 1,
        required: true,
        options: ['Yes', 'No', 'Abstain'],
        spec_version: 5,
      },
    ]);
    expect(await decisions()).toEqual([
      {
        tx: '0003',
        i: 0,
        counted: true,
        reason: null,
        proof: 'required_signers',
        latest: false,
        phase: 'provisional',
      },
      {
        tx: '0004',
        i: 0,
        counted: true,
        reason: null,
        proof: 'required_signers',
        latest: true,
        phase: 'provisional',
      },
      {
        tx: '0005',
        i: 0,
        counted: true,
        reason: null,
        proof: 'required_signers',
        latest: false,
        phase: 'provisional',
      },
      {
        tx: '0005',
        i: 1,
        counted: true,
        reason: null,
        proof: 'required_signers',
        latest: true,
        phase: 'provisional',
      },
    ]);
  });

  it('excludes answers without a required signer, with an unheld or ineligible role, or after the end epoch', async () => {
    const survey = await surveyed();
    const b2 = await block(200, 11);
    await tx(b2, 0, { label17: responses(answer(survey.hash, ALICE, 0)) });
    await tx(b2, 1, {
      label17: responses(answer(survey.hash, CAROL, 0)),
      signers: [CAROL],
    });
    await tx(b2, 2, {
      label17: responses(answer(survey.hash, ALICE, 0, 0)),
      signers: [ALICE],
    });
    await tx(b2, 3, {
      label17: responses(answer(survey.hash, ALICE, 0, 1)),
      signers: [ALICE],
    });
    const b3 = await block(400, 13);
    await tx(b3, 0, {
      label17: responses(answer(survey.hash, BOB, 0)),
      signers: [BOB],
    });
    await tx(b3, 1, { label17: 'a1' });

    await indexer().run();
    expect((await decisions()).map((d) => d.reason)).toEqual([
      'no_proof',
      'role_not_held',
      'role_not_held',
      'role_not_eligible',
      'after_end_epoch',
    ]);
    expect(
      await rows(
        "SELECT status, reason FROM cip179_payloads WHERE tx_hash LIKE '%0008'",
      ),
    ).toEqual([{ status: 'malformed', reason: 'truncated' }]);
  });

  it('proves a DRep answer by a vote on a linked action, and only a linked one', async () => {
    const survey = await surveyed();
    await q("INSERT INTO drep_hash VALUES (1, $1, 'drep1', false)", [
      hex(DREP),
    ]);
    await q(
      'INSERT INTO drep_registration(tx_id, cert_index, deposit, drep_hash_id) VALUES (1,0,500000000,1)',
    );
    const b2 = await block(150, 10);
    const action = await tx(b2, 0);
    await q('UPDATE tx SET hash = $1 WHERE id = $2', [
      hex(ACTION_TX),
      action.id,
    ]);
    await q('INSERT INTO gov_action_proposal VALUES (1,$1,0,12),(2,$1,1,12)', [
      action.id,
    ]);
    await q(
      "INSERT INTO proposals VALUES ('gov_action1', $1, 0, 12), ('gov_action2', $1, 1, 13)",
      [ACTION_TX],
    );
    const link = (surveyIndex: unknown) =>
      JSON.stringify({
        body: {
          title: 'x',
          cip179: {
            specVersion: 5,
            kind: 'survey-link',
            surveyTxId: survey.hash.toUpperCase(),
            surveyIndex,
          },
        },
      });
    await q(
      "INSERT INTO proposal_metadata VALUES ('gov_action1','match',$1), ('gov_action2','match',$2)",
      [link(0), link(0)],
    );

    const b3 = await block(200, 11);
    const bound = await tx(b3, 0, {
      label17: responses(answer(survey.hash, DREP, 0, 0)),
    });
    await q(
      "INSERT INTO voting_procedure(tx_id, index, gov_action_proposal_id, voter_role, drep_voter, vote) VALUES ($1,0,1,'DRep',1,'Yes')",
      [bound.id],
    );
    const unlinked = await tx(b3, 1, {
      label17: responses(answer(survey.hash, DREP, 1, 0)),
    });
    await q(
      "INSERT INTO voting_procedure(tx_id, index, gov_action_proposal_id, voter_role, drep_voter, vote) VALUES ($1,0,2,'DRep',1,'No')",
      [unlinked.id],
    );

    await indexer().run();
    expect(
      await rows(
        'SELECT proposal_id, valid, invalid_reason FROM cip179_action_links ORDER BY proposal_id',
      ),
    ).toEqual([
      { proposal_id: 'gov_action1', valid: true, invalid_reason: null },
      {
        proposal_id: 'gov_action2',
        valid: false,
        invalid_reason: 'end_epoch_mismatch',
      },
    ]);
    expect(
      (await decisions()).map((d) => [d.counted, d.reason, d.proof, d.latest]),
    ).toEqual([
      [true, null, 'vote_binding', true],
      [false, 'no_proof', null, false],
    ]);
  });

  it('accepts a native-script owner inside the validity interval and honours an owner cancellation', async () => {
    const SCRIPT = '5c'.repeat(28);
    await q(
      "INSERT INTO script(hash, type, json) VALUES ($1, 'timelock', $2)",
      [
        hex(SCRIPT),
        JSON.stringify({
          type: 'all',
          scripts: [
            { type: 'sig', keyHash: OWNER },
            { type: 'before', slot: 500 },
          ],
        }),
      ],
    );
    const b0 = await block(50, 9);
    await stakeholder(ALICE, (await tx(b0, 0)).id, 1);
    const scripted = encodeCbor([
      0,
      [
        new Map<number, Encodable>([
          [0, 5],
          [1, [1, hex(SCRIPT)]],
          [2, 't'],
          [3, 'd'],
          [4, [3]],
          [5, 12],
          [6, [0]],
          [7, [[1, 'q', ['a', 'b']]]],
        ]),
      ],
    ]);
    const b1 = await block(100, 10);
    const survey = await tx(b1, 0, {
      label17: scripted,
      signers: [OWNER],
      hereafter: 400,
    });
    const late = await tx(b1, 1, {
      label17: scripted,
      signers: [OWNER],
      hereafter: 600,
    });
    const b2 = await block(200, 11);
    await tx(b2, 0, {
      label17: responses(answer(survey.hash, ALICE, 0)),
      signers: [ALICE],
    });
    const cancel = (ref: string) => encodeCbor([2, [[hex(ref), 0]]]);
    await tx(b2, 1, { label17: cancel(late.hash), signers: [ALICE] });
    await tx(b2, 2, {
      label17: cancel(survey.hash),
      signers: [OWNER],
      hereafter: 450,
    });

    await indexer().run();
    expect(
      await rows(
        'SELECT substr(tx_hash, 61) AS tx, valid, invalid_reason, cancelled_tx_hash IS NOT NULL AS cancelled FROM cip179_surveys ORDER BY tx_hash',
      ),
    ).toEqual([
      { tx: '0002', valid: true, invalid_reason: null, cancelled: true },
      {
        tx: '0003',
        valid: false,
        invalid_reason: 'owner_not_proven',
        cancelled: false,
      },
    ]);
    expect(
      await rows(
        'SELECT substr(tx_hash, 61) AS tx, valid, invalid_reason FROM cip179_cancellations ORDER BY tx_hash',
      ),
    ).toEqual([
      { tx: '0005', valid: false, invalid_reason: 'owner_not_proven' },
      { tx: '0006', valid: true, invalid_reason: null },
    ]);
    expect((await decisions()).map((d) => d.reason)).toEqual([
      'survey_cancelled',
    ]);
  });

  it('re-checks roles once the end epoch has passed and marks the decision final', async () => {
    const survey = await surveyed();
    const b2 = await block(200, 11);
    await tx(b2, 0, {
      label17: responses(answer(survey.hash, ALICE, 0)),
      signers: [ALICE],
    });
    await tx(b2, 1, {
      label17: responses(answer(survey.hash, BOB, 1)),
      signers: [BOB],
    });
    await indexer().run();
    expect((await decisions()).map((d) => d.phase)).toEqual([
      'provisional',
      'provisional',
    ]);

    const b3 = await block(300, 12);
    const leave = await tx(b3, 0);
    await q(
      'INSERT INTO stake_deregistration(addr_id, cert_index, tx_id) VALUES (2,0,$1)',
      [leave.id],
    );
    const b4 = await block(400, 13);
    await tx(b4, 0);
    const result = await indexer().run();
    expect(result.finalized).toBe(1);
    expect(
      (await decisions()).map((d) => [d.counted, d.reason, d.phase]),
    ).toEqual([
      [true, null, 'final'],
      [false, 'role_lost_at_end_epoch', 'final'],
    ]);
  });

  it('re-checks roles at the end epoch when a backfill reads the survey and its answers in different runs', async () => {
    const survey = await surveyed();
    const b2 = await block(200, 11);
    await tx(b2, 0, {
      label17: responses(answer(survey.hash, ALICE, 0)),
      signers: [ALICE],
    });
    await tx(b2, 1, {
      label17: responses(answer(survey.hash, BOB, 1)),
      signers: [BOB],
    });
    const b3 = await block(300, 12);
    const leave = await tx(b3, 0);
    await q(
      'INSERT INTO stake_deregistration(addr_id, cert_index, tx_id) VALUES (2,0,$1)',
      [leave.id],
    );
    const b4 = await block(400, 13);
    await tx(b4, 0);

    const backfill = indexer({ windowTxIds: 2n, maxWindows: 1 });
    expect(await backfill.run()).toMatchObject({ finalized: 0 });
    expect(await rows('SELECT final FROM cip179_surveys')).toEqual([
      { final: false },
    ]);
    await backfill.run();
    expect(await backfill.run()).toMatchObject({
      finalized: 1,
      caughtUp: true,
    });
    expect(
      (await decisions()).map((d) => [d.counted, d.reason, d.phase]),
    ).toEqual([
      [true, null, 'final'],
      [false, 'role_lost_at_end_epoch', 'final'],
    ]);
  });

  it('drops rows from a block db-sync rolls back while the run is reading', async () => {
    const survey = await surveyed();
    const b2 = await block(200, 11);
    await tx(b2, 0, {
      label17: responses(answer(survey.hash, ALICE, 0)),
      signers: [ALICE],
    });
    const b3 = await block(210, 11, filled('77', 32));
    await tx(b3, 0, {
      label17: responses(answer(survey.hash, ALICE, 1)),
      signers: [ALICE],
    });
    const chain = dbSyncChain(q as never, 'preview');
    let rolledBack = false;
    const racing = {
      ...chain,
      async metadata(after: bigint, upTo: bigint) {
        const read = await chain.metadata(after, upTo);
        if (!rolledBack && read.some((r) => r.blockHash === '77'.repeat(32))) {
          rolledBack = true;
          await q('DELETE FROM block WHERE id = $1', [b3]);
        }
        return read;
      },
    };
    await new Cip179Indexer(q, racing, {
      ...DEFAULT_OPTIONS,
      windowTxIds: 100n,
    }).run();

    expect(rolledBack).toBe(true);
    expect((await decisions()).map((d) => [d.tx, d.latest])).toEqual([
      ['0003', true],
    ]);
    expect(
      await rows(
        'SELECT count(*)::int AS n FROM cip179_payloads WHERE block_hash = $1',
        ['77'.repeat(32)],
      ),
    ).toEqual([{ n: 0 }]);
    expect(
      await rows(
        'SELECT tx_id::int AS tx, block_hash = $1 AS kept FROM cip179_index_state',
        ['03'.repeat(32)],
      ),
    ).toEqual([{ tx: 3, kept: true }]);
  });

  it('fetches the external survey document outside the run, and retries a failed fetch', async () => {
    const b1 = await block(100, 10);
    await tx(b1, 0, {
      label17: encodeCbor([
        0,
        [
          new Map<number, Encodable>([
            [0, 5],
            [1, [0, hex(OWNER)]],
            [2, ''],
            [3, ''],
            [4, [0]],
            [5, 12],
            [6, [0]],
            [7, [[1, '', 3]]],
            [8, ['https://example.org/survey.json', filled('ab', 32)]],
          ]),
        ],
      ]),
      signers: [OWNER],
    });
    const fetched: string[] = [];
    let fail = true;
    const index = new Cip179Indexer(
      q,
      dbSyncChain(q as never, 'preview'),
      DEFAULT_OPTIONS,
      (url, hash) => {
        fetched.push(`${url} ${hash}`);
        return fail
          ? Promise.reject(new Error('deferred'))
          : Promise.resolve({
              check: 'match' as const,
              json: { title: 'Budget\u0000' },
            });
      },
    );
    await index.run();
    expect(fetched).toEqual([]);

    expect(await index.fetchContents()).toBe(0);
    expect(await rows('SELECT content_check FROM cip179_surveys')).toEqual([
      { content_check: null },
    ]);
    fail = false;
    expect(await index.fetchContents()).toBe(1);
    expect(fetched).toEqual([
      `https://example.org/survey.json ${'ab'.repeat(32)}`,
      `https://example.org/survey.json ${'ab'.repeat(32)}`,
    ]);
    expect(
      await rows('SELECT content_check, content_json FROM cip179_surveys'),
    ).toEqual([
      { content_check: 'match', content_json: { title: 'Budget\uFFFD' } },
    ]);
  });

  it('removes rows from rolled-back blocks and recomputes the survey', async () => {
    const survey = await surveyed();
    const b2 = await block(200, 11);
    await tx(b2, 0, {
      label17: responses(answer(survey.hash, ALICE, 0)),
      signers: [ALICE],
    });
    const b3 = await block(210, 11, filled('77', 32));
    await tx(b3, 0, {
      label17: responses(answer(survey.hash, ALICE, 1)),
      signers: [ALICE],
    });
    await indexer().run();
    expect((await decisions()).map((d) => d.latest)).toEqual([false, true]);

    await q('DELETE FROM block WHERE id = $1', [b3]);
    const fork = await block(212, 11, filled('88', 32));
    await tx(fork, 0);
    const result = await indexer().run();
    expect(result.rolledBackBlocks).toBe(1);
    expect((await decisions()).map((d) => [d.tx, d.latest])).toEqual([
      ['0003', true],
    ]);
    expect(
      await rows(
        'SELECT count(*)::int AS n FROM cip179_payloads WHERE block_hash = $1',
        ['77'.repeat(32)],
      ),
    ).toEqual([{ n: 0 }]);
  });

  it('keeps the newest signed note key per registered DRep', async () => {
    await q("INSERT INTO drep_hash VALUES (1, $1, 'drep1', false)", [
      hex(DREP),
    ]);
    await q(
      'INSERT INTO drep_registration(tx_id, cert_index, deposit, drep_hash_id) VALUES (1,0,500000000,1)',
    );
    const announce = (key: string, version: number) =>
      new Map<number, Encodable>([
        [0, 1],
        [1, [0, hex(DREP)]],
        [2, filled(key, 32)],
        [3, version],
      ]);
    const b1 = await block(100, 10);
    await tx(b1, 0);
    await tx(b1, 1, { noteKey: announce('11', 1), signers: [DREP] });
    await tx(b1, 2, { noteKey: announce('22', 2), signers: [DREP] });
    await tx(b1, 3, { noteKey: announce('33', 3) });
    await indexer().run();
    expect(
      await rows(
        'SELECT key_version, valid, invalid_reason, is_latest FROM note_key_announcements ORDER BY tx_index',
      ),
    ).toEqual([
      { key_version: 1, valid: true, invalid_reason: null, is_latest: false },
      { key_version: 2, valid: true, invalid_reason: null, is_latest: true },
      {
        key_version: 3,
        valid: false,
        invalid_reason: 'no_proof',
        is_latest: false,
      },
    ]);
  });

  it('keeps indexing past hostile values: NUL text, oversized numbers, broken links', async () => {
    const hostile = (title: string, endEpoch: Encodable) =>
      encodeCbor([
        0,
        [
          new Map<number, Encodable>([
            [0, 5],
            [1, [0, hex(OWNER)]],
            [2, title],
            [3, 'd'],
            [4, [3]],
            [5, endEpoch],
            [6, [0]],
            [7, [[1, 'q\u0000', ['a\u0000', 'b']]]],
          ]),
        ],
      ]);
    const b1 = await block(100, 10);
    const nul = await tx(b1, 0, {
      label17: hostile('a\u0000b', 12),
      signers: [OWNER],
    });
    await tx(b1, 1, { label17: hostile('big', 2n ** 40n), signers: [OWNER] });
    await q(
      "INSERT INTO proposals VALUES ('gov_bad', 'not-a-hash', 0, 12), ('gov_huge', $1, 0, 12)",
      [ACTION_TX],
    );
    await q(
      "INSERT INTO proposal_metadata VALUES ('gov_bad','match',$1), ('gov_huge','match',$2)",
      [
        JSON.stringify({
          body: {
            cip179: {
              specVersion: 5,
              kind: 'survey-link',
              surveyTxId: nul.hash,
              surveyIndex: 0,
            },
          },
        }),
        JSON.stringify({
          body: {
            cip179: {
              specVersion: 5,
              kind: 'survey-link',
              surveyTxId: nul.hash,
              surveyIndex: 1e12,
            },
          },
        }),
      ],
    );

    expect((await indexer().run()).status).toBe('indexed');
    expect(
      await rows(
        'SELECT title, valid, invalid_reason FROM cip179_surveys ORDER BY tx_index',
      ),
    ).toEqual([
      { title: 'a\uFFFDb', valid: true, invalid_reason: null },
      { title: null, valid: false, invalid_reason: 'malformed' },
    ]);
    expect(await rows('SELECT prompt, options FROM cip179_questions')).toEqual([
      { prompt: 'q\uFFFD', options: ['a\uFFFD', 'b'] },
    ]);
    expect(
      await rows('SELECT proposal_id, invalid_reason FROM cip179_action_links'),
    ).toEqual([{ proposal_id: 'gov_huge', invalid_reason: 'malformed_link' }]);
  });

  it('leaves unchanged decisions alone on the next run', async () => {
    const survey = await surveyed();
    const b2 = await block(200, 11);
    await tx(b2, 0, {
      label17: responses(answer(survey.hash, ALICE, 0)),
      signers: [ALICE],
    });
    await indexer().run();
    const [first] = await rows('SELECT decided_at FROM cip179_responses');
    await tx(b2, 1, {
      label17: responses(answer(survey.hash, BOB, 1)),
      signers: [BOB],
    });
    await indexer().run();
    expect(
      await rows(
        "SELECT decided_at FROM cip179_responses WHERE tx_hash LIKE '%0003'",
      ),
    ).toEqual([first]);
    expect((await decisions()).map((d) => d.counted)).toEqual([true, true]);
  });

  it('reads the CIP example CBOR straight from tx_metadata bytes', async () => {
    const b1 = await block(100, 400);
    await tx(b1, 0, {
      label17: CIP179_FIXTURES['readme-multi-select-ranking'],
      signers: [OWNER],
    });
    await indexer().run();
    expect(await rows('SELECT valid, title FROM cip179_surveys')).toEqual([
      { valid: true, title: 'Dijkstra hard-fork CIP shortlist' },
    ]);
    expect(
      await rows(
        'SELECT type_tag FROM cip179_questions ORDER BY question_index',
      ),
    ).toEqual([{ type_tag: 2 }, { type_tag: 3 }]);
  });
});
