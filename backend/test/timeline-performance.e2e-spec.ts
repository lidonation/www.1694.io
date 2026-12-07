import { Controller, Get } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { Server } from 'node:http';
import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { loadDRepTimeline } from '../src/governance/drep-timeline';
import { loadTimelineFigures } from '../src/governance/timeline-figures';
import { TIMELINE_FIGURES_SQL } from '../src/governance/drep-timeline.sql';
import { prepareTimelineDatabase } from './fixtures/timeline-database';

const stats = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  return {
    p50: sorted[Math.ceil(sorted.length * 0.5) - 1],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
  };
};
it('measures isolated cold/warm list and figures costs with bounded aggregate/provider work', async () => {
  if (!process.env.TIMELINE_TEST_DATABASE_URL)
    throw Error('Set TIMELINE_TEST_DATABASE_URL to an isolated database');
  const metrics = {
    queries: 0,
    aggregates: 0,
    capture: false,
    hot: [] as Array<{ sql: string; parameters: unknown[] }>,
  };
  const db = await new DataSource({
    type: 'postgres',
    url: process.env.TIMELINE_TEST_DATABASE_URL,
    extra: { max: 1 },
    logging: ['query'],
    logger: {
      logQuery(sql: string, parameters?: unknown[]) {
        metrics.queries++;
        if (sql === TIMELINE_FIGURES_SQL) metrics.aggregates++;
        if (
          metrics.capture &&
          (sql.includes('AS matching_count') ||
            sql.includes('AS stake_complete'))
        )
          metrics.hot.push({ sql, parameters: parameters ?? [] });
      },
      logQueryError() {},
      logQuerySlow() {},
      logSchemaBuild() {},
      logMigration() {},
      log() {},
    },
  }).initialize();
  const cleanup = await prepareTimelineDatabase(db);
  const chainCalls = { count: 0 };
  const chain = {
    getLatestBlock: () => {
      chainCalls.count++;
      return Promise.resolve({ epoch: 609 });
    },
  } as unknown as BlockfrostService;
  @Controller('benchmark')
  class BenchmarkController {
    @Get('list') list() {
      return loadDRepTimeline(db, chain, 'drep', 609, [0, 432_000_000]);
    }
    @Get('figures') figures() {
      return loadTimelineFigures(db, 'preview', 'drep', 609);
    }
  }
  const module = await Test.createTestingModule({
    controllers: [BenchmarkController],
  }).compile();
  const app = module.createNestApplication({ logger: false });
  await app.init();
  const http = () => request(app.getHttpServer() as Server);
  try {
    await db.query(
      `CREATE INDEX ON proposal_votes(voter,proposal_id); CREATE INDEX ON drep_timeline_event(drep_id,epoch); CREATE INDEX ON drep_timeline_event(stake_address,timestamp,slot,id)`,
    );
    const results = [];
    for (const [name, votes, delegations] of [
      ['small', 12, 40],
      ['large', 1338, 12000],
    ] as const) {
      await db.query(`TRUNCATE dreps,proposal_votes,drep_timeline_event; INSERT INTO dreps VALUES ('drep','',null);
      INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote,block_time,vote_epoch,block_slot) SELECT 'p-'||i,'drep','drep','yes',to_timestamp((550+i%60)*432000.0),550+i%60,i FROM generate_series(1,${votes}) i;
      INSERT INTO drep_timeline_event(event_type,timestamp,epoch,slot,tx_hash,drep_id,stake_address,previous_drep,metadata) SELECT 'delegation',to_timestamp((550+i%60)*432000.0),550+i%60,i,'tx-'||i,'drep','stake-'||i,'old','{"total_stake":"1000000000"}' FROM generate_series(1,${delegations}) i; ANALYZE`);
      const plans: Record<string, unknown> = {
        figures: await db.query<unknown[]>(
          'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ' + TIMELINE_FIGURES_SQL,
          [['drep'], 609, false],
        ),
      };
      metrics.hot = [];
      metrics.capture = true;
      await loadDRepTimeline(db, chain, 'drep', 609, [0, 432_000_000]);
      metrics.capture = false;
      for (const [index, query] of metrics.hot.entries())
        plans[index === 0 ? 'record' : 'page'] = await db.query<unknown[]>(
          'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ' + query.sql,
          query.parameters,
        );
      for (const concurrency of [1, 4]) {
        metrics.queries = 0;
        metrics.aggregates = 0;
        const list: number[] = [],
          cold: number[] = [],
          warm: number[] = [];
        const before = chainCalls.count;
        for (let round = 0; round < 20; round++) {
          await db.query(
            `UPDATE timeline_figures_revision SET revision=revision+1`,
          );
          await Promise.all(
            Array.from({ length: concurrency }, async () => {
              await Promise.all([
                (async () => {
                  const t = performance.now();
                  await http().get('/benchmark/list').expect(200);
                  list.push(performance.now() - t);
                })(),
                (async () => {
                  const t = performance.now();
                  await http().get('/benchmark/figures').expect(200);
                  cold.push(performance.now() - t);
                })(),
              ]);
            }),
          );
          await Promise.all(
            Array.from({ length: concurrency }, async () => {
              const t = performance.now();
              await http().get('/benchmark/figures').expect(200);
              warm.push(performance.now() - t);
            }),
          );
        }
        expect(metrics.aggregates).toBe(20);
        expect(chainCalls.count - before).toBeLessThanOrEqual(1);
        results.push({
          name,
          votes,
          delegations,
          concurrency,
          samples: list.length,
          list: stats(list),
          coldFigures: stats(cold),
          warmFigures: stats(warm),
          queries: metrics.queries,
          aggregateQueries: metrics.aggregates,
          providerCalls: chainCalls.count - before,
          plans: concurrency === 1 ? plans : undefined,
        });
      }
    }
    if (process.env.TIMELINE_BENCH_OUTPUT)
      writeFileSync(
        process.env.TIMELINE_BENCH_OUTPUT,
        JSON.stringify(results, null, 2) + '\n',
      );
  } finally {
    await app.close();
    await cleanup();
    await db.destroy();
  }
}, 120000);
