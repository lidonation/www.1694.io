import { type INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { AddressInfo, Server } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hiddenWallet, mirBatches } from '../../test/mir-batches.fake';
import type { EarlyTreasuryPayments } from '../analytics/early-treasury-payments';
import { EarlyTreasuryPaymentsController } from '../analytics/early-treasury-payments.controller';
import { EarlyTreasuryPaymentsService } from '../analytics/early-treasury-payments.service';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { CHAIN_CACHE, GatewayActions } from '../governance/gateway-actions';
import { GovernanceService } from '../governance/governance.service';
import { catalogue } from '../mcp/agent-tools/catalogue';
import { createPublicFetcher } from '../mcp/agent-tools/public-fetcher';
import { runTool } from '../mcp/agent-tools/tool';
import type { RouteAnswer } from './contract';
import { SiteLinks } from './entity-readers';
import { AnswersModule, forgetAnswers, openGuards } from './public-api.fixture';
import { configurePublicApi } from './public-api.http';
import { hasStakeAddress } from './stake-address';
import { PublicTreasuryController } from './treasury.controller';
import { getTreasuryBeforeGovernance } from './treasury.routes';

const READ_AT = '2026-12-31T10:00:00.000Z';
const EPOCH = 604;
const PATH = '/v1/treasury/before-governance';
type Answer = RouteAnswer<typeof getTreasuryBeforeGovernance>;
type ToolAnswer = {
  treasury: { paidAda: string; payments: number };
  reserves: { paidAda: string; payments: number };
  entries: { id: string; paidAda: string; payments: number }[];
  pages: number;
};

const asAda = (lovelace: string) =>
  lovelace.replace(/(\d{6})$/, '.$1').replace(/\.?0+$/, '');

