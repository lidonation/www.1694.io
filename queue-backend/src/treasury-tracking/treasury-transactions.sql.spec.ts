import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Credential,
  RewardAddress,
  ScriptHash,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { DataSource } from 'typeorm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { TreasuryContract1798390000000 } from '../../../backend/src/migrations/1798390000000-TreasuryContract';
import { TreasuryMovements1798410000000 } from '../../../backend/src/migrations/1798410000000-TreasuryMovements';
import { TreasuryBalanceCheck1798420000000 } from '../../../backend/src/migrations/1798420000000-TreasuryBalanceCheck';
import { TreasuryPauseAmounts1798581600000 } from '../../../backend/src/migrations/1798581600000-TreasuryPauseAmounts';
import matches from '../../../backend/src/treasury-matches/data/action-matches-2026-12-27.json';
import {
  RecordedGateway,
  recording,
  type RecordedTransaction,
} from '../../test/treasury-tracking/recorded-gateway';
import { BalanceAlerts } from './balance-alerts';
import { TransactionReader } from './transaction-reader';
import { TransactionSync } from './transaction-sync';
import { TreasuryLedgerStore } from './treasury-ledger.store';
import type { TrackedInstance } from './treasury-ledger.types';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { TreasuryTrackingModule } from './treasury-tracking.module';
import { TreasuryTrackingWorker } from './treasury-tracking.worker';

const url = process.env.BUDGET_TEST_DATABASE_URL;
const intersect1 = '9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619';
const intersect2 = '51486a2f1496d4d3a688a9b111971aa9b731ed045d900b601345ca4e';
const blinkLabs = 'd161c89f';
const ada = 'lovelace';
const usdm =
  'c48cbb3d5e57ed56e276bc45f99ab39abe94e6cd7ac39fb402da47ad0014df105553444d';
const usdcx =
  '1f3aec8bfe7ea4fe14c5f121e2a92e301afe414147860d557cac7e345553444378';
const change =
  'c82a652e81ead02a6d35da1c633fd66e8585d355d2617053059b0e6207952b3a';
const payout =
  'a58458cd9b25c1be615150d7057a70ffa0d46bb5a962bc1d3d12a14c006ea1f1';

const stakeAddress = (script: string) =>
  RewardAddress.new(1, Credential.from_scripthash(ScriptHash.from_hex(script)))
    .to_address()
    .to_bech32();

interface Row {
  instance_id: string;
  tx_hash: string;
  kind: string;
  asset: string | null;
  amount: string | null;
  counterparty: string | null;
  funding_output: string | null;
}

// Each test replays a contract's whole history into Postgres.
vi.setConfig({ testTimeout: 30_000 });

