#!/usr/bin/env ts-node
/**
 * Preview-only operator CLI for the Adder shadow experiment (#557). It never touches application
 * tables: the shadow and analytical projections live in their own schemas or databases.
 *
 *   ADDER_EVENTS_URL      database holding Adder's `adder_events` or the webhook inbox (single writer)
 *   ADDER_SOURCE          `inbox` (durable webhook, recommended) or `postgres` (Adder's jsonb output)
 *   SHADOW_DATABASE_URL   database for the shadow schema (ADDER_SHADOW_SCHEMA, default adder_shadow)
 *   ANALYTICS_DATABASE_URL  optional separate database for ADDER_ANALYTICS_SCHEMA (default adder_analytics)
 *
 *   init <slot>.<hash>.<blockNumber> | origin
 *   receive [port]            durable webhook inbox for Adder's `webhook` output (state-path set)
 *   run [--follow] [--governance-only]
 *                             apply events; exits 3 when halted (restart Adder at `intersect`).
 *                             --governance-only: Adder sends no transaction events, so the
 *                             per-block transaction completeness check is off (pair with verify)
 *   status | intersect
 *   analytics [catch-up | rebuild | reconcile]   (default reconcile)
 *   verify <fromHeight> <toHeight> [koiosUrl]
 */
import { createServer } from 'node:http';
import axios from 'axios';
import { DataSource } from 'typeorm';
import { PREVIEW_NETWORK_MAGIC } from '../src/adder-shadow/adder-events';
import {
  PostgresAnalyticsStore,
  catchUpAnalytics,
  rebuildAnalytics,
  reconcileAnalytics,
} from '../src/adder-shadow/analytics-projection';
import {
  PREVIEW_SLOT_OFFSET,
  checksPass,
  compareBlockRange,
  compareSets,
} from '../src/adder-shadow/independent-check';
import {
  adderPostgresSource,
  runShadowBatch,
} from '../src/adder-shadow/shadow-consumer';
import {
  formatIntersect,
  initShadow,
  intersectPoints,
  readCheckpoint,
  shadowSchema,
} from '../src/adder-shadow/shadow-store';
import {
  inboxHandler,
  inboxSource,
  initInbox,
} from '../src/adder-shadow/webhook-inbox';

const env = (name: string, fallback?: string) => {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`${name} is required`);
  return value;
};
const connect = (url: string) =>
  new DataSource({ type: 'postgres', url }).initialize();
const print = (value: unknown) => console.log(JSON.stringify(value));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ANALYTICS_ACTIONS = ['catch-up', 'rebuild', 'reconcile'];
const height = (value: string | undefined) => {
  const n = Number(value);
  if (value === undefined || !Number.isSafeInteger(n) || n < 0)
    throw new Error('verify needs <fromHeight> <toHeight> [koiosUrl]');
  return n;
};

