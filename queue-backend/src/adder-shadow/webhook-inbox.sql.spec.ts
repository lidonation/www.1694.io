import { randomBytes } from 'node:crypto';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { blockEvents, hash } from './adder-shadow.fixtures';
import { runShadowBatch } from './shadow-consumer';
import { initShadow } from './shadow-store';
import { inboxHandler, inboxSource, initInbox } from './webhook-inbox';

const url =
  process.env.METRICS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

describe.skipIf(!url)('durable webhook inbox', () => {
  let db: DataSource;
  let server: Server;
  let endpoint: string;
  const table = `adder_inbox_t${randomBytes(4).toString('hex')}`;
  const schema = `adder_shadow_t${randomBytes(4).toString('hex')}`;
  const post = (body: string, id?: string) =>
    fetch(endpoint, {
      method: 'POST',
      body,
      headers: id ? { 'x-adder-delivery-id': id } : {},
    });

  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    await initInbox(db, table);
    server = createServer(inboxHandler(db, table));
    await new Promise<void>((resolve) => server.listen(0, resolve));
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });
  afterAll(async () => {
    await new Promise((resolve) => server?.close(resolve));
    await db?.query(`DROP TABLE IF EXISTS ${table}`);
    await db?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    if (db?.isInitialized) await db.destroy();
  });

  it('keeps CIP-68 NUL escapes, stores a replayed delivery once and feeds the shadow', async () => {
    const start = { number: 1, slot: 10, hash: hash('w-start') };
    await initShadow(db, schema, 2, start);
    const docs = [
      JSON.stringify({
        type: 'input.rollback',
        payload: { blockHash: start.hash, slotNumber: start.slot },
      }),
      ...blockEvents({
        ref: { number: 2, slot: 20, hash: hash('w2') },
        txs: [
          ...Array.from({ length: 10 }, (_, i) => ({ hash: hash(`w2f${i}`) })),
          {
            hash: hash('w2t'),
            votes: [{ voter: 'v', action: 'a', vote: 'No' }],
          },
        ],
      }).map((d) =>
        d.includes('input.transaction')
          ? d.replace(
              '"outputs":[]',
              '"outputs":[{"assets":[{"name":"\\u0000\\u0014\\u00df\\u0010USDM"}]}]',
            )
          : d,
      ),
      JSON.stringify({
        type: 'input.rollback',
        payload: { blockHash: hash('w2'), slotNumber: 20 },
      }),
    ];
    for (const [i, d] of docs.entries())
      expect((await post(d, `delivery-${i}`)).status).toBe(204);
    expect((await post(docs[1], 'delivery-1')).status).toBe(204);
    const rows = await db.query<{ body: string }[]>(
      `SELECT body FROM ${table} ORDER BY position`,
    );
    expect(rows).toHaveLength(docs.length);
    expect(rows.filter((r) => r.body.includes('\\u0000'))).toHaveLength(11);
    const run = await runShadowBatch({
      source: inboxSource(db, table),
      shadow: db,
      schema,
    });
    expect(run).toMatchObject({ status: 'caught-up', applied: 1 });
    expect(await db.query(`SELECT vote FROM ${schema}.votes`)).toEqual([
      { vote: 'No' },
    ]);
  });

  it('rejects deliveries Adder could not replay so the pipeline stops instead of skipping', async () => {
    expect((await post('{"type":"input.block"}')).status).toBe(400);
    expect((await post('not json', 'bad-body')).status).toBe(422);
    expect(
      await db.query(`SELECT 1 FROM ${table} WHERE delivery_id='bad-body'`),
    ).toEqual([]);
  });
});