/** The site's route, `/v1` and the agent tool, on one reader and one gateway answer. */
describe('GET /v1/treasury/before-governance', () => {
  let app: INestApplication;
  let origin: string;
  let network: string;
  let tip: number;
  const gateway = vi.fn<() => Promise<unknown>>();
  const query = vi.fn<() => Promise<unknown[]>>();
  const answer = (data: unknown) => ({
    source: 'dbsync',
    history: 'verified',
    epoch: EPOCH,
    updated_at: READ_AT,
    next_cursor: null as string | null,
    data,
  });
  const get = async (path: string) => {
    forgetAnswers(app);
    const response = await fetch(origin + path);
    return { response, text: await response.text() };
  };
  const read = async () => {
    const { response, text } = await get(PATH);
    expect([response.status, text]).toEqual([200, text]);
    const body = JSON.parse(text) as Answer;
    expect(getTreasuryBeforeGovernance.output.parse(body)).toEqual(body);
    return { ...body, text, response };
  };
  const ask = async (input: object) => {
    const tool = catalogue.find(
      ({ name }) => name === 'get_early_treasury_payments',
    );
    const outcome = await runTool(tool, input, {
      fetcher: createPublicFetcher({ apiUrl: origin }),
      siteUrl: 'https://www.1694.io/en',
    });
    if (outcome.status !== 'ok') throw new Error(JSON.stringify(outcome));
    return outcome.result as unknown as ToolAnswer;
  };

  beforeEach(async () => {
    network = 'mainnet';
    tip = EPOCH;
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    gateway.mockReset().mockResolvedValue(answer(mirBatches));
    query.mockReset().mockResolvedValue([]);
    const testing = await Test.createTestingModule({
      imports: [AnswersModule],
      controllers: [EarlyTreasuryPaymentsController, PublicTreasuryController],
      providers: [
        EarlyTreasuryPaymentsService,
        SiteLinks,
        {
          provide: BlockfrostService,
          useValue: { readGatewayGovernance: gateway },
        },
        {
          provide: CHAIN_CACHE,
          useValue: {
            get: () => Promise.resolve(null),
            set: () => Promise.resolve(),
          },
        },
        {
          provide: GatewayActions,
          useValue: {
            point: () =>
              Promise.resolve({
                updatedAt: '2026-12-31T22:00:00.000Z',
                epoch: tip,
              }),
          },
        },
        {
          provide: GovernanceService,
          useValue: { getChainEpoch: () => Promise.resolve(tip) },
        },
        { provide: ConfigService, useValue: { get: () => network } },
        { provide: getDataSourceToken(), useValue: { query } },
      ],
    }).compile();
    app = testing.createNestApplication({ bodyParser: false });
    configurePublicApi(app, {
      maxRequests: 50,
      requestTimeoutMs: 5000,
      ...openGuards,
    });
    await app.listen(0, '127.0.0.1');
    origin = `http://127.0.0.1:${((app.getHttpServer() as Server).address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await app.close();
  });

  it('gives the same totals and entries as the site and the agent tool', async () => {
    const site = JSON.parse(
      (await get('/analytics/treasury-before-governance')).text,
    ) as EarlyTreasuryPayments;
    const { data, freshness } = await read();
    expect(freshness).toEqual({
      updatedAt: READ_AT,
      epoch: EPOCH,
      stale: false,
    });
    expect(data.treasury).toMatchObject({
      paidLovelace: '302274674814947',
      payments: 121598,
    });
    for (const pot of ['treasury', 'reserves'] as const) {
      expect(data[pot].paidLovelace).toBe(site[pot].paid);
      expect(data[pot].payments).toBe(site[pot].payments);
      expect(
        data[pot].entries.map((entry) => [
          entry.id,
          entry.paidLovelace,
          entry.payments,
          entry.test,
          entry.transactions,
        ]),
      ).toEqual(
        site[pot].entries.map((entry) => [
          entry.id,
          entry.paid,
          entry.recipients,
          entry.test,
          entry.transactions,
        ]),
      );

      const first = await ask({ pot });
      expect(first[pot]).toEqual({
        paidAda: asAda(site[pot].paid),
        payments: site[pot].payments,
      });
      const listed = [...first.entries];
      for (let page = 2; page <= first.pages; page++)
        listed.push(...(await ask({ pot, page })).entries);
      expect(
        listed.map(({ id, paidAda, payments }) => [id, paidAda, payments]),
      ).toEqual(
        site[pot].entries.map(({ id, paid, recipients }) => [
          id,
          asAda(paid),
          recipients,
        ]),
      );
    }
  });

  it('dates a kept answer by its own block, not by the newest one', async () => {
    await read();
    tip = EPOCH + 1;
    expect((await read()).freshness).toEqual({
      updatedAt: READ_AT,
      epoch: EPOCH,
      stale: false,
    });
    tip = EPOCH + 3;
    expect((await read()).freshness).toMatchObject({
      epoch: EPOCH,
      stale: true,
    });
  });

  it('has no address at all, and no sum of the two pots', async () => {
    const { data, text } = await read();
    expect(hasStakeAddress(JSON.stringify(mirBatches))).toBe(true);
    expect(text).not.toContain(hiddenWallet);
    // Left out by the schema, not replaced with a note.
    expect(text).not.toMatch(/stake|wallet|address/i);
    const sum =
      BigInt(data.treasury.paidLovelace) + BigInt(data.reserves.paidLovelace);
    for (const extra of [0n, 600_000_000n])
      expect(text).not.toContain(String(sum + extra));
  });

  it('gives the report of October 2021 without a purpose, and no unconfirmed text', async () => {
    const label = {
      confirmed: true,
      purpose: null as string | null,
      catalystFunds: [] as number[],
      sources: [{ url: 'https://example.org/report', supports: 'Page 65' }],
      readOn: '2026-12-31',
      reviewer: 'Reviewer name',
      reviewedOn: '2026-12-31',
      entity: null as unknown,
    };
    query.mockResolvedValue([
      { ...label, entryId: 'mir-reserves-298-transfer' },
      {
        ...label,
        entryId: 'mir-treasury-374-transfer',
        confirmed: false,
        purpose: 'Unchecked text',
      },
    ]);
    const { data, text } = await read();
    expect(data.reserves.entries[0]).toMatchObject({
      id: 'mir-reserves-298-transfer',
      paidLovelace: '318199980000000',
      purpose: null,
      sources: [
        {
          url: 'https://example.org/report',
          supports: 'Page 65',
          readAt: '2026-12-31',
        },
      ],
      url: 'https://www.1694.io/cardano-governance-proposals/mir-reserves-298-transfer',
    });
    expect(text).not.toMatch(/Unchecked text|Reviewer name/);
  });

  it('answers 503, kept by nobody, when the gateway cannot answer', async () => {
    gateway.mockRejectedValue(new Error('socket hang up'));
    const { response, text } = await get(PATH);
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toMatch(/^\d+$/);
    expect(response.headers.get('cache-control') ?? '').not.toContain('public');
    expect(text).not.toMatch(/mir-|paidLovelace/);
  });

  it('gives two empty groups on a network without such payments', async () => {
    network = 'preview';
    gateway.mockResolvedValue(answer([]));
    const empty = { paidLovelace: '0', payments: 0, entries: [] as unknown[] };
    expect((await read()).data).toEqual({ treasury: empty, reserves: empty });
  });
});
