import { type INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { CHAIN_CACHE } from '../governance/gateway-actions';
import record from '../treasury-matches/data/mir-withdrawals-2026-12-31.json';
import { EarlyTreasuryPaymentsController } from './early-treasury-payments.controller';
import type {
  CatalystTransfers,
  EarlyTreasuryPayments,
} from './early-treasury-payments';
import { EarlyTreasuryPaymentsService } from './early-treasury-payments.service';

const MINUTE = 60_000;
const LARGE = 1_000_000_000_000n;
/** Made up: the owner of a large reward from the reserves can be a private person. */
const hiddenWallet = `stake1${'q'.repeat(53)}`;

/** The gateway's answer for the recorded payments (#934), in the shape of #922. */
const batches = [
  ...new Set(record.entries.map(({ pot, epoch }) => `${pot}-${epoch}`)),
].map((key) => {
  const entries = record.entries.filter(
    ({ pot, epoch }) => `${pot}-${epoch}` === key,
  );
  const total = (pick: (entry: (typeof entries)[number]) => bigint) =>
    String(entries.reduce((sum, entry) => sum + pick(entry), 0n));
  const transactionsOf = (entry?: (typeof entries)[number]) =>
    (entry?.transactions ?? []).map(({ hash, time }) => ({
      tx_hash: hash,
      at: time,
    }));
  const transfer = entries.find(({ kind }) => kind === 'transfer');
  const round = entries.find(({ kind }) => kind === 'round');
  const largest = BigInt(round?.recipients.largest ?? 0);
  const hidden = largest >= LARGE ? largest : 0n;
  return {
    epoch: entries[0].epoch,
    pot: entries[0].pot,
    certified: total(({ certified }) => BigInt(certified)),
    paid: total(({ paid }) => BigInt(paid)),
    recipients: Number(total(({ recipients }) => BigInt(recipients.count))),
    large_payments: [
      ...(transfer?.wallets ?? []).map(({ stakeAddress, paid }) => ({
        stake_address: stakeAddress,
        amount: paid,
        transactions: transactionsOf(transfer),
      })),
      ...(hidden
        ? [
            {
              stake_address: hiddenWallet,
              amount: String(hidden),
              transactions: transactionsOf(round).slice(0, 1),
            },
          ]
        : []),
    ],
    small_payments: round
      ? {
          recipients: round.recipients.count - (hidden ? 1 : 0),
          amount: String(BigInt(round.paid) - hidden),
          transactions: transactionsOf(round),
        }
      : null,
  };
});
const batch = (epoch: number, pot: string) => {
  const found = batches.find((row) => row.epoch === epoch && row.pot === pot);
  if (!found) throw new Error(`no record for ${pot} ${epoch}`);
  return found;
};

const envelope = (data: unknown = batches, more: object = {}) => ({
  source: 'dbsync',
  history: 'verified',
  freshness: 'current',
  epoch: 604,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-31T10:00:00.000Z',
  data,
  ...more,
});
const label = (entryId: string, more: object = {}) => ({
  entryId,
  confirmed: true,
  purpose: 'Project Catalyst Fund 8',
  catalystFunds: [8],
  sources: [{ url: 'https://example.org/fund8', supports: 'The fund' }],
  readOn: '2026-12-31',
  reviewer: 'Reviewer name',
  reviewedOn: '2026-12-31',
  entity: null,
  ...more,
});
describe('GET /analytics/treasury-before-governance', () => {
  let app: INestApplication;
  let network: string;
  let warn: ReturnType<typeof vi.spyOn>;
  const cached = new Map<string, unknown>();
  const gateway = vi.fn<(route: string) => Promise<unknown>>();
  const query = vi.fn<() => Promise<unknown[]>>();
  const cache = {
    get: vi.fn((key: string) => Promise.resolve(cached.get(key) ?? null)),
    set: vi.fn((key: string, value: unknown) => {
      cached.set(key, value);
      return Promise.resolve();
    }),
  };
  const get = () =>
    request(app.getHttpServer() as Parameters<typeof request>[0]).get(
      '/analytics/treasury-before-governance',
    );
  const read = async () =>
    (await get().expect(200)).body as EarlyTreasuryPayments;

  beforeEach(async () => {
    network = 'mainnet';
    cached.clear();
    vi.clearAllMocks();
    gateway.mockReset().mockResolvedValue(envelope());
    query.mockReset().mockResolvedValue([]);
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const module = await Test.createTestingModule({
      controllers: [EarlyTreasuryPaymentsController],
      providers: [
        EarlyTreasuryPaymentsService,
        {
          provide: BlockfrostService,
          useValue: { readGatewayGovernance: gateway },
        },
        { provide: CHAIN_CACHE, useValue: cache },
        { provide: ConfigService, useValue: { get: () => network } },
        { provide: getDataSourceToken(), useValue: { query } },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await app.close();
  });

  it('returns the 17 treasury and five reserve entries, newest first', async () => {
    const { treasury, reserves, source } = await read();
    // The shared HTTP cache would keep the wallets that we drop.
    expect(gateway).toHaveBeenCalledWith(
      'treasury/mir-batches',
      {},
      undefined,
      { bypass: true },
    );
    expect(source).toEqual({
      name: 'Cardano gateway / payments before governance',
      readAt: '2026-12-31T10:00:00.000Z',
    });
    expect(treasury.entries.map(({ id }) => id)).toEqual([
      'mir-treasury-495-transfer',
      'mir-treasury-471-transfer',
      'mir-treasury-441-transfer',
      'mir-treasury-409-transfer',
      'mir-treasury-374-transfer',
      'mir-treasury-374-round',
      'mir-treasury-341-transfer',
      'mir-treasury-341-round',
      'mir-treasury-322-round',
      'mir-treasury-320-transfer',
      'mir-treasury-300-round',
      'mir-treasury-298-round',
      'mir-treasury-278-transfer',
      'mir-treasury-278-round',
      'mir-treasury-247-round',
      'mir-treasury-242-round',
      'mir-treasury-241-transfer',
    ]);
    expect(reserves.entries.map(({ id }) => id)).toEqual([
      'mir-reserves-298-transfer',
      'mir-reserves-297-round',
      'mir-reserves-285-round',
      'mir-reserves-271-round',
      'mir-reserves-208-round',
    ]);
  });

  it('gives each pot its own total, and their sum nowhere', async () => {
    const body = await read();
    const { treasury, reserves } = body;
    expect(treasury).toMatchObject({
      paid: '302274674814947',
      payments: 121598,
    });
    const transfers = treasury.entries.filter(
      ({ kind }) => kind === 'transfer',
    );
    expect(
      transfers.reduce((total, { paid }) => total + BigInt(paid), 0n),
    ).toBe(290742586575824n);
    const october = reserves.entries[0];
    expect(october).toMatchObject({ paid: '318199980000000', recipients: 6 });
    // Everything from the reserves except the 600 ada test.
    expect(reserves).toMatchObject({
      paid: '913000590686688',
      payments: 54829,
    });
    const text = JSON.stringify(body);
    for (const extra of [0n, 600_000_000n])
      expect(text).not.toContain(
        String(BigInt(treasury.paid) + BigInt(reserves.paid) + extra),
      );
  });

  it('lists the reserve test and counts it in no total', async () => {
    const { treasury, reserves } = await read();
    const tests = [...treasury.entries, ...reserves.entries].filter(
      ({ test }) => test,
    );
    expect(tests).toMatchObject([
      { id: 'mir-reserves-297-round', paid: '600000000' },
    ]);
  });

  it('splits a transaction that holds both kinds of payment', async () => {
    const { treasury } = await read();
    const [transfer, round] = treasury.entries.filter(
      ({ epoch }) => epoch === 278,
    );
    expect(transfer).toMatchObject({ paid: '5368552000000', recipients: 1 });
    expect(round).toMatchObject({ paid: '106584854211', recipients: 22385 });
    const [shared] = transfer.transactions;
    expect(shared.hash).toMatch(/^67b355dc/);
    expect(round.transactions).toContainEqual(shared);
    expect(round.firstPaidAt).toBe(round.transactions[0].at);
    expect(round.lastPaidAt).toBe(round.transactions.at(-1)?.at);
  });

  it('shows wallets for the nine transfers and October 2021, and for no other payment', async () => {
    const body = await read();
    const all = [...body.treasury.entries, ...body.reserves.entries];
    expect(
      all.filter(({ wallets }) => wallets.length).map(({ id }) => id),
    ).toEqual(
      all.filter(({ kind }) => kind === 'transfer').map(({ id }) => id),
    );
    expect(JSON.stringify(batches)).toContain(hiddenWallet);
    expect(JSON.stringify(body)).not.toContain(hiddenWallet);
    expect(JSON.stringify([...cached.values()])).not.toContain(hiddenWallet);
  });

  it('sends the confirmed purpose with its sources, and never who checked it', async () => {
    query.mockResolvedValue([label('mir-treasury-341-transfer')]);
    const body = await read();
    expect(
      body.treasury.entries.find(
        ({ id }) => id === 'mir-treasury-341-transfer',
      ),
    ).toMatchObject({
      purposeConfirmed: true,
      purpose: 'Project Catalyst Fund 8',
      catalystFunds: [8],
      sources: [{ url: 'https://example.org/fund8', supports: 'The fund' }],
      sourcesReadOn: '2026-12-31',
    });
    expect(JSON.stringify(body)).not.toContain('Reviewer name');
  });

  it('returns a payment without a confirmed label as unconfirmed, without the text', async () => {
    query.mockResolvedValue([
      label('mir-treasury-374-transfer', {
        confirmed: false,
        purpose: 'Unchecked text',
      }),
    ]);
    const body = await read();
    for (const entry of body.treasury.entries)
      expect(entry).toMatchObject({
        purposeConfirmed: false,
        purpose: null,
        catalystFunds: [],
        entity: null,
        sources: [],
        sourcesReadOn: null,
      });
    expect(JSON.stringify(body)).not.toContain('Unchecked text');
  });

  it('gives the report of October 2021 without calling a purpose confirmed', async () => {
    query.mockResolvedValue([
      label('mir-reserves-298-transfer', { purpose: null, catalystFunds: [] }),
    ]);
    expect((await read()).reserves.entries[0]).toMatchObject({
      purposeConfirmed: false,
      purpose: null,
      sources: [{ url: 'https://example.org/fund8', supports: 'The fund' }],
    });
  });

  it('reads the chain once for concurrent and later requests, and the labels each time', async () => {
    const [first] = await Promise.all([read(), read()]);
    query.mockResolvedValue([label('mir-treasury-341-transfer')]);
    const later = await read();
    expect(gateway).toHaveBeenCalledTimes(1);
    expect(later.treasury.paid).toBe(first.treasury.paid);
    expect(later.treasury.entries.some((e) => e.purposeConfirmed)).toBe(true);
  });

  it('answers when the cache is down', async () => {
    cache.get.mockRejectedValueOnce(new Error('redis'));
    cache.set.mockRejectedValueOnce(new Error('redis'));
    expect((await read()).treasury.entries).toHaveLength(17);
  });

  it('answers 503 when the gateway fails, stores nothing and recovers', async () => {
    gateway.mockRejectedValue(
      new GatewayGovernanceUnavailable('treasury/mir-batches', 404),
    );
    for (let i = 0; i < 2; i++) {
      const failed = await get().expect(503);
      expect(failed.headers['cache-control']).toBeUndefined();
      expect(JSON.stringify(failed.body)).not.toMatch(/mir-|"paid"/);
    }
    expect(query).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 2 * MINUTE);
    await get().expect(503);
    expect(warn).toHaveBeenCalledTimes(2);

    gateway.mockResolvedValue(envelope());
    const recovered = await get().expect(200);
    expect(recovered.headers['cache-control']).toBe('public, max-age=60');
  });

  it('warns once a minute about a label without a payment, not on every request', async () => {
    query.mockResolvedValue([label('mir-treasury-999-round')]);
    await read();
    await read();
    expect(warn).toHaveBeenCalledTimes(1);
    // It does not hide a gateway failure in the same minute.
    cached.clear();
    gateway.mockRejectedValue(new Error('down'));
    await get().expect(503);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  const small = batch(247, 'treasury');
  const large = batch(495, 'treasury');
  const withReserves = (...rows: object[]) =>
    envelope([batch(298, 'reserves'), ...rows]);
  it('names a malformed amount as an unexpected answer, without its text', async () => {
    gateway.mockResolvedValue(
      withReserves({
        ...small,
        small_payments: { ...small.small_payments, amount: '1.5' },
      }),
    );
    await get().expect(503);
    expect(warn).toHaveBeenCalledWith(
      'Early treasury payments unavailable (unexpected list shape)',
    );
  });

  it.each([
    ['a continuation', envelope(batches, { next_cursor: 'more' })],
    ['one batch twice', withReserves(small, small)],
    ['an epoch after the tip', withReserves({ ...small, epoch: 605 })],
    ['parts that miss an amount', withReserves({ ...small, paid: '1' })],
    ['parts that miss a person', withReserves({ ...small, recipients: 40 })],
    [
      'a small payment among the large ones',
      withReserves({
        ...large,
        paid: '999999999999',
        large_payments: [
          { ...large.large_payments[0], amount: '999999999999' },
        ],
      }),
    ],
    [
      'a payment without a transaction',
      withReserves({
        ...small,
        small_payments: { ...small.small_payments, transactions: [] },
      }),
    ],
    ['no list', envelope(null)],
    ['no payments on Mainnet', envelope([])],
    ['no reserve payments on Mainnet', envelope([small])],
    ['no treasury payments on Mainnet', envelope([batch(298, 'reserves')])],
  ])('answers 503 for %s', async (_case, answer) => {
    gateway.mockResolvedValue(answer);
    await get().expect(503);
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('returns two empty groups on a network without such payments', async () => {
    network = 'preview';
    gateway.mockResolvedValue(envelope([]));
    const empty = { paid: '0', payments: 0, entries: [] };
    expect(await read()).toMatchObject({ treasury: empty, reserves: empty });
  });

  it('treats epochs 297 and 298 as ordinary rounds outside Mainnet', async () => {
    network = 'preview';
    const { reserves } = await read();
    expect(reserves.entries.slice(0, 2)).toMatchObject([
      { id: 'mir-reserves-298-round', wallets: [], test: false },
      { id: 'mir-reserves-297-round', wallets: [], test: false },
    ]);
  });

  describe('/catalyst-transfers', () => {
    const catalyst = () =>
      request(app.getHttpServer() as Parameters<typeof request>[0]).get(
        '/analytics/treasury-before-governance/catalyst-transfers',
      );
    const funded = [
      { fund: 13, entities: [{ slug: 'alpha', name: 'Alpha' }] },
      { fund: 12, entities: [] },
      { fund: 8, entities: [] },
    ];

    it('gives a transfer once with all of its funds and its whole amount', async () => {
      query
        .mockResolvedValueOnce([
          label('mir-treasury-341-transfer'),
          label('mir-treasury-495-transfer', { catalystFunds: [12, 13] }),
        ])
        .mockResolvedValueOnce(funded);
      const response = await catalyst().expect(200);
      const { transfers, funds } = response.body as CatalystTransfers;
      expect(transfers.map(({ id, funds }) => [id, funds])).toEqual([
        ['mir-treasury-495-transfer', [12, 13]],
        ['mir-treasury-341-transfer', [8]],
      ]);
      const recorded = record.entries.find(
        ({ id }) => id === 'mir-treasury-495-transfer',
      );
      expect(transfers[0]).toEqual({
        id: recorded.id,
        firstPaidAt: recorded.transactions[0].time,
        paid: recorded.paid,
        transactions: [
          {
            hash: recorded.transactions[0].hash,
            at: recorded.transactions[0].time,
          },
        ],
        funds: [12, 13],
      });
      expect(funds).toEqual(funded);
      expect(query).toHaveBeenLastCalledWith(expect.any(String), [
        [13, 12, 8],
        expect.any(Array),
      ]);
      expect(response.headers['cache-control']).toBe('public, max-age=60');
    });

    it('leaves out voter rewards, reserve payments, and transfers without a confirmed fund', async () => {
      query.mockResolvedValueOnce([
        label('mir-treasury-341-round'),
        label('mir-reserves-285-round', { catalystFunds: [5] }),
        label('mir-treasury-320-transfer', { catalystFunds: [] }),
        label('mir-treasury-374-transfer', { confirmed: false }),
      ]);
      expect((await catalyst().expect(200)).body).toEqual({
        transfers: [],
        funds: [],
      });
      expect(query).toHaveBeenCalledTimes(1);
    });

    it('answers 503, and lets nobody keep it, when the gateway cannot answer', async () => {
      gateway.mockRejectedValue(
        new GatewayGovernanceUnavailable('treasury/mir-batches', 404),
      );
      const response = await catalyst().expect(503);
      expect(response.headers['cache-control'] ?? '').not.toContain('max-age');
    });
  });
});
