import { Global, type INestApplication, Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DiscoveryModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { bech32 } from 'bech32';
import type { AddressInfo, Server } from 'node:net';
import { expect, vi } from 'vitest';
import { BlockfrostService } from '../../src/blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../../src/blockfrost/gateway-governance';
import { RequestBudget } from '../../src/blockfrost/request-budget';
import { ConstitutionLedgerService } from '../../src/constitution/constitution-ledger.service';
import { MetadataFetcher } from '../../src/drep/metadata-fetcher';
import { resetProfileMetricsCache } from '../../src/governance/profile-metrics';
import { Answers } from '../../src/public-api/answers';
import { PublicApiController } from '../../src/public-api/public-api.controller';
import { openGuards } from '../../src/public-api/public-api.fixture';
import { configurePublicApi } from '../../src/public-api/public-api.http';
import { PublicDataModule } from '../../src/public-api/public-data.module';
import { PUBLIC_ROUTES } from '../../src/public-api/routes';
import { hasStakeAddress } from '../../src/public-api/stake-address';

export const STAKE_HEX = `e0${'ab'.repeat(28)}`;
export const STAKE = bech32.encode(
  'stake_test',
  bech32.toWords(Buffer.from(STAKE_HEX, 'hex')),
  128,
);
/** The chain of these tests: an epoch is a day, and epoch 100 is the current one. */
export const TIP_EPOCH = 100;
export const UPDATED = '2026-12-28T10:00:00.000Z';
export const FRESHNESS = { updatedAt: UPDATED, epoch: TIP_EPOCH, stale: false };

type Query = Record<string, string | number>;
/** Answers of the gateway by the start of their route. The longest match wins. */
export type GatewayAnswers = Record<
  string,
  (route: string, query: Query) => unknown
>;

/** The gateway's envelope. A numbered page has no `next_cursor`. */
const envelope = (updated: string, data: unknown, more: object = {}) => ({
  source: 'dbsync',
  network: 'preview',
  epoch: TIP_EPOCH,
  slot: 1,
  block_height: 1,
  updated_at: updated,
  data,
  next_cursor: null as string | null,
  ...more,
});

/** One numbered page of `rows`, as the gateway sends it. */
export function gatewayPage(rows: unknown[], { page, limit }: Query) {
  const [number, size] = [Number(page), Number(limit)];
  return {
    data: rows.slice((number - 1) * size, number * size),
    next_cursor: undefined,
    pagination: {
      page: number,
      limit: size,
      total: rows.length,
      total_pages: Math.ceil(rows.length / size),
    },
  };
}

/**
 * `/v1` over HTTP with its own module and readers. Only the outside is replaced: the
 * gateway, the ledger, the database and other people's documents.
 */
export async function servePublicApi(answers: GatewayAnswers) {
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
  resetProfileMetricsCache();
  let updated = UPDATED;
  /** Paths asked before, whose answer may be a kept one. */
  const asked = new Set<string>();
  /** Routes that fail, by their start. `… 404` answers that nothing is there. */
  const broken = new Set<string>();
  const read = (route: string) => {
    for (const name of broken) {
      const [start, status] = name.split(' ');
      if (!route.startsWith(start)) continue;
      if (status) throw new GatewayGovernanceUnavailable(route, Number(status));
      throw new Error('socket hang up');
    }
  };
  const all: GatewayAnswers = {
    tip: () => ({
      network: 'preview',
      epoch_seconds: 86_400,
      epoch_start_time: 1_798_416_000,
    }),
    ...answers,
  };
  const answer = (route: string, query: Query): unknown => {
    read(route);
    const [start] = Object.keys(all)
      .filter((name) => route.startsWith(name))
      .sort((a, b) => b.length - a.length);
    if (start === undefined) throw new Error(`No answer for ${route}`);
    return all[start](route, query);
  };
  const chain = {
    gatewayDrepDirectorySnapshotNetwork: 'preview',
    readGatewayGovernance: vi.fn(async (route: string, query: Query = {}) => {
      await Promise.resolve();
      const data = answer(route, query);
      return data !== null && typeof data === 'object' && 'data' in data
        ? envelope(updated, data.data, data)
        : envelope(updated, data);
    }),
    getGatewayDrepVotingData: vi.fn(
      async (route: string, query: string, id: string) => {
        await Promise.resolve();
        return {
          epoch: TIP_EPOCH,
          updated_at: updated,
          history: 'verified',
          ...(answer(
            `${route}/${id}`,
            Object.fromEntries(new URLSearchParams(query)),
          ) as object),
        };
      },
    ),
    getProposalWithdrawals: vi.fn(async (hash: string) => {
      await Promise.resolve();
      return answer(`withdrawals/${hash}`, {});
    }),
    getProposal: vi.fn(async (hash: string) => {
      await Promise.resolve();
      return answer(`description/${hash}`, {});
    }),
    getEpochParameters: vi.fn(async (epoch: number) => {
      await Promise.resolve();
      return answer(`parameters/${epoch}`, {});
    }),
  };
  const db = { query: vi.fn().mockResolvedValue([]) };
  const ledger = { read: vi.fn().mockResolvedValue(null) };
  const documents = { fetch: vi.fn().mockRejectedValue(new Error('offline')) };

  @Global()
  @Module({
    providers: [{ provide: getDataSourceToken(), useValue: db }, Answers],
    exports: [getDataSourceToken(), Answers],
  })
  class SharedModule {}

  const testing = await Test.createTestingModule({
    imports: [
      SharedModule,
      DiscoveryModule,
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        ignoreEnvVars: true,
        load: [
          () => ({
            CARDANO_NETWORK: 'preview',
            CARDANO_API_URL: 'https://cardano-preview.blockfrost.io/api/v0',
            DELEGATION_COUNT_ENABLED: 'true',
            DELEGATION_STAKE_ENABLED: 'true',
            DELEGATION_SIZES_ENABLED: 'true',
          }),
        ],
      }),
      PublicDataModule,
    ],
    controllers: [PublicApiController],
  })
    .overrideProvider(BlockfrostService)
    .useValue(chain)
    .overrideProvider(RequestBudget)
    .useValue({})
    .overrideProvider(ConstitutionLedgerService)
    .useValue(ledger)
    .overrideProvider(MetadataFetcher)
    .useValue(documents)
    .compile();
  const app: INestApplication = testing.createNestApplication({
    bodyParser: false,
  });
  configurePublicApi(app, {
    maxRequests: 200,
    requestTimeoutMs: 5000,
    ...openGuards,
  });
  await app.listen(0, '127.0.0.1');
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;

  return {
    app,
    broken,
    chain,
    db,
    ledger,
    documents,
    /** Checks any answer for stake addresses, and a good one against its definition. */
    async get(path: string, headers: Record<string, string> = {}) {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        headers,
      });
      const text = await response.text();
      expect(hasStakeAddress(text)).toBe(false);
      if (response.status === 200) {
        const [url, search] = path.split('?');
        const { output, query, cacheSeconds, final } = PUBLIC_ROUTES.find(
          (route) =>
            new RegExp(`^${route.path.replace('{id}', '[^/]+')}$`).test(url),
        );
        const answer = JSON.parse(text) as Record<string, unknown>;
        // The same after the schema has picked from it again: nothing extra got out.
        expect(output.parse(answer)).toEqual(answer);
        const known = [...new URLSearchParams(search).keys()].every((name) =>
          Object.hasOwn(query.shape, name),
        );
        const [, scope, age] = response.headers
          .get('cache-control')
          .match(/^(public|private), max-age=(\d+)$/);
        expect(scope).toBe(known ? 'public' : 'private');
        const seconds = final?.when(answer) ? final.cacheSeconds : cacheSeconds;
        if (asked.has(path)) expect(Number(age)).toBeLessThanOrEqual(seconds);
        else expect(Number(age)).toBe(seconds);
        asked.add(path);
      }
      return {
        status: response.status,
        headers: response.headers,
        body: (text ? JSON.parse(text) : null) as {
          data?: unknown;
          page?: { totalItems: number; totalPages: number };
          issues?: unknown;
          totals?: unknown;
          freshness?: unknown;
        },
      };
    },
    /** Moves the gateway's `updated_at`. */
    setUpdated(value: string) {
      updated = value;
    },
    /** Drops the kept answers, so the next request reads its source again. */
    forget() {
      Object.assign(app.get(Answers), new Answers());
      asked.clear();
    },
    async close() {
      await app.close();
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    },
  };
}
export type PublicApi = Awaited<ReturnType<typeof servePublicApi>>;

