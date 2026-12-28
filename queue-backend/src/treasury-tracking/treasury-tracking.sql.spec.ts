import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { of, throwError } from 'rxjs';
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
import { TreasuryContract1798390000000 } from '../../../backend/src/migrations/1798390000000-TreasuryContract';
import { RequestBudget } from '../blockfrost/request-budget';
import schedules from '../scheduler/recurring-jobs.json';
import { ContractDiscovery } from './contract-discovery';
import recorded from './fixtures/mainnet-2026-12-27.json';
import type { TransactionSync } from './transaction-sync';
import { TreasuryContractStore } from './treasury-contract.store';
import { TreasurySource } from './treasury-source';
import { TreasuryTrackingWorker } from './treasury-tracking.worker';

const url = process.env.BUDGET_TEST_DATABASE_URL;
const TOKEN = Buffer.from('REGISTRY').toString('hex');
const settings = {
  // The site's own network: the job must not use it.
  CARDANO_NETWORK: 'preview',
  CARDANO_API_URL: 'http://preview.test/api/v0',
  CARDANO_API_PROJECT_ID: 'preview-key',
  CARDANO_DAILY_LIMIT: '1000',
  CARDANO_BATCH_DAILY_LIMIT: '1000',
  TREASURY_TRACKING_NETWORK: 'mainnet',
  TREASURY_TRACKING_API_URL: 'http://mainnet.test/api/v0',
  TREASURY_TRACKING_API_PROJECT_ID: 'mainnet-key',
};
const amaru2025 = '9475c9888c3d8e6f9a7413635eeea2ca9a29e4793c76b012e51d7974';
const amaru2026 = '1e1ee91b8e2bddc9d583d92fd1ba5ea47b8a3e62c1eacb0ec799b99b';
const amaru2026Treasury =
  '5fbb3e5295c211c7595ddd23db2e0a0833131e0681cc7ea800f85d34';
const NOTHING_READ = { read: 0, removed: 0 };
const attacker = 'a77acce7'.repeat(7);

type Recorded = Omit<typeof recorded, 'registries'> & {
  registries: Record<
    string,
    (typeof recorded.registries)[typeof amaru2025] | undefined
  >;
};

/** The gateway as recorded: the enveloped lists, and the reads it passes through unwrapped. */
class Gateway {
  data: Recorded;
  freshness = 'current';
  pageSize = Infinity;
  readonly calls: string[] = [];
  readonly failing = new Set<string>();
  readonly keys = new Set<string>();

  constructor() {
    this.data = structuredClone<Recorded>(recorded);
  }

  readonly http = {
    get: (href: string, options: { headers: Record<string, string> }) => {
      const { host, pathname, searchParams } = new URL(href);
      this.calls.push(pathname);
      this.keys.add(`${host} ${options.headers.project_id}`);
      const failed = [...this.failing].some((part) => pathname.includes(part));
      const body = failed ? undefined : this.answer(pathname, searchParams);
      return body === undefined
        ? throwError(() => ({ response: { status: failed ? 429 : 404 } }))
        : of({ data: body });
    },
  };

