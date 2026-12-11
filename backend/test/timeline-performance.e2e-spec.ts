import 'reflect-metadata';
import { performance } from 'node:perf_hooks';
import { expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import type { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { canonicalActionId } from '../src/governance/action-id';
import { loadDRepTimeline } from '../src/governance/drep-timeline';
import { GatewayDRepTimeline } from '../src/governance/gateway-drep-timeline';
import { loadTimelineFigures } from '../src/governance/timeline-figures';
import { prepareTimelineDatabase } from './fixtures/timeline-database';

const hex = (n: number) => n.toString(16).padStart(64, '0');

/**
 * Work bounds, not wall-clock targets: a large chain record is walked once per
 * hold window however many readers ask, each list costs a fixed number of
 * database statements, and figures never touch the database.
 */
it('bounds gateway pages and database statements for a large record under concurrent readers', async () => {
  if (!process.env.TIMELINE_TEST_DATABASE_URL)
    throw Error('Set TIMELINE_TEST_DATABASE_URL to an isolated database');
  let statements = 0;
  const db = await new DataSource({
    type: 'postgres',
    url: process.env.TIMELINE_TEST_DATABASE_URL,
    extra: { max: 1 },
    logging: ['query'],
    logger: {
      logQuery: () => void statements++,
      logQueryError() {},
      logQuerySlow() {},
      logSchemaBuild() {},
      logMigration() {},
      log() {},
    },
  }).initialize();
  const cleanup = await prepareTimelineDatabase(db);
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  try {
    await db.query(`INSERT INTO dreps VALUES ('drep','',null);
      INSERT INTO drep (id) VALUES (1);
      INSERT INTO signature (id,"drepId","voterId",drep_bech32,"stakeKey") VALUES (1,1,'drep','drep','owner');
      INSERT INTO note (id,"drepId",title,content,visibility,"createdAt") SELECT i,1,'n'||i,'c','everyone',to_timestamp((550+i%60)*86400.0) FROM generate_series(1,500) i`);
    const votes = 1338;
    const events = Array.from({ length: votes }, (_, i) => ({
      kind: 'vote',
      tx_hash: hex(i + 1),
      epoch: 550 + (i % 60),
      slot: i,
      at: new Date((550 + (i % 60)) * 86_400_000 + i).toISOString(),
      anchor_url: null,
      anchor_hash: null,
      proposal_id: canonicalActionId(`${hex(100_000 + i)}#0`),
      vote: 'yes',
    }));
    const pages = { timeline: 0, record: 0 };
    const chain = {
      readGatewayGovernance: (
        route: string,
        query: { after?: string; offset: number; vote?: string },
      ) => {
        const envelope = (data: unknown, next: string | null) =>
          Promise.resolve({
            source: 'dbsync',
            epoch: 609,
            slot: 1,
            block_height: 1,
            updated_at: '2026-12-01T00:00:00Z',
            data,
            next_cursor: next,
          });
        if (route.endsWith('/timeline')) {
          pages.timeline++;
          const from = query.after ? Number(String(query.after).slice(1)) : 0;
          return envelope(
            events.slice(from, from + 100),
            from + 100 < votes ? `c${from + 100}` : null,
          );
        }
        pages.record++;
        const cast = query.vote === 'yes' ? events : [];
        return envelope(
          {
            total_items: cast.length,
            rows: cast.slice(query.offset, query.offset + 100).map((e) => ({
              vote: e.vote,
              vote_epoch: e.epoch,
              anchor_url: null,
            })),
          },
          null,
        );
      },
    } as unknown as BlockfrostService;
    const timeline = new GatewayDRepTimeline(chain);
    const list = () =>
      loadDRepTimeline(db, { chain, timeline }, 'drep', 609, [0, 86_400_000], {
        minItems: 100,
      });
    const started = performance.now();
    const answers = await Promise.all(Array.from({ length: 8 }, list));
    const elapsed = performance.now() - started;
    expect(answers.every((a) => a.matchingEventCount === votes + 500)).toBe(
      true,
    );
    expect(pages.timeline).toBe(Math.ceil(votes / 100));
    statements = 0;
    await list();
    // Aliases and the site page (an anonymous audience needs no lookup): fixed, independent of record size.
    expect(statements).toBe(2);
    expect(pages.timeline).toBe(Math.ceil(votes / 100));
    statements = 0;
    const figures = await loadTimelineFigures(chain, 'preview', 'drep', 609);
    expect(figures.summary.votes?.total).toBe(votes);
    expect(statements).toBe(0);
    expect(pages.record).toBe(Math.ceil(votes / 100) + 2);
    // Recorded for the MR; asserted only loosely so a busy runner cannot flake it.
    expect(elapsed).toBeLessThan(30_000);
  } finally {
    vi.unstubAllEnvs();
    await cleanup();
    await db.destroy();
  }
});