/** A CIP-129 DRep ID from one repeated byte. */
export const drepId = (byte: string, script = false) =>
  bech32.encode(
    'drep',
    bech32.toWords(
      Buffer.from(`${script ? '23' : '22'}${byte.repeat(28)}`, 'hex'),
    ),
  );

export const drepRow = (id: string, more: object = {}) => {
  const hex = Buffer.from(bech32.fromWords(bech32.decode(id).words)).toString(
    'hex',
  );
  return {
    drep_id: id,
    hex,
    has_script: hex.startsWith('23'),
    amount: '100',
    retired: false,
    registered: true,
    active: true,
    voted_actions: 3,
    delegating_addresses: 12,
    metadata: null as object | null,
    ...more,
  };
};

/** The gateway's DRep directory: numbered pages, or one DRep by its ID. */
export function directoryAnswer(rows: ReturnType<typeof drepRow>[]) {
  const capture = {
    snapshot: 'capture',
    voting_power_epoch: TIP_EPOCH,
    block_hash: 'a'.repeat(64),
  };
  return (_: string, query: Query) => {
    if (query.drep !== undefined)
      return {
        data: rows.filter((row) => row.drep_id === query.drep),
        ...capture,
      };
    const listed = rows
      .filter(
        (row) =>
          row.registered &&
          (!query.status || row.active === (query.status === 'active')),
      )
      .sort(
        (a, b) =>
          Number(BigInt(b.amount) - BigInt(a.amount)) ||
          (a.drep_id < b.drep_id ? -1 : 1),
      );
    return { ...gatewayPage(listed, query), ...capture };
  };
}
