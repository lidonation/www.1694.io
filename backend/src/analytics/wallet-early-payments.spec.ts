import { Logger, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { CHAIN_CACHE } from '../governance/gateway-actions';
import { EarlyTreasuryPaymentsService } from './early-treasury-payments.service';
import { WalletEarlyPaymentsController } from './wallet-early-payments.controller';

const STAKE = 'stake1u9lj53gy6v0fx6lqvjzeuuq2fkwlr4stnsdgkf56vm6cw5qtfdmv3';
const STAKE_HEX = 'e17f2a4504d31e936be064859e700a4d9df1d60b9c1a8b269a66f58750';
const PREVIEW_STAKE =
  'stake_test1uqehkck0lajq8gr28t9uxnuvgcqrc6070x3k9r8048z8y5gssrtvn';
const DREP = 'drep1yg7s3wsvh4jmmv5fys6hrsnrkch8x6zfamgd8nhfvhz5r2ctdy57k';

const payment = (epoch: number, pot: string, more: object = {}) => ({
  epoch,
  pot,
  certified: '900000',
  paid: '300000',
  transactions: [{ tx_hash: 'ab'.repeat(32), at: '2021-08-19T21:44:51Z' }],
  ...more,
});
const envelope = (data: unknown, more: object = {}) => ({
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

describe('GET /voters/:stakeKey/payments-before-governance', () => {
  let app: INestApplication;
  let network: string;
  const warn = vi.fn<(message: string) => void>();
  const gateway = vi.fn<(...args: unknown[]) => Promise<unknown>>();
  const query = vi.fn<() => Promise<unknown[]>>();
  const cache = { get: vi.fn(), set: vi.fn() };
  const get = (address = STAKE) =>
    request(app.getHttpServer() as Parameters<typeof request>[0]).get(
      `/voters/${address}/payments-before-governance`,
    );
  const read = async () =>
    (await get().expect(200)).body as {
      payments: Array<Record<string, unknown>>;
    };

  beforeEach(async () => {
    network = 'mainnet';
    vi.stubEnv('CARDANO_NETWORK', 'mainnet');
    vi.clearAllMocks();
    gateway.mockReset().mockResolvedValue(envelope([]));
    query.mockReset().mockResolvedValue([]);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(warn);
    app = await createValidationTestApp(WalletEarlyPaymentsController, [
      EarlyTreasuryPaymentsService,
      {
        provide: BlockfrostService,
        useValue: { readGatewayGovernance: gateway },
      },
      { provide: CHAIN_CACHE, useValue: cache },
      { provide: ConfigService, useValue: { get: () => network } },
      { provide: getDataSourceToken(), useValue: { query } },
    ]);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await app.close();
  });
  afterAll(() => vi.unstubAllEnvs());

  it('lists what the address was paid, newest first, with the date, epoch and pot', async () => {
    gateway.mockResolvedValue(
      envelope([
        payment(285, 'reserves', {
          transactions: [
            { tx_hash: 'cd'.repeat(32), at: '2021-08-20T08:00:00Z' },
            { tx_hash: 'ab'.repeat(32), at: '2021-08-19T21:44:51Z' },
          ],
        }),
        payment(341, 'treasury', { paid: '5000000' }),
      ]),
    );
    expect(await read()).toEqual({
      source: {
        name: 'Cardano gateway / payments before governance',
        readAt: '2026-12-31T10:00:00.000Z',
      },
      payments: [
        {
          id: 'mir-treasury-341-round',
          pot: 'treasury',
          epoch: 341,
          test: false,
          firstPaidAt: '2021-08-19T21:44:51Z',
          lastPaidAt: '2021-08-19T21:44:51Z',
          paid: '5000000',
          purposeConfirmed: false,
          purpose: null,
          catalystFunds: [],
          entity: null,
          sources: [],
          sourcesReadOn: null,
        },
        expect.objectContaining({
          id: 'mir-reserves-285-round',
          pot: 'reserves',
          paid: '300000',
          firstPaidAt: '2021-08-19T21:44:51Z',
          lastPaidAt: '2021-08-20T08:00:00Z',
        }),
      ],
    });
  });

  it('reads only this address, in either form', async () => {
    await get(STAKE_HEX).expect(200);
    expect(gateway).toHaveBeenCalledExactlyOnceWith(
      `stake/${STAKE}/mir-payments`,
      {},
      undefined,
      undefined,
    );
  });

  it('gives an empty list to an address without payments, and reads no labels', async () => {
    expect((await read()).payments).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('takes the purpose from the entry that the payment belongs to', async () => {
    gateway.mockResolvedValue(
      envelope([
        payment(341, 'treasury', { paid: '999999999999' }),
        payment(374, 'treasury', { paid: '1000000000000' }),
        payment(297, 'reserves', { paid: '100000000' }),
        payment(298, 'reserves', { paid: '1000000' }),
        payment(285, 'reserves', { paid: '2000000000000' }),
      ]),
    );
    query.mockResolvedValue([
      label('mir-treasury-341-round', { purpose: 'Voter rewards' }),
      label('mir-treasury-341-transfer'),
      label('mir-treasury-374-transfer', { confirmed: false }),
    ]);
    const { payments } = await read();
    expect(
      payments.map(({ id, test, purposeConfirmed, purpose }) => [
        id,
        test,
        purposeConfirmed,
        purpose,
      ]),
    ).toEqual([
      ['mir-treasury-374-transfer', false, false, null],
      ['mir-treasury-341-round', false, true, 'Voter rewards'],
      ['mir-reserves-298-transfer', false, false, null],
      ['mir-reserves-297-round', true, false, null],
      ['mir-reserves-285-round', false, false, null],
    ]);
    const text = JSON.stringify(payments);
    expect(text).not.toContain('Project Catalyst Fund 8');
    expect(text).not.toContain('Reviewer name');
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    [
      'the gateway has no such route',
      () => Promise.reject(new GatewayGovernanceUnavailable('stake', 404)),
    ],
    ['the gateway is down', () => Promise.reject(new Error('offline'))],
    [
      'a payment has no amount',
      () =>
        Promise.resolve(envelope([payment(341, 'treasury', { paid: '0' })])),
    ],
    [
      'a payment comes twice',
      () =>
        Promise.resolve(
          envelope([payment(341, 'treasury'), payment(341, 'treasury')]),
        ),
    ],
    [
      'a payment is from a later epoch',
      () => Promise.resolve(envelope([payment(605, 'treasury')])),
    ],
    [
      'the list is cut',
      () =>
        Promise.resolve(
          envelope([payment(341, 'treasury')], { next_cursor: 'x' }),
        ),
    ],
  ])('answers 503 when %s, and logs no address', async (_case, answer) => {
    gateway.mockImplementation(answer);
    const body = (await get().expect(503)).body as object;
    expect(body).not.toHaveProperty('payments');
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).not.toContain(STAKE);
  });

  it.each([
    ['a DRep ID', DREP],
    ['a stake address of another network', PREVIEW_STAKE],
    ['a mistyped stake address', STAKE.replace('fdmv3', 'fdmv4')],
  ])('refuses %s with 400 and asks the gateway nothing', async (_case, id) => {
    const response = await get(id).expect(400);
    expectValidationError(
      response.body as Record<string, unknown>,
      'param',
      'stakeKey',
    );
    expect(gateway).not.toHaveBeenCalled();
  });
});