  private answer(path: string, query: URLSearchParams): unknown {
    if (path === '/api/v2/governance/treasury/withdrawals') {
      const from = Number(query.get('after') ?? 0);
      const size = Math.min(this.pageSize, Number(query.get('limit')));
      const next = from + size;
      return {
        source: 'dbsync',
        network: 'mainnet',
        history: 'verified',
        freshness: this.freshness,
        epoch: 675,
        block_height: 14366359,
        slot: 1,
        updated_at: '2026-12-27T09:00:00Z',
        data: this.data.withdrawals.slice(from, next),
        next_cursor: next < this.data.withdrawals.length ? String(next) : null,
      };
    }
    const [resource, id, ...rest] = path.replace('/api/v0/', '').split('/');
    if (resource === 'metadata') {
      const size = Number(query.get('count'));
      const from = (Number(query.get('page')) - 1) * size;
      return {
        source: 'blockfrost',
        network: 'mainnet',
        history: 'unknown',
        freshness: 'unknown',
        epoch: null,
        slot: null,
        block_height: null,
        updated_at: null,
        data: this.data.notes.slice(from, from + size),
      };
    }
    const registries = Object.entries(this.data.registries);
    if (resource === 'assets') {
      const registry = this.data.registries[id.replace(TOKEN, '')];
      return registry && [{ address: registry.address, quantity: '1' }];
    }
    if (resource === 'addresses') {
      const registry = this.data.registries[rest[1].replace(TOKEN, '')];
      return registry?.address === id ? [registry.utxo] : undefined;
    }
    if (resource === 'scripts') {
      const registry = registries.find(
        ([own, r]) => own !== attacker && r.utxo.inline_datum.includes(id),
      )?.[1];
      return registry?.scriptExcerpt
        ? { cbor: registry.scriptExcerpt }
        : undefined;
    }
    if (resource === 'txs')
      return registries.find(([, r]) => r.utxo.tx_hash === id)?.[1].metadata;
    if (resource === 'blocks')
      return registries.find(([, r]) => r.block.hash === id)?.[1].block;
    return undefined;
  }
}

const source = (
  gateway: Gateway,
  overrides: Record<string, string | undefined> = {},
) => {
  const values: Record<string, string | undefined> = {
    ...settings,
    ...overrides,
  };
  const config = { get: (name: string) => values[name] } as ConfigService;
  return new TreasurySource(
    config,
    gateway.http as unknown as HttpService,
    new RequestBudget(config),
  );
};

it('registers one 15-minute job, which runs discovery as a step', () => {
  expect(
    schedules.filter(({ queue }) => queue === 'treasury-tracking'),
  ).toEqual([expect.objectContaining({ every: 15 * 60_000 })]);
});

it.each(['NETWORK', 'API_URL', 'API_PROJECT_ID'])(
  'is off, and reads nothing, without TREASURY_TRACKING_%s',
  async (name) => {
    const gateway = new Gateway();
    const worker = new TreasuryTrackingWorker(
      source(gateway, { [`TREASURY_TRACKING_${name}`]: ' ' }),
      undefined,
      undefined,
      undefined,
    );
    expect(await worker.process()).toEqual({ skipped: 'not-configured' });
    expect(gateway.calls).toEqual([]);
  },
);

const alerts = { send: vi.fn(() => Promise.resolve()) };

it('reports transactions that could not be read', async () => {
  const worker = new TreasuryTrackingWorker(
    source(new Gateway()),
    { run: () => Promise.resolve({ found: 0, unknown: 0 }) } as never,
    { run: () => Promise.reject(new Error('gone')) } as never,
    alerts as never,
  );
  await expect(worker.process()).rejects.toThrow(
    'Treasury transactions could not be read (gone)',
  );
  // One contract that cannot be read does not hold back the alert about another.
  expect(alerts.send).toHaveBeenCalledExactlyOnceWith('mainnet');
});

it('reports both steps when both fail', async () => {
  const fail = { run: () => Promise.reject(new Error('gone')) } as never;
  const worker = new TreasuryTrackingWorker(
    source(new Gateway()),
    fail,
    fail,
    alerts as never,
  );
  await expect(worker.process()).rejects.toThrow(
    'Treasury contracts could not be looked up (gone); Treasury transactions could not be read (gone)',
  );
});