describe.skipIf(!url)('treasury contract transactions (#868, Postgres)', () => {
  const schema = `treasury_movements_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  let gateway: RecordedGateway;
  const run = (reader = new TransactionReader()) =>
    new TransactionSync(reader, new TreasuryLedgerStore(db)).run(
      gateway.source(),
    );

  const track = (only: (id: string) => boolean = () => true) =>
    db.query(
      `INSERT INTO treasury_contract(network,treasury_script_hash,first_action_ref,instance_id,vendor_script_hash,registry_tx,registry_block)
       SELECT 'mainnet',"treasuryScriptHash",$2,"instanceId","vendorScriptHash",$3,1
       FROM json_to_recordset($1) AS i("instanceId" text,"treasuryScriptHash" text,"vendorScriptHash" text)`,
      [
        JSON.stringify(
          gateway.data.instances.filter(({ instanceId }) => only(instanceId)),
        ),
        `${'a'.repeat(64)}#0`,
        'a'.repeat(64),
      ],
    );
  const movements = (where: string, ...values: unknown[]) =>
    db.query<Row[]>(
      `SELECT * FROM treasury_contract_movement WHERE ${where} ORDER BY kind,asset,amount`,
      values,
    );
  const did = async (tx: string) =>
    (await movements('tx_hash LIKE $1', `${tx}%`)).map(
      ({ kind, asset, amount }) => [kind, asset, amount],
    );
  const total = async (instance: string, kind: string, asset = ada) => {
    const [row] = await db.query<{ total: string; txs: number }[]>(
      `SELECT COALESCE(sum(amount),0) AS total,count(DISTINCT tx_hash)::int AS txs
       FROM treasury_contract_movement WHERE instance_id=$1 AND kind=$2 AND asset=$3`,
      [instance, kind, asset],
    );
    return [row.total, row.txs];
  };
  /** Every row of the four tables, with their physical place, so that a rewrite shows. */
  const everything = async () => {
    const tables = [
      'treasury_transaction',
      'treasury_project',
      'treasury_milestone',
      'treasury_contract_movement',
    ];
    const rows = await Promise.all(
      tables.map((table) =>
        db.query<unknown[]>(`SELECT ctid,xmin,* FROM ${table} ORDER BY ctid`),
      ),
    );
    return rows;
  };
  /** The same rows by content only. */
  const content = async () => {
    const tables = [
      'treasury_transaction',
      'treasury_project',
      'treasury_milestone',
      'treasury_contract_movement',
    ];
    return Promise.all(
      tables.map(async (table) =>
        (
          await db.query<{ row: string }[]>(
            `SELECT row_to_json(t)::text AS row FROM ${table} t`,
          )
        )
          .map(({ row }) => row)
          .sort(),
      ),
    );
  };
  const drop = (hash: string) => {
    const recorded = gateway.data.transactions[hash];
    delete gateway.data.transactions[hash];
    return recorded;
  };
  const at = (hash: string) => gateway.data.transactions[hash].tx.block_height;
  /** Transactions that come after this one in one instance's history leave with it. */
  const rollBackTo = (height: number) => {
    const undone: RecordedTransaction[] = [];
    for (const { tx } of Object.values(gateway.data.transactions))
      if (tx.block_height >= height) undone.push(drop(tx.hash));
    return undone;
  };
  /** Only what is listed for these instances, up to the block given. */
  const start = async (ids: string[], until = Infinity) => {
    const own = gateway.data.instances.filter(({ instanceId }) =>
      ids.some((id) => instanceId.startsWith(id)),
    );
    rollBackTo(until);
    if (until < Infinity) gateway.tip = until;
    await track((id) => own.some(({ instanceId }) => instanceId === id));
  };

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await db.initialize();
    await db.transaction(async ({ queryRunner }) => {
      await new TreasuryContract1798390000000().up(queryRunner);
      await new TreasuryMovements1798410000000().up(queryRunner);
      // Down and up again: the way back has to work too.
      await new TreasuryMovements1798410000000().down(queryRunner);
      await new TreasuryMovements1798410000000().up(queryRunner);
      await new TreasuryBalanceCheck1798420000000().up(queryRunner);
      await new TreasuryBalanceCheck1798420000000().down(queryRunner);
      await new TreasuryBalanceCheck1798420000000().up(queryRunner);
      await new TreasuryPauseAmounts1798581600000().up(queryRunner);
      await new TreasuryPauseAmounts1798581600000().down(queryRunner);
      await new TreasuryPauseAmounts1798581600000().up(queryRunner);
    });
  });
  afterAll(async () => {
    await db.destroy();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.destroy();
  });

  describe('all 15 funded contracts on Mainnet', () => {
    beforeAll(async () => {
      gateway = new RecordedGateway(recording());
      await db.query('TRUNCATE treasury_contract CASCADE');
      await track();
      expect(await run()).toMatchObject({ removed: 0 });
    }, 120_000);

    it('stores every transaction, and balances every asset against the outputs left unspent', async () => {
      const [{ txs }] = await db.query<{ txs: number }[]>(
        'SELECT count(DISTINCT tx_hash)::int AS txs FROM treasury_transaction',
      );
      expect(txs).toBe(1371);

      // Worked out from the recording itself, not from what the job stored.
      const spent = new Set<string>();
      const all = Object.values(gateway.data.transactions);
      for (const { inputs } of all)
        for (const input of inputs)
          if (!input.reference && !input.collateral)
            spent.add(`${input.tx_hash}#${input.output_index}`);
      const held = new Map<string, bigint>();
      for (const instance of gateway.data.instances)
        for (const { tx, outputs } of all)
          for (const output of outputs)
            if (
              !output.collateral &&
              !spent.has(`${tx.hash}#${output.output_index}`) &&
              [instance.treasuryScriptHash, instance.vendorScriptHash].some(
                (script) => gateway.paysTo(output.address, script),
              )
            )
              for (const { unit, quantity } of output.amount) {
                const key = `${instance.instanceId} ${unit}`;
                held.set(key, (held.get(key) ?? 0n) + BigInt(quantity));
              }
      const balances = await db.query<{ key: string; held: string }[]>(
        `SELECT instance_id||' '||asset AS key,sum(CASE
             WHEN kind IN ('withdrawal','other_in','moved_in') THEN amount
             WHEN kind IN ('paid','sent_out','moved_out','deposit_out','returned') THEN -amount
             ELSE 0 END) AS held
         FROM treasury_contract_movement WHERE asset IS NOT NULL GROUP BY 1`,
      );
      expect(
        Object.fromEntries(
          balances
            .filter((row) => row.held !== '0')
            .map((row) => [row.key, row.held]),
        ),
      ).toEqual(
        Object.fromEntries([...held].map(([key, sum]) => [key, `${sum}`])),
      );
    });

    it('gives the API tests the same rows it works out here (#870)', async () => {
      // To renew the file after a rule changes, run this test with UPDATE_TREASURY_LEDGER=1.
      const file = join(
        __dirname,
        '../../../backend/test/treasury-ledger-2026-12-27.json.gz',
      );
      const columns = {
        treasury_contract:
          'treasury_script_hash,first_action_ref,instance_id,vendor_script_hash,registry_tx,registry_block,read_block,held,uncollected',
        treasury_transaction:
          'instance_id,tx_hash,block_height,block_index,block_time',
        treasury_project:
          'instance_id,funding_output,project_id,title,vendor_name,is_test',
        treasury_milestone:
          'instance_id,funding_output,position,asset,amount,label,claim_from,state,changed_tx',
        treasury_contract_movement:
          'instance_id,tx_hash,kind,asset,amount,counterparty,funding_output',
      };
      const ledger: Record<string, unknown> = {};
      for (const [table, names] of Object.entries(columns))
        ledger[table] = (
          await db.query<{ row: unknown }[]>(
            `SELECT row_to_json(t) AS row FROM (SELECT ${names} FROM ${table} ORDER BY ${names.replace(',held', '')}) t`,
          )
        ).map(({ row }) => row);
      if (process.env.UPDATE_TREASURY_LEDGER)
        writeFileSync(file, gzipSync(JSON.stringify(ledger), { level: 9 }));
      expect(JSON.parse(gunzipSync(readFileSync(file)).toString())).toEqual(
        ledger,
      );
    });

    it('finds that every contract balances, and saves what each one holds', async () => {
      const rows = await db.query<
        { id: string; held: object; block: number; since: Date | null }[]
      >(
        `SELECT instance_id AS id,held,read_block AS block,unbalanced_since AS since FROM treasury_contract`,
      );
      expect(rows).toHaveLength(15);
      for (const { block, since } of rows)
        expect({ block, since }).toEqual({ block: gateway.tip, since: null });
      // 17.16M ada, as the ticket has it.
      expect(rows.find(({ id }) => id === intersect1).held).toEqual({
        [ada]: '17157527017160',
      });
      expect(
        Object.keys(rows.find(({ id }) => id === intersect2).held).sort(),
      ).toEqual([usdcx, usdm, ada].sort());
    });

    it('accounts for all the money set aside for each project, in each asset', async () => {
      const uneven = await db.query<unknown[]>(
        `WITH moved AS (
           SELECT funding_output,asset,sum(CASE kind WHEN 'funded' THEN amount ELSE -amount END) AS open
           FROM treasury_contract_movement WHERE kind IN ('funded','cancelled','paid') GROUP BY 1,2),
         held AS (
           SELECT funding_output,asset,sum(amount) AS open
           FROM treasury_milestone WHERE state IN ('scheduled','paused') GROUP BY 1,2)
         SELECT * FROM moved FULL JOIN held USING(funding_output,asset)
         WHERE COALESCE(moved.open,0)<>COALESCE(held.open,0)`,
      );
      expect(uneven).toEqual([]);
    });

    it('sends money out directly only in a treasury Disburse', async () => {
      expect(
        await db.query(
          `SELECT tx_hash FROM treasury_contract_movement m JOIN treasury_transaction t USING(network,instance_id,tx_hash)
           WHERE kind='sent_out' AND NOT 'disburse'=ANY(actions)`,
        ),
      ).toEqual([]);
    });

    it('gives the published totals of Intersect 1', async () => {
      expect(await total(intersect1, 'paid')).toEqual(['224640071000000', 211]);
      expect(await total(intersect1, 'deposit_out')).toEqual(['10000000', 1]);
      expect(await total(intersect1, 'returned')).toEqual([
        '23178772000000',
        4,
      ]);
      expect(await total(intersect1, 'moved_out')).toEqual([
        '18404531000000',
        3,
      ]);
      expect(await total(intersect1, 'sent_out')).toEqual([
        '286759917000000',
        expect.any(Number),
      ]);
      expect(await total(intersect2, 'moved_in')).toEqual([
        '18404531000000',
        3,
      ]);
      expect(
        await db.query(
          `SELECT count(*)::int AS paid FROM treasury_milestone WHERE instance_id=$1 AND state='paid'`,
          [intersect1],
        ),
      ).toEqual([{ paid: 325 }]);
    });

    it('matches what Sundae says Intersect 2 paid, transaction by transaction', async () => {
      const rows = await movements(
        `instance_id=$1 AND kind='paid'`,
        intersect2,
      );
      const paid: Record<string, Record<string, string>> = {};
      for (const { tx_hash, asset, amount } of rows) {
        const own = (paid[tx_hash] ??= {});
        own[asset] = `${BigInt(own[asset] ?? 0) + BigInt(amount)}`;
      }
      const sundae = Object.fromEntries(
        Object.entries(gateway.data.sundaeIntersect2Payouts).map(
          ([tx, assets]) => [
            tx,
            Object.fromEntries(
              Object.entries(assets).map(([asset, amount]) => [
                asset === 'ada.lovelace' ? ada : asset.replace('.', ''),
                `${amount}`,
              ]),
            ),
          ],
        ),
      );
      expect(Object.keys(sundae)).toHaveLength(42);
      expect(paid).toEqual(sundae);
      expect(new Set(rows.map(({ asset }) => asset))).toEqual(
        new Set([ada, usdm, usdcx]),
      );
    });

    // docs/specs/864-treasury-tracking.md, "Real cases" and "Test cases".
    it.each<[string, string, unknown[][]]>([
      ['a payout', payout, [['paid', ada, '190000000000']]],
      ['a return', 'ce63f0c1', [['returned', ada, '21000000000000']]],
      [
        'a move between two contracts',
        'e480bc3b',
        [
          ['moved_in', ada, '3303750000000'],
          ['moved_out', ada, '3303750000000'],
        ],
      ],
      ['a project change that pays nothing', change, [['changed', null, null]]],
      [
        'a cancellation',
        'b98aff06',
        [
          ['cancelled', ada, '60000000000'],
          ['changed', null, null],
        ],
      ],
      ['a wallet deposit', '35eb9940', [['other_in', ada, '10000000']]],
      ['a deposit taken back', '76ea3cc3', [['deposit_out', ada, '10000000']]],
    ])('records %s', async (_, tx, expected) => {
      expect(await did(tx)).toEqual(expected);
    });

    it('records a swap as money sent out and other money in, and names both sides', async () => {
      const rows = await movements(`tx_hash LIKE '4db50281%'`);
      expect(rows.map((r) => [r.kind, r.asset, r.amount])).toEqual([
        ['other_in', usdm, '81123123485'],
        ['sent_out', ada, '697975418860'],
      ]);
      expect(rows.every((r) => r.counterparty.startsWith('addr1'))).toBe(true);
      const sent = await movements(`tx_hash LIKE '03ad9a00%'`);
      expect(sent.map(({ kind }) => kind)).toEqual(['sent_out', 'sent_out']);
      expect(new Set(sent.map((r) => r.counterparty)).size).toBe(2);
      expect(sent.reduce((sum, r) => sum + BigInt(r.amount), 0n)).toBe(
        10_500_000_000_000n,
      );
    });

    it('records a payout in full when the vendor added ada to it', async () => {
      expect(await did('92c602a6d14e')).toEqual([
        ['other_in', ada, '676670'],
        ['paid', usdcx, '10000000'],
        ['paid', ada, '1159390'],
      ]);
    });

    it('starts no project from a deposit', async () => {
      const projects = await db.query<{ funding_output: string }[]>(
        `SELECT funding_output FROM treasury_project WHERE instance_id=$1`,
        [intersect1],
      );
      expect(projects).toHaveLength(44);
      expect(projects.some((p) => p.funding_output.startsWith('35eb'))).toBe(
        false,
      );
    });

    it('tells repeated milestone labels apart by position', async () => {
      const rows = await db.query<
        { position: number; label: string; state: string; changed_tx: string }[]
      >(
        `SELECT position,label,state,changed_tx FROM treasury_milestone JOIN treasury_project USING(network,instance_id,funding_output)
         WHERE project_id='ER-0004a-25' ORDER BY position`,
      );
      expect(rows.map(({ position }) => position)).toEqual(
        Array.from({ length: 18 }, (_, i) => i + 1),
      );
      for (const label of ['m-8', 'm-11', 'm-12'])
        expect(rows.filter((row) => row.label === label)).toHaveLength(2);
      const replaced = rows.filter(({ state }) => state === 'replaced');
      expect(replaced).toHaveLength(4);
      expect(replaced.every(({ changed_tx }) => changed_tx === change)).toBe(
        true,
      );
    });

    it('names projects from their notes, and leaves out a name the note does not give', async () => {
      const projects = await db.query<Record<string, unknown>[]>(
        `SELECT project_id,title,vendor_name,is_test FROM treasury_project`,
      );
      expect(projects).toContainEqual({
        project_id: 'EC-0018-25',
        title: 'Tastenkunst GmbH - Eternl Maintenance',
        vendor_name: null, // The note has an address there.
        is_test: false,
      });
      expect(
        projects
          .filter(({ is_test }) => is_test)
          .map(({ project_id }) => project_id)
          .sort(),
      ).toEqual(['12345', 'EX-000-01']);
      expect(projects.filter(({ project_id }) => !project_id)).toHaveLength(1);
      // That one's milestones pay in two assets, and carry their names under another key.
      expect(
        await db.query(
          `SELECT DISTINCT label FROM treasury_milestone WHERE instance_id LIKE $1 AND position=1`,
          [`${blinkLabs}%`],
        ),
      ).toEqual([{ label: 'M-0' }]);
    });

    it('has exactly one project for each reviewed match', async () => {
      const projects = await db.query<{ key: string }[]>(
        `SELECT instance_id||' '||project_id AS key FROM treasury_project WHERE project_id IS NOT NULL`,
      );
      const keys = projects.map(({ key }) => key);
      expect(new Set(keys).size).toBe(keys.length);
      const matched = matches
        .filter(({ tracking }) => tracking === 'project')
        .map(({ instanceId, projectId }) => `${instanceId} ${projectId}`);
      expect(matched.length).toBeGreaterThan(0);
      expect(matched.filter((key) => !keys.includes(key))).toEqual([]);
    });

    it('changes nothing on a second run, and fetches no transaction again', async () => {
      const before = await everything();
      gateway.calls.length = 0;
      expect(await run()).toEqual({ read: 0, removed: 0 });
      expect(await everything()).toEqual(before);
      expect(gateway.calls.some((call) => call.startsWith('/txs/'))).toBe(
        false,
      );
      expect(
        gateway.calls
          .filter((call) => call.includes('/transactions?'))
          .every((call) => call.endsWith(`&from=${gateway.tip - 2160}`)),
      ).toBe(true);
    });
  });

  describe('runs one after another', () => {
    beforeEach(async () => {
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      gateway = new RecordedGateway(recording());
      await db.query('TRUNCATE treasury_contract CASCADE');
    });
    it('removes what a rollback undid, and restores the milestones', async () => {
      const height = at(change);
      await start([intersect1], height);
      await run();
      const before = await content();

      const undone = recording();
      gateway.data.transactions[change] = undone.transactions[change];
      gateway.tip = height + 5;
      expect(await run()).toEqual({ read: 1, removed: 0 });
      expect(await content()).not.toEqual(before);

      drop(change);
      gateway.tip = height + 6;
      expect(await run()).toEqual({ read: 0, removed: 1 });
      expect(await content()).toEqual(before);
    });

    it('follows a transaction that a rollback put in another block', async () => {
      const height = at(change);
      await start([intersect1], height + 1);
      await run();
      Object.assign(gateway.data.transactions[change].tx, {
        block: 'b'.repeat(64),
        block_height: height + 2,
      });
      gateway.tip = height + 9;
      expect(await run()).toEqual({ read: 1, removed: 0 });
      expect(
        await db.query(
          'SELECT block_hash,block_height FROM treasury_transaction WHERE tx_hash=$1',
          [change],
        ),
      ).toEqual([{ block_hash: 'b'.repeat(64), block_height: height + 2 }]);
    });

    it.each([
      ['the gateway is behind the last read', () => (gateway.tip -= 1)],
      ['a page fails', () => gateway.failing.add('/addresses/')],
      ['the list leaves out a transaction', () => gateway.unlisted.add(change)],
    ])('removes nothing when %s', async (_, happen) => {
      await start([intersect1], at(change) + 1);
      await run();
      const before = await everything();
      happen();
      await run().catch(() => undefined);
      expect(await everything()).toEqual(before);
    });

    it('saves nothing of a contract when one of its reads fails, and goes on with the others', async () => {
      await start([intersect1, blinkLabs], at(change) + 1);
      gateway.failing.add(`/txs/${change}/utxos`);
      await expect(run()).rejects.toThrow();
      const read = await db.query<{ id: string; block: number | null }[]>(
        'SELECT instance_id AS id,read_block AS block FROM treasury_contract ORDER BY block NULLS FIRST',
      );
      expect(read).toEqual([
        { id: intersect1, block: null },
        { id: expect.stringMatching(blinkLabs), block: gateway.tip },
      ]);
      expect(
        await db.query(
          'SELECT DISTINCT instance_id AS id FROM treasury_transaction',
        ),
      ).toEqual([{ id: read[1].id }]);

      gateway.failing.clear();
      await run();
      expect(await did(change)).toEqual([['changed', null, null]]);
    });

    it('goes on from where a failed first read stopped', async () => {
      await start([intersect1], at(change) + 1);
      const reader = new TransactionReader();
      gateway.failing.add(`/txs/${change}/utxos`);
      await expect(run(reader)).rejects.toThrow();
      expect(await content()).toEqual([[], [], [], []]);

      gateway.failing.clear();
      gateway.calls.length = 0;
      const { read } = (await run(reader)) as { read: number };
      expect(read).toBeGreaterThan(100);
      const fetched = gateway.calls.filter((call) => /^\/txs\/\w+$/.test(call));
      expect(fetched.length).toBeLessThanOrEqual(4);
    });

    it('refuses a history with a gap in it', async () => {
      await start([blinkLabs]);
      const first = Object.values(gateway.data.transactions)
        .filter(({ redeemers }) => redeemers.length)
        .find(({ outputs }) =>
          outputs.some(({ address }) =>
            gateway.paysTo(
              address,
              gateway.data.instances.find(({ instanceId }) =>
                instanceId.startsWith(blinkLabs),
              ).vendorScriptHash,
            ),
          ),
        );
      gateway.unlisted.add(first.tx.hash);
      await expect(run()).rejects.toThrow('is missing');
      expect(await content()).toEqual([[], [], [], []]);
    });

    it('turns money sent out into a move once the other contract is tracked', async () => {
      const move =
        'e480bc3bcf7dd947458bda430b1fac49ecc19f3fc0721d1edb6be22f8df5d586';
      await start([intersect1], at(move) + 1);
      await run();
      expect(await did(move)).toEqual([['sent_out', ada, '3303750000000']]);

      await track((id) => id === intersect2);
      // Known, but its own transactions cannot be read yet.
      gateway.failing.add(`/txs/`);
      await expect(run()).rejects.toThrow();
      expect(await did(move)).toEqual([['moved_out', ada, '3303750000000']]);

      gateway.failing.clear();
      await run();
      expect(await movements('tx_hash=$1', move)).toMatchObject([
        { instance_id: intersect2, counterparty: intersect1 },
        { instance_id: intersect1, counterparty: intersect2 },
      ]);
    });

    it.each<[string, unknown]>([
      ['no note', null],
      ['a note that is only text', 'paid'],
      [
        'a complete note in place of a withdraw one',
        { instance: intersect1, body: { event: 'complete', milestones: 7 } },
      ],
      [
        'text that jsonb refuses',
        { instance: intersect1, body: ['\u0000', '\ud800', { label: null }] },
      ],
    ])('records the same amounts with %s', async (_, note) => {
      await start([intersect1], at(payout) + 1);
      gateway.data.transactions[payout].note = note;
      await run();
      expect(await did(payout)).toEqual([['paid', ada, '190000000000']]);
      expect(
        await db.query(
          'SELECT note FROM treasury_transaction WHERE tx_hash=$1',
          [payout],
        ),
      ).toEqual([{ note }]);
    });

    it('keeps projects and amounts when their notes are broken', async () => {
      await start([blinkLabs]);
      await run();
      const [, , , before] = await content();
      await db.query(
        'UPDATE treasury_contract SET read_block=NULL,read_at=NULL,held=NULL,uncollected=NULL',
      );
      await db.query('DELETE FROM treasury_transaction');
      for (const recorded of Object.values(gateway.data.transactions))
        if (recorded.note)
          recorded.note = { instance: 5, body: { event: ['fu', 'nd'] } };
      await run();
      const [, , milestones, after] = await content();
      expect(after).toEqual(before);
      expect(milestones.every((row) => row.includes('"label":null'))).toBe(
        true,
      );
    });

    it('saves a milestone that falls due after the year 9999', async () => {
      await start([blinkLabs]);
      for (const { outputs } of Object.values(gateway.data.transactions))
        for (const output of outputs)
          // Every date in a vendor datum, moved to the year 10889.
          output.inline_datum &&= output.inline_datum.replace(
            /1b000001[0-9a-f]{10}/g,
            '1b0001000000000000',
          );
      await run();
      expect(
        await db.query(
          'SELECT DISTINCT extract(year FROM claim_from)::int AS year FROM treasury_milestone',
        ),
      ).toEqual([{ year: 10889 }]);
    });

    it('does not let an older run overwrite a newer one', async () => {
      await start([blinkLabs]);
      const store = new TreasuryLedgerStore(db);
      const [stale] = await store.instances('mainnet');
      await run();
      await expect(
        store.save(
          'mainnet',
          stale,
          { added: [], removed: [] },
          { projects: [], milestones: [], movements: [] },
          { tip: 1, held: new Map(), uncollected: 0n },
          null,
        ),
      ).rejects.toThrow('Another run');
    });
  });

  describe('the balance check (#869)', () => {
    const webhook = 'https://hooks.slack.com/services/T_TEST/B_TEST/example';
    const slack = vi.fn<(url: string, init: { body: string }) => unknown>();
    const alerts = (webhookUrl = webhook) =>
      new BalanceAlerts(
        new TreasuryLedgerStore(db),
        new ConfigService({
          CARDANO_NETWORK: 'preview',
          BUDGET_UPSTREAM_ALERT_SLACK_WEBHOOK_URL: webhookUrl,
        }),
      );
    /** The whole job, with nothing new for its first step to find. */
    const job = (webhookUrl = webhook) =>
      new TreasuryTrackingWorker(
        { open: () => gateway.source() } as never,
        { run: () => Promise.resolve({ found: 0, unknown: 0 }) } as never,
        new TransactionSync(
          new TransactionReader(),
          new TreasuryLedgerStore(db),
        ),
        alerts(webhookUrl),
      ).process();
    const sent = () => {
      const texts = slack.mock.calls.map(
        ([, { body }]) =>
          (JSON.parse(body) as { blocks: [{ text: { text: string } }] })
            .blocks[0].text.text,
      );
      slack.mockClear();
      return texts;
    };
    const reading = async () => {
      const [row] = await db.query<
        {
          read_block: number;
          read_at: Date;
          held: Record<string, string>;
          uncollected: string;
          unbalanced_since: Date | null;
          balance_problem: string | null;
        }[]
      >(
        `SELECT read_block,read_at,held,uncollected,unbalanced_since,balance_problem FROM treasury_contract`,
      );
      return row;
    };
    /** The Blink Labs contract transactions, oldest first. */
    const own = async () =>
      (
        await db.query<{ hash: string }[]>(
          'SELECT tx_hash AS hash FROM treasury_transaction ORDER BY block_height,block_index',
        )
      ).map(({ hash }) => hash);
    const forget = async (hash: string) => {
      gateway.unlisted.add(hash);
      await db.query('DELETE FROM treasury_transaction WHERE tx_hash=$1', [
        hash,
      ]);
    };

    beforeEach(async () => {
      for (const level of ['warn', 'error', 'log'] as const)
        vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
      slack.mockReset().mockImplementation(() => new Response('ok'));
      vi.stubGlobal('fetch', slack);
      gateway = new RecordedGateway(recording());
      await db.query('TRUNCATE treasury_contract CASCADE');
      await start([blinkLabs]);
      await db.query(`UPDATE treasury_contract SET label='Blink Labs'`);
      await job();
      expect(sent()).toEqual([]);
    });
    afterEach(() => vi.unstubAllGlobals());

    it('sends nothing for the history of a contract, or for a new payout (#876)', async () => {
      const payouts = () =>
        movements(`kind='paid'`).then((rows) => [
          ...new Set(rows.map(({ tx_hash }) => tx_hash)),
        ]);
      const all = await payouts();
      const last = all.toSorted((a, b) => at(b) - at(a))[0];
      await db.query('TRUNCATE treasury_contract CASCADE');
      await start([blinkLabs], at(last));
      await job();
      expect(await payouts()).toHaveLength(all.length - 1);
      gateway = new RecordedGateway(recording());
      await job();
      expect(await payouts()).toContain(last);
      expect(slack).not.toHaveBeenCalled();
      // The job has no queue, mailer or notifier that it could use.
      expect(Reflect.getMetadata('imports', TreasuryTrackingModule)).toEqual([
        BlockfrostModule,
      ]);
    });

    it.each<[string, () => Promise<string>]>([
      ['its last transaction', async () => (await own()).at(-1)],
      ['a transaction whose money moved on', async () => (await own())[0]],
    ])(
      'fails once %s is lost, and recovers when it is back',
      async (_, pick) => {
        const good = await reading();
        expect(good).toMatchObject({
          unbalanced_since: null,
          uncollected: '0',
        });
        const lost = await pick();
        await forget(lost);
        gateway.tip += 5000;

        await job();
        const failed = await reading();
        expect(failed).toEqual({
          ...good,
          unbalanced_since: expect.any(Date),
          balance_problem: expect.any(String),
        });
        const [alert, ...more] = sent();
        expect(more).toEqual([]);
        expect(alert).toContain(
          '[preview] Treasury contract Blink Labs on mainnet does not balance',
        );
        expect(alert).toContain(failed.balance_problem);
        expect(alert).toContain(`at block ${good.read_block}`);

        // A lasting problem says nothing more, and keeps the time it began.
        await job();
        expect(await reading()).toEqual(failed);
        expect(sent()).toEqual([]);

        // It is older than any rollback, and is still found.
        gateway.unlisted.clear();
        await job();
        expect(await own()).toContain(lost);
        expect(await reading()).toMatchObject({
          read_block: gateway.tip,
          held: good.held,
          unbalanced_since: null,
          balance_problem: null,
        });
        expect(sent()).toEqual([
          '[preview] Treasury contract Blink Labs on mainnet balances again. Its figures are available again.',
        ]);
        await job();
        expect(sent()).toEqual([]);
      },
    );

    it.each(['/utxos?', '/accounts/', '/transactions?'])(
      'keeps the last good reading when %s cannot be read, and calls nothing unbalanced',
      async (path) => {
        const before = [await reading(), await everything()];
        gateway.tip += 1;
        gateway.failing.add(path);
        await expect(job()).rejects.toThrow('could not be read');
        expect([await reading(), await everything()]).toEqual(before);
        expect(sent()).toEqual([]);

        // Nor does an outage end a failure.
        gateway.failing.clear();
        await forget((await own()).at(-1));
        await job();
        const failed = await reading();
        expect(sent()).toHaveLength(1);
        gateway.failing.add(path);
        await expect(job()).rejects.toThrow('could not be read');
        expect(await reading()).toEqual(failed);
        expect(sent()).toEqual([]);
      },
    );

    it('waits for a gateway that is behind what is stored, also without a last good reading', async () => {
      const height = at((await own()).at(-1));
      // As the migration leaves a contract that was read before the check existed.
      await db.query(
        'UPDATE treasury_contract SET read_block=NULL,read_at=NULL,held=NULL,uncollected=NULL',
      );
      const before = [await reading(), await everything()];
      rollBackTo(height);
      gateway.tip = height - 1;
      expect(await job()).toMatchObject({
        transactions: { skipped: 'stale-gateway' },
      });
      expect([await reading(), await everything()]).toEqual(before);
    });

    it('does not let an older run overwrite a newer one while the check fails', async () => {
      const store = new TreasuryLedgerStore(db);
      const save = (instance: TrackedInstance) =>
        store.save(
          'mainnet',
          instance,
          { added: [], removed: [] },
          { projects: [], milestones: [], movements: [] },
          { tip: 1, held: new Map(), uncollected: 0n },
          'an older problem',
        );
      await forget((await own()).at(-1));
      await job();
      const [failing] = await store.instances('mainnet');
      await job();
      await expect(save(failing)).rejects.toThrow('Another run');

      gateway.unlisted.clear();
      const [stale] = await store.instances('mainnet');
      await job();
      await expect(
        store.markUnbalanced('mainnet', stale, 'an older problem'),
      ).rejects.toThrow('Another run');
      expect((await reading()).unbalanced_since).toBeNull();
    });

    it('counts an alert as sent only once Slack has taken it, and sends it from one run', async () => {
      const alerted = async () => {
        const [row] = await db.query<{ balance_alerted: boolean }[]>(
          'SELECT balance_alerted FROM treasury_contract',
        );
        return row.balance_alerted;
      };
      const during: boolean[] = [];
      slack.mockImplementation(async () => {
        during.push(await alerted());
        // Another run gets here while this one waits for Slack.
        if (during.length === 1) await alerts().send('mainnet');
        return new Response('ok');
      });
      await forget((await own()).at(-1));
      await job();
      expect(during).toEqual([false]);
      expect(await alerted()).toBe(true);
    });

    it('sends an alert that Slack refused on the next run', async () => {
      slack.mockImplementation(() => new Response('no', { status: 500 }));
      await forget((await own()).at(-1));
      await job();
      expect(sent()).toHaveLength(1);
      slack.mockImplementation(() => new Response('ok'));
      await job();
      expect(sent()).toHaveLength(1);
      await job();
      expect(sent()).toEqual([]);
    });

    it('only logs an alert, once, without a webhook', async () => {
      const logged = vi.spyOn(Logger.prototype, 'error');
      logged.mockClear();
      await forget((await own()).at(-1));
      await job('');
      await job('');
      expect(sent()).toEqual([]);
      expect(logged).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('does not balance'),
      );
    });

    /** Puts the last read just after the newest transaction, which is then listed again. */
    const readUpTo = async (hash: string) => {
      gateway.tip = gateway.data.transactions[hash].tx.block_height + 10;
      await db.query('UPDATE treasury_contract SET read_block=$1', [
        gateway.tip,
      ]);
    };

    it('starts again when a transaction arrives while the amounts are read', async () => {
      const last = (await own()).at(-1);
      await readUpTo(last);
      const recorded = drop(last);
      await db.query('DELETE FROM treasury_transaction WHERE tx_hash=$1', [
        last,
      ]);
      gateway.before = (path) => {
        if (path.endsWith('/utxos')) gateway.data.transactions[last] = recorded;
      };
      expect(await job()).toMatchObject({ transactions: { read: 1 } });
      expect((await reading()).unbalanced_since).toBeNull();
    });

    it('keeps the earlier reading when transactions keep arriving', async () => {
      const last = (await own()).at(-1);
      await readUpTo(last);
      const before = [await reading(), await everything()];
      gateway.before = (path) => {
        // In another block each time the reward account is read.
        if (path.startsWith('/accounts/'))
          gateway.data.transactions[last].tx.block_height += 1;
      };
      await expect(job()).rejects.toThrow('kept arriving');
      expect([await reading(), await everything()]).toEqual(before);
      expect(sent()).toEqual([]);
    });

    it('saves what is enacted but not collected yet, apart from what is held', async () => {
      const { held } = await reading();
      const { treasuryScriptHash } = gateway.data.instances.find(
        ({ instanceId }) => instanceId.startsWith(blinkLabs),
      );
      gateway.rewards.set(stakeAddress(treasuryScriptHash), '5000000');
      await job();
      expect(await reading()).toMatchObject({ held, uncollected: '5000000' });
    });
  });
});