async function verify(
  shadow: DataSource,
  schema: string,
  from: number,
  to: number,
  koios: string,
) {
  const s = shadowSchema(schema);
  const blocks = await shadow.query<
    { block_hash: string; slot: string; block_number: string }[]
  >(
    `SELECT block_hash, slot, block_number FROM ${s}.blocks WHERE block_number BETWEEN $1 AND $2`,
    [from, to],
  );
  const refs = blocks.map((b) => ({
    hash: b.block_hash,
    slot: Number(b.slot),
    number: Number(b.block_number),
  }));
  if (!refs.length) throw new Error('no shadow blocks in range');
  const independent: { height: number; hash: string }[] = [];
  for (let h = from; h <= to; h += 1000) {
    const { data } = await axios.get<{ hash: string; block_height: number }[]>(
      `${koios}/blocks`,
      {
        params: {
          block_height: `gte.${h}`,
          and: `(block_height.lte.${Math.min(to, h + 999)})`,
          select: 'hash,block_height',
          order: 'block_height.asc',
        },
      },
    );
    independent.push(
      ...data.map((b) => ({ height: b.block_height, hash: b.hash })),
    );
  }
  // reduce, not Math.min(...slots): spreading a long range overflows the call stack.
  const [lo, hi] = refs
    .reduce(
      ([min, max], r) => [Math.min(min, r.slot), Math.max(max, r.slot)],
      [Infinity, -Infinity],
    )
    .map((slot) => slot + PREVIEW_SLOT_OFFSET);
  const between = `(block_time.gte.${lo},block_time.lte.${hi})`;
  const list = async (path: string, field: string) => {
    const values: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data } = await axios.get<Record<string, string>[]>(
        `${koios}/${path}`,
        { params: { and: between, select: field, limit: 1000, offset } },
      );
      values.push(...data.map((r) => r[field]));
      if (data.length < 1000) return values;
    }
  };
  const ours = async (table: string) =>
    (
      await shadow.query<{ tx_hash: string }[]>(
        `SELECT DISTINCT tx_hash FROM ${s}.${table} WHERE slot BETWEEN $1 AND $2`,
        [lo - PREVIEW_SLOT_OFFSET, hi - PREVIEW_SLOT_OFFSET],
      )
    ).map((r) => r.tx_hash);
  const range = compareBlockRange(refs, independent, from, to);
  const sets = [
    compareSets(
      'vote transactions',
      await ours('votes'),
      await list('vote_list', 'vote_tx_hash'),
    ),
    compareSets(
      'proposal transactions',
      await ours('proposals'),
      await list('proposal_list', 'proposal_tx_hash'),
    ),
  ];
  return { pass: checksPass(range, sets), range, sets };
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const magic = Number(
    env('ADDER_NETWORK_MAGIC', String(PREVIEW_NETWORK_MAGIC)),
  );
  if (magic !== PREVIEW_NETWORK_MAGIC)
    throw new Error('the Adder shadow experiment is Preview-only');
  const schema = shadowSchema(env('ADDER_SHADOW_SCHEMA', 'adder_shadow'));
  const shadow = await connect(env('SHADOW_DATABASE_URL'));
  try {
    switch (command) {
      case 'init': {
        const [slot, hash, number] = (args[0] ?? '').split('.');
        const start =
          args[0] === 'origin'
            ? null
            : { slot: Number(slot), hash, number: Number(number) };
        if (
          start &&
          !(start.slot >= 0 && /^[0-9a-f]{64}$/.test(hash) && start.number >= 0)
        )
          throw new Error('init needs <slot>.<hash>.<blockNumber> or origin');
        await initShadow(shadow, schema, magic, start);
        return print(await readCheckpoint(shadow, schema));
      }
      case 'status':
        return print(await readCheckpoint(shadow, schema));
      case 'intersect':
        return console.log(
          formatIntersect(await intersectPoints(shadow, schema)),
        );
      case 'receive': {
        const inbox = await connect(env('ADDER_EVENTS_URL'));
        const table = env('ADDER_INBOX_TABLE', 'adder_inbox');
        await initInbox(inbox, table);
        const port = Number(args[0] ?? 3157);
        createServer(inboxHandler(inbox, table)).listen(port, '127.0.0.1');
        print({ receiving: `http://127.0.0.1:${port}/`, table });
        return new Promise<void>(() => undefined);
      }
      case 'run': {
        const source = await connect(env('ADDER_EVENTS_URL'));
        const events =
          env('ADDER_SOURCE', 'inbox') === 'postgres'
            ? adderPostgresSource(source)
            : inboxSource(source, env('ADDER_INBOX_TABLE', 'adder_inbox'));
        try {
          for (;;) {
            const run = await runShadowBatch({
              source: events,
              shadow,
              schema,
              networkMagic: magic,
              requireTransactions: !args.includes('--governance-only'),
            });
            if (run.applied || run.rollbacks || run.status === 'halted')
              print({ at: new Date().toISOString(), ...run });
            if (run.status === 'halted') {
              print({
                intersect: formatIntersect(
                  await intersectPoints(shadow, schema),
                ),
              });
              process.exitCode = 3;
              return;
            }
            if (run.status === 'caught-up') {
              if (!args.includes('--follow')) return;
              await sleep(2000);
            }
          }
        } finally {
          await source.destroy();
        }
      }
      case 'analytics': {
        const action = args[0] ?? 'reconcile';
        if (!ANALYTICS_ACTIONS.includes(action))
          throw new Error(`analytics needs ${ANALYTICS_ACTIONS.join(' | ')}`);
        const analyticsDb = process.env.ANALYTICS_DATABASE_URL
          ? await connect(process.env.ANALYTICS_DATABASE_URL)
          : shadow;
        try {
          const store = new PostgresAnalyticsStore(
            analyticsDb,
            env('ADDER_ANALYTICS_SCHEMA', 'adder_analytics'),
          );
          await store.init();
          if (action === 'rebuild')
            print({ rebuiltAt: await rebuildAnalytics(shadow, schema, store) });
          else if (action === 'catch-up')
            print(await catchUpAnalytics(shadow, schema, store));
          return print(await reconcileAnalytics(shadow, schema, store));
        } finally {
          if (analyticsDb !== shadow) await analyticsDb.destroy();
        }
      }
      case 'verify': {
        const [from, to] = [height(args[0]), height(args[1])];
        if (from > to) throw new Error('verify needs fromHeight <= toHeight');
        const report = await verify(
          shadow,
          schema,
          from,
          to,
          args[2] ?? 'https://preview.koios.rest/api/v1',
        );
        print(report);
        if (!report.pass) process.exitCode = 4;
        return;
      }
      default:
        throw new Error(`unknown command: ${command ?? ''}`);
    }
  } finally {
    await shadow.destroy();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
