import { GovernanceActionSorts1796161000001 } from '../migrations/1796161000001-GovernanceActionSorts';
import { of, throwError } from 'rxjs';
import { blake2bHex } from 'blakejs';
import { ConfigService } from '@nestjs/config';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { RequestBudget } from '../blockfrost/request-budget';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { Proposal } from '../entities/governance/proposal.entity';
import { ProposalMetadata } from '../entities/governance/proposal-metadata.entity';
import { ProposalsSyncWorker } from './proposals-sync.worker';
import { CardanoRequestBudget1793611800000 } from '../../../backend/src/migrations/1793611800000-CardanoRequestBudget';
import { GovernanceActionFacts1796161000000 } from '../migrations/1796161000000-GovernanceActionFacts';
import { ProviderDeferred } from '../blockfrost/request-budget';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';

const url =
  process.env.METRICS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
describe.skipIf(!url)('governance action facts on PostgreSQL', () => {
  let db: DataSource;
  const schema = `facts_${randomUUID().replaceAll('-', '')}`;
  const database = schema;
  let admin: DataSource;
  const migration = new GovernanceActionFacts1796161000000();
  const key = C.RewardAddress.new(
    0,
    C.Credential.from_keyhash(C.Ed25519KeyHash.from_hex('ab'.repeat(28))),
  )
    .to_address()
    .to_bech32();
  const script = C.RewardAddress.new(
    0,
    C.Credential.from_scripthash(C.ScriptHash.from_hex('ab'.repeat(28))),
  )
    .to_address()
    .to_bech32();
  const proposal = (id = 'a', governance_type = 'treasury_withdrawals') => ({
    id,
    tx_hash: id,
    cert_index: 0,
    governance_type,
    governance_description: {},
    expiration: 12,
    enacted_epoch: null,
    expired_epoch: null,
    dropped_epoch: null,
  });
  const api = () => ({
    getAllProposals: vi
      .fn()
      .mockResolvedValue([{ tx_hash: 'a', cert_index: 0 }]),
    getProposal: vi.fn().mockImplementation(async (id) => proposal(id)),
    getProposalWithdrawals: vi.fn().mockResolvedValue([
      { stake_address: key, amount: '12345678901234567' },
      { stake_address: script, amount: '2' },
    ]),
    getTransaction: vi
      .fn()
      .mockResolvedValue({ block_time: 150000, block: 'block' }),
    getBlock: vi.fn().mockResolvedValue({ epoch: 10 }),
    getEpoch: vi.fn().mockImplementation(async (epoch) => ({
      epoch: epoch === 'latest' ? 11 : epoch,
      start_time: 100000 + (epoch === 'latest' ? 11 : epoch) * 86400,
      end_time: 100000 + ((epoch === 'latest' ? 11 : epoch) + 1) * 86400,
    })),
  });
  function job(backfill = false) {
    return {
      id: randomUUID(),
      queueName: 'proposals-sync',
      data: backfill ? { syncOnly: 'facts-backfill', backfill: true } : {},
      updateData: vi.fn(),
      updateProgress: vi.fn(),
      moveToDelayed: vi.fn(),
    } as any;
  }
  function worker(provider = api()) {
    const w = new ProposalsSyncWorker(provider as any, {} as any, db);
    vi.spyOn(w as any, 'syncProposalMetadata').mockResolvedValue(0);
    return w;
  }
  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    // Advisory locks are database-wide: isolate this suite from other worker suites.
    await admin.query(`CREATE DATABASE ${database}`);
    const isolated = new URL(url);
    isolated.pathname = `/${database}`;
    db = await new DataSource({
      type: 'postgres',
      url: isolated.toString(),
      entities: [Proposal, ProposalMetadata],
      migrations: [
        GovernanceActionFacts1796161000000,
        GovernanceActionSorts1796161000001,
      ],
      migrationsTransactionMode: 'each',
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    await db.query(`CREATE SCHEMA ${schema}; CREATE TABLE proposals (
      id text PRIMARY KEY, tx_hash text NOT NULL, cert_index integer NOT NULL,
      governance_type text NOT NULL, governance_description jsonb,
      deposit_lovelace bigint, return_stake_address text,
      ratified_epoch integer, enacted_epoch integer, dropped_epoch integer,
      expired_epoch integer, expiration_epoch integer, block_time timestamptz,
      created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
      UNIQUE(tx_hash,cert_index));
      CREATE TABLE proposal_metadata (proposal_id text PRIMARY KEY, url text, hash text,
      json_metadata jsonb, bytes text, version text NOT NULL, error jsonb,
      created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());`);
    const runner = db.createQueryRunner();
    await runner.connect();
    await new CardanoRequestBudget1793611800000().up(runner);
    await db.query(
      "INSERT INTO proposals(id,tx_hash,cert_index,governance_type) VALUES ('old','old',0,'info_action')",
    );
    await migration.up(runner);
    await new GovernanceActionSorts1796161000001().up(runner);
    expect(
      (
        await db.query(
          "SELECT count(*)::int count FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid WHERE c.relname IN ('idx_proposal_block_time','idx_proposal_expiration','idx_proposal_withdrawal_total') AND i.indisvalid AND c.relnamespace = current_schema()::regnamespace",
        )
      )[0].count,
    ).toBe(3);
    expect(
      (
        await db.query(
          'SELECT id,submission_epoch,facts_version FROM proposals',
        )
      )[0],
    ).toEqual({ id: 'old', submission_epoch: null, facts_version: 0 });
    await new GovernanceActionSorts1796161000001().down(runner);
    await migration.down(runner);
    expect(await db.query('SELECT id FROM proposals')).toEqual([{ id: 'old' }]);
    const applied = await db.runMigrations();
    expect(applied.map((m) => m.name)).toEqual([
      'GovernanceActionFacts1796161000000',
      'GovernanceActionSorts1796161000001',
    ]);
    await runner.release();
  });
  beforeEach(async () => {
    await db.query(
      'TRUNCATE proposals,proposal_metadata,proposal_withdrawals,governance_epochs,cardano_sync_completion,cardano_sync_run CASCADE',
    );
  });
  afterAll(async () => {
    await db?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    if (db?.isInitialized) await db.destroy();
    await admin?.query(`DROP DATABASE IF EXISTS ${database}`);
    if (admin?.isInitialized) await admin.destroy();
  });
  it('stores complete treasury recipients, exact total, submission block epoch and Preview dates', async () => {
    const provider = api();
    await worker(provider).process(job());
    expect(
      await db.query(
        'SELECT submission_epoch,withdrawal_total_lovelace::text,facts_version FROM proposals',
      ),
    ).toEqual([
      {
        submission_epoch: 10,
        withdrawal_total_lovelace: '12345678901234569',
        facts_version: 1,
      },
    ]);
    expect(
      await db.query(
        'SELECT amount_lovelace::text,is_script FROM proposal_withdrawals ORDER BY is_script',
      ),
    ).toEqual([
      { amount_lovelace: '12345678901234567', is_script: false },
      { amount_lovelace: '2', is_script: true },
    ]);
    const dates = await db.query(
      'SELECT epoch_no,extract(epoch from end_time-start_time)::int duration FROM governance_epochs ORDER BY epoch_no',
    );
    expect(dates).toContainEqual({ epoch_no: 10, duration: 86400 });
    expect(provider.getBlock).toHaveBeenCalledWith('block');
  });
  it('stores no recipients and a null total for a parameter change', async () => {
    const provider = api();
    provider.getProposal.mockResolvedValue(proposal('a', 'parameter_change'));
    await worker(provider).process(job());
    expect(
      await db.query('SELECT withdrawal_total_lovelace FROM proposals'),
    ).toEqual([{ withdrawal_total_lovelace: null }]);
    expect(await db.query('SELECT * FROM proposal_withdrawals')).toEqual([]);
    expect(provider.getProposalWithdrawals).not.toHaveBeenCalled();
  });
  it('marks completion only after a successful pass and preserves it when the next pass throws', async () => {
    await worker().process(job());
    const completed = await db.query('SELECT * FROM cardano_sync_completion');
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({
      scope: 'proposals-sync:all',
      epoch: 11,
      finished_at: expect.any(Date),
    });
    expect(
      (
        await db.query(
          'SELECT finished,finished_at,epoch FROM cardano_sync_run',
        )
      )[0],
    ).toMatchObject({
      finished: true,
      finished_at: expect.any(Date),
      epoch: 11,
    });
    const provider = api();
    provider.getAllProposals.mockRejectedValue(new Error('fail'));
    await expect(worker(provider).process(job())).rejects.toThrow('fail');
    expect(await db.query('SELECT * FROM cardano_sync_completion')).toEqual(
      completed,
    );
  });
  it('leaves no completion on quota deferral and stops reading immediately', async () => {
    const provider = api();
    const error = new ProviderDeferred(
      'shared',
      'budget',
      Date.now() + 86400000,
    );
    provider.getProposalWithdrawals.mockRejectedValue(error);
    await expect(worker(provider).process(job())).rejects.toBe(error);
    expect(provider.getEpoch).not.toHaveBeenCalled();
    expect(await db.query('SELECT * FROM cardano_sync_completion')).toEqual([]);
    expect(
      await db.query('SELECT finished,finished_at FROM cardano_sync_run'),
    ).toEqual([{ finished: false, finished_at: null }]);
  });
  it('backfills terminal actions skipped by normal sync without claiming all-scope freshness', async () => {
    for (const [id, column] of [
      ['a', 'enacted_epoch'],
      ['b', 'expired_epoch'],
      ['c', 'dropped_epoch'],
    ])
      await db.query(
        `INSERT INTO proposals(id,tx_hash,cert_index,governance_type,${column}) VALUES ($1,$1,0,'treasury_withdrawals',10)`,
        [id],
      );
    const provider = api();
    await worker(provider).process(job());
    expect(provider.getProposal).not.toHaveBeenCalled();
    await worker(provider).process(job(true));
    expect(provider.getProposal.mock.calls.map((c) => c[0])).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(
      (
        await db.query(
          'SELECT count(*)::int count FROM proposals WHERE facts_version=1',
        )
      )[0].count,
    ).toBe(3);
    expect(
      (
        await db.query(
          'SELECT count(*)::int count FROM cardano_sync_completion',
        )
      )[0].count,
    ).toBe(1);
    await worker(provider).process(job(true));
    expect(provider.getProposal.mock.calls.map((c) => c[0])).toEqual([
      'a',
      'b',
      'c',
    ]);
  });
  it('reads every withdrawal page before publishing the total', async () => {
    const provider = api();
    const rows = Array.from({ length: 101 }, (_, i) => ({
      stake_address: C.RewardAddress.new(
        0,
        C.Credential.from_keyhash(
          C.Ed25519KeyHash.from_hex(i.toString(16).padStart(56, '0')),
        ),
      )
        .to_address()
        .to_bech32(),
      amount: '1',
    }));
    provider.getProposalWithdrawals
      .mockResolvedValueOnce(rows.slice(0, 100))
      .mockResolvedValueOnce(rows.slice(100));
    await worker(provider).process(job());
    expect(provider.getProposalWithdrawals.mock.calls.map((c) => c[2])).toEqual(
      [1, 2],
    );
    expect(
      await db.query('SELECT withdrawal_total_lovelace::text FROM proposals'),
    ).toEqual([{ withdrawal_total_lovelace: '101' }]);
    expect(
      (
        await db.query('SELECT count(*)::int count FROM proposal_withdrawals')
      )[0].count,
    ).toBe(101);
  });
  it('leaves old facts intact if the authoritative replacement is invalid', async () => {
    await worker().process(job());
    await db.query('UPDATE proposals SET facts_version=0');
    const provider = api();
    provider.getProposalWithdrawals.mockResolvedValue([
      { stake_address: key, amount: '1.2' },
    ]);
    await expect(worker(provider).process(job())).rejects.toThrow();
    expect(
      await db.query('SELECT withdrawal_total_lovelace::text FROM proposals'),
    ).toEqual([{ withdrawal_total_lovelace: '12345678901234569' }]);
    expect(
      (
        await db.query('SELECT count(*)::int count FROM proposal_withdrawals')
      )[0].count,
    ).toBe(2);
  });
  it.each(['match', 'mismatch', 'unreachable'] as const)(
    'persists %s and clears old validated JSON when the file is untrusted',
    async (check) => {
      const raw = Buffer.from('{"title":"Original"}');
      const hash =
        check === 'mismatch' ? '00'.repeat(32) : blake2bHex(raw, undefined, 32);
      const provider = Object.assign(api(), {
        getProposalMetadata: vi.fn().mockResolvedValue({
          url: 'https://8.8.8.8/anchor',
          hash,
          bytes: check === 'unreachable' ? null : raw.toString('hex'),
          json_metadata: { title: 'Unverified' },
        }),
      });
      await db.query(
        "INSERT INTO proposals(id,tx_hash,cert_index,governance_type) VALUES ('a','a',0,'treasury_withdrawals')",
      );
      await db.query(`INSERT INTO proposal_metadata(proposal_id,url,hash,json_metadata,version)
      VALUES('a','old','old','{"title":"Old cached content"}','v2')`);
      const http = {
        get: vi.fn().mockReturnValue(throwError(() => new Error('offline'))),
      };
      await new ProposalsSyncWorker(provider as any, http as any, db).process(
        job(),
      );
      expect(
        await db.query(
          'SELECT anchor_check,json_metadata FROM proposal_metadata',
        ),
      ).toEqual([
        {
          anchor_check: check,
          json_metadata: check === 'match' ? { title: 'Original' } : null,
        },
      ]);
    },
  );
  it('resumes a terminal backfill at the actual shared request budget without publishing partial recipients', async () => {
    await db.query(
      "INSERT INTO proposals(id,tx_hash,cert_index,governance_type,enacted_epoch) VALUES ('a','a',0,'treasury_withdrawals',10)",
    );
    const config = new ConfigService({
      CARDANO_API_URL: 'https://provider.test/api',
      CARDANO_API_PROJECT_ID: 'fixture',
      CARDANO_DAILY_LIMIT: '4',
      CARDANO_BATCH_DAILY_LIMIT: '4',
      CARDANO_QUOTA_RESET_UTC_HOUR: '0',
    });
    const calls: string[] = [];
    const raw = Buffer.from('{"title":"Original"}');
    const http = {
      get: vi.fn().mockImplementation((url: string) => {
        const path = url.replace('https://provider.test/api', '');
        calls.push(path);
        let data: unknown;
        if (path === '/governance/proposals/a/0')
          data = { ...proposal(), enacted_epoch: 10 };
        else if (path === '/txs/a')
          data = { block_time: 150000, block: 'block' };
        else if (path === '/blocks/block') data = { epoch: 10 };
        else if (path.includes('/withdrawals?'))
          data = [
            { stake_address: key, amount: '1' },
            { stake_address: script, amount: '2' },
          ];
        else if (path.startsWith('/epochs/')) {
          const epoch = Number(path.split('/').pop());
          data = {
            epoch,
            start_time: 100000 + epoch * 86400,
            end_time: 100000 + (epoch + 1) * 86400,
          };
        } else if (path.endsWith('/metadata'))
          data = {
            url: 'https://metadata.example/anchor',
            hash: blake2bHex(raw, undefined, 32),
            bytes: raw.toString('hex'),
          };
        else throw new Error('Unexpected request ' + path);
        return of({ data });
      }),
    };
    const provider = new BlockfrostService(
      config,
      http as any,
      new RequestBudget(config, db),
    );
    const w = new ProposalsSyncWorker(provider, http as any, db);
    const continuation = job(true);
    await expect(w.process(continuation)).rejects.toBeInstanceOf(
      ProviderDeferred,
    );
    expect(calls).toHaveLength(4);
    expect(await db.query('SELECT * FROM proposal_withdrawals')).toEqual([]);
    expect(
      (await db.query('SELECT facts_version FROM proposals'))[0].facts_version,
    ).toBe(0);
    expect(await db.query('SELECT * FROM cardano_sync_completion')).toEqual([]);
    // Simulate the next admitted quota window without altering the durable run/stage.
    await db.query(
      'UPDATE cardano_request_budget SET used=0,batch_used=0; UPDATE cardano_sync_run SET next_run_at=NULL',
    );
    await w.process(continuation);
    expect(new Set(calls).size).toBe(calls.length);
    expect(calls.filter((p) => p.startsWith('/epochs/'))).toEqual([
      '/epochs/10',
      '/epochs/12',
    ]);
    expect(
      (
        await db.query('SELECT withdrawal_total_lovelace::text FROM proposals')
      )[0].withdrawal_total_lovelace,
    ).toBe('3');
    expect(
      (await db.query('SELECT finished FROM cardano_sync_run'))[0].finished,
    ).toBe(true);
    expect(await db.query('SELECT * FROM cardano_sync_completion')).toEqual([]);
  });
  it('rejects a mismatched backfill scope without stamping another run as completed', async () => {
    await worker().process(job());
    const completion = await db.query('SELECT * FROM cardano_sync_completion');
    const invalid = job();
    invalid.data = { syncOnly: 'facts-backfill' };
    await expect(worker().process(invalid)).rejects.toThrow(
      'Invalid proposals sync scope',
    );
    expect(await db.query('SELECT * FROM cardano_sync_completion')).toEqual(
      completion,
    );
  });
  it('skips a proposal the provider no longer serves instead of failing the run', async () => {
    const provider = api();
    provider.getAllProposals.mockResolvedValue([
      { tx_hash: 'a', cert_index: 0 },
      { tx_hash: 'b', cert_index: 0 },
    ]);
    provider.getProposal.mockImplementation(async (id) => {
      if (id === 'a')
        throw Object.assign(new Error('Not found'), { status: 404 });
      return proposal(id);
    });
    await worker(provider).process(job());
    expect(await db.query('SELECT id FROM proposals')).toEqual([{ id: 'b' }]);
    expect(
      (await db.query('SELECT scope FROM cardano_sync_completion'))[0].scope,
    ).toBe('proposals-sync:all');
  });
  it('writes every recipient of a large treasury action in one statement', async () => {
    const provider = api();
    const rows = Array.from({ length: 30 }, (_, i) => ({
      stake_address: C.RewardAddress.new(
        0,
        C.Credential.from_keyhash(
          C.Ed25519KeyHash.from_hex(i.toString(16).padStart(2, '0').repeat(28)),
        ),
      )
        .to_address()
        .to_bech32(),
      amount: String(i + 1),
    }));
    provider.getProposalWithdrawals.mockResolvedValue(rows);
    const w = worker(provider);
    const query = vi.spyOn(db, 'query');
    await w.process(job());
    expect(
      query.mock.calls.filter(([sql]) =>
        /INSERT INTO proposal_withdrawals/.test(String(sql)),
      ),
    ).toHaveLength(1);
    query.mockRestore();
    expect(
      await db.query(
        'SELECT count(*)::int count, sum(amount_lovelace)::text total FROM proposal_withdrawals',
      ),
    ).toEqual([{ count: 30, total: '465' }]);
  });
  it('does not refetch a hash-matched anchor whose bytes are not a JSON object', async () => {
    const valid = Buffer.from('{"title":"ok"}');
    const invalid = Buffer.from('not json');
    const anchor = (bytes: Buffer) => ({
      url: 'https://metadata.example/a',
      hash: blake2bHex(bytes, undefined, 32),
      bytes: bytes.toString('hex'),
    });
    await db.query(`INSERT INTO proposals(id,tx_hash,cert_index,governance_type) VALUES
      ('fixed','fixed',0,'info_action'),('retry','retry',0,'info_action'),
      ('fresh','fresh',0,'info_action')`);
    await db.query(`INSERT INTO proposal_metadata(proposal_id,version,anchor_check,error) VALUES
      ('fixed','v2','match','{"message":"Anchor is not a JSON object"}'),
      ('retry','v2','unreachable','{"message":"Anchor could not be fetched"}')`);
    const provider = {
      getProposalMetadata: vi
        .fn()
        .mockImplementation(async (txHash: string) =>
          anchor(txHash === 'retry' ? valid : invalid),
        ),
    };
    const w = new ProposalsSyncWorker(provider as any, {} as any, db);
    vi.spyOn(w as any, 'getAnchorFromTimeline').mockResolvedValue(null);
    await w['syncProposalMetadata']();
    expect(
      provider.getProposalMetadata.mock.calls.map(([txHash]) => txHash).sort(),
    ).toEqual(['fresh', 'retry']);
  });
  it('does not extrapolate unavailable future dates and retries them in a later run', async () => {
    const provider = api();
    const fixture = async (epoch: number | string) => {
      const n = epoch === 'latest' ? 11 : Number(epoch);
      return {
        epoch: n,
        start_time: 100000 + n * 86400,
        end_time: 100000 + (n + 1) * 86400,
      };
    };
    provider.getEpoch.mockImplementation(async (epoch) => {
      if (epoch === 12)
        throw Object.assign(new Error('Future epoch'), { status: 404 });
      return fixture(epoch);
    });
    await worker(provider).process(job());
    expect(
      await db.query(
        'SELECT epoch_no FROM governance_epochs ORDER BY epoch_no',
      ),
    ).toEqual([{ epoch_no: 10 }]);
    expect(
      provider.getEpoch.mock.calls.filter((c) => c[0] === 12),
    ).toHaveLength(1);
    provider.getEpoch.mockImplementation(fixture);
    await worker(provider).process(job());
    expect(
      await db.query(
        'SELECT epoch_no FROM governance_epochs ORDER BY epoch_no',
      ),
    ).toEqual([{ epoch_no: 10 }, { epoch_no: 12 }]);
  });
});