describe.skipIf(!url)('treasury contract discovery (#867, Postgres)', () => {
  const schema = `treasury_contract_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  let gateway: Gateway;
  // The second step has its own tests; it adds nothing here.
  const sync = { run: vi.fn(() => Promise.resolve(NOTHING_READ)) };
  const run = () =>
    new TreasuryTrackingWorker(
      source(gateway),
      new ContractDiscovery(new TreasuryContractStore(db)),
      sync as unknown as TransactionSync,
      alerts as never,
    ).process();
  const rows = () =>
    db.query<Record<string, string | null>[]>(
      'SELECT * FROM treasury_contract ORDER BY treasury_script_hash',
    );
  const contract = async (instanceId: string) =>
    (await rows()).find((row) => row.instance_id === instanceId);

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await db.initialize();
    await db.transaction(({ queryRunner }) =>
      new TreasuryContract1798390000000().up(queryRunner),
    );
  });
  beforeEach(async () => {
    gateway = new Gateway();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await db.query('TRUNCATE treasury_contract');
    sync.run.mockClear();
  });
  afterAll(async () => {
    await db.destroy();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.destroy();
  });

  it('finds the 15 funded contracts and leaves out the test and unfunded ones', async () => {
    gateway.pageSize = 30;
    expect(await run()).toMatchObject({ contracts: { found: 15, unknown: 0 } });
    const found = await rows();
    const unfunded = [
      '7e205d7680d4fac1aa45cff00c0b3c83bf0fff9fd239f476536cf89d', // Summit26Token2049TW
      'e7c8b7a18ab7b7ce9dac2c50676e46bca3e1b607cd7ede1fb4e4d438', // Mainnet TOM Test
      '153fce8a', // The second Hlabs instance
    ];
    expect(found.map((row) => row.instance_id).sort()).toEqual(
      Object.keys(recorded.registries)
        .filter((id) => !unfunded.some((prefix) => id.startsWith(prefix)))
        .sort(),
    );
    expect(found.every((row) => row.network === 'mainnet')).toBe(true);
    expect(await contract(amaru2025)).toMatchObject({
      treasury_script_hash:
        '877f57e0bdcc8167e984dee052d8dd7346effc08ff80a29b045e1a10',
      vendor_script_hash:
        '0289a013a86c0a808e55fbdef0361492a63861b5032efd08377c9e9e',
      label: "Amaru's Treasury 2025 (Mercenaries Scope)",
      registry_tx:
        '0729a234e4e12b945f06189ca479681e49ffcc116fb3713720bada72180fe27c',
      registry_block: 12020989,
    });
    // The site's Preview gateway and key are never used.
    expect([...gateway.keys]).toEqual(['mainnet.test mainnet-key']);
  });

  it('tracks a contract that has no publish note and no vendor contract', async () => {
    await run();
    expect(await contract(amaru2026)).toMatchObject({
      treasury_script_hash: amaru2026Treasury,
      vendor_script_hash: null,
      label: null,
    });
    const noVendor = (await rows()).filter((row) => !row.vendor_script_hash);
    expect(noVendor).toHaveLength(5);
  });

  it('changes nothing on the next run, which makes one read', async () => {
    await run();
    const before = await rows();
    gateway.calls.length = 0;
    expect(await run()).toMatchObject({ contracts: { found: 0, unknown: 0 } });
    expect(await rows()).toEqual(before);
    expect(gateway.calls).toEqual(['/api/v2/governance/treasury/withdrawals']);
  });

  it('refuses another registry that names a funded contract', async () => {
    const real = gateway.data.registries[amaru2026];
    // Same datum, newest note, own token: only the contract's script tells them apart.
    gateway.data.registries[attacker] = {
      ...structuredClone(real),
      address: 'addr1attacker',
    };
    gateway.data.notes.unshift({
      tx_hash: 'f'.repeat(64),
      json_metadata: { instance: attacker, body: { event: 'publish' } },
    });
    // Even an ID built into some other funded script must match its own contract.
    gateway.data.registries[amaru2025].scriptExcerpt += attacker;
    await run();
    expect(gateway.calls).toContain(
      `/api/v0/assets/${attacker}${TOKEN}/addresses`,
    );
    expect(await contract(attacker)).toBeUndefined();
    expect(await contract(amaru2026)).toMatchObject({
      treasury_script_hash: amaru2026Treasury,
    });
  });

  it('spends no read on an ID that is in no funded script', async () => {
    gateway.data.notes = gateway.data.notes.filter(
      ({ json_metadata }) => json_metadata.instance !== amaru2026,
    );
    await run();
    const notes = Array.from({ length: 150 }, (_, i) => ({
      tx_hash: 'f'.repeat(64),
      json_metadata: {
        instance: i.toString(16).padStart(56, 'b'),
        body: { event: 'publish' },
      },
    }));
    gateway.data.notes.unshift(...notes);
    gateway.failing.add('/assets/');
    gateway.calls.length = 0;
    expect(await run()).toMatchObject({ contracts: { found: 0, unknown: 1 } });
    expect(gateway.calls).toEqual([
      '/api/v2/governance/treasury/withdrawals',
      `/api/v0/scripts/${amaru2026Treasury}/cbor`,
      ...Array<string>(3).fill('/api/v0/metadata/txs/labels/1694'),
    ]);
  });

  it('records a script the chain has never seen, without reading the notes', async () => {
    const real = gateway.data.registries[amaru2026];
    await run();
    await db.query('DELETE FROM treasury_contract WHERE instance_id=$1', [
      amaru2026,
    ]);
    gateway.data.registries[amaru2026] = { ...real, scriptExcerpt: undefined };
    gateway.calls.length = 0;
    expect(await run()).toMatchObject({ contracts: { found: 0, unknown: 1 } });
    expect(gateway.calls).toHaveLength(2);
  });

  it('names a contract only from the transaction that holds its registry', async () => {
    gateway.data.notes.unshift({
      tx_hash: 'f'.repeat(64),
      json_metadata: {
        instance: amaru2026,
        body: { event: 'publish', label: 'Not its name' },
      },
    } as (typeof recorded.notes)[number]);
    const metadata = gateway.data.registries[amaru2025].metadata;
    Object.assign(metadata[0].json_metadata.body, {
      label: ['Split over', ' two\u0000parts'],
    });
    await run();
    expect(await contract(amaru2026)).toMatchObject({ label: null });
    expect(await contract(amaru2025)).toMatchObject({
      label: 'Split over two parts',
    });
  });

  it('records a contract nobody can identify, then tracks it once its note appears', async () => {
    const { notes } = gateway.data;
    gateway.data.notes = notes.filter(
      ({ json_metadata }) => json_metadata.instance !== amaru2026,
    );
    const warn = vi.spyOn(Logger.prototype, 'warn');
    expect(await run()).toMatchObject({ contracts: { found: 14, unknown: 1 } });
    await run();
    const [unknown] = (await rows()).filter((row) => !row.instance_id);
    expect(unknown).toMatchObject({
      treasury_script_hash: amaru2026Treasury,
      vendor_script_hash: null,
      registry_tx: null,
    });
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `Unknown treasury contract ${amaru2026Treasury}, paid by ${unknown.first_action_ref}`,
    );

    gateway.data.notes = notes;
    expect(await run()).toMatchObject({ contracts: { found: 1, unknown: 0 } });
    expect(await contract(amaru2026)).toMatchObject({
      first_action_ref: unknown.first_action_ref,
      found_at: unknown.found_at,
    });
    expect(await rows()).toHaveLength(15);
  });

  it('keeps what it found when a read fails, and calls nothing unknown', async () => {
    gateway.failing.add(`/scripts/${amaru2026Treasury}`);
    await expect(run()).rejects.toThrow(
      'Treasury contracts could not be looked up',
    );
    // The contracts already known are still read.
    expect(sync.run).toHaveBeenCalledOnce();
    const partial = await rows();
    expect(partial).toHaveLength(14);
    expect(partial.every((row) => row.instance_id)).toBe(true);

    gateway.failing.clear();
    await run();
    expect(await rows()).toHaveLength(15);
  });

  it('changes nothing while the gateway is behind the chain', async () => {
    gateway.freshness = 'stale';
    expect(await run()).toEqual({ contracts: { skipped: 'stale-gateway' } });
    expect(sync.run).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
  });
});
