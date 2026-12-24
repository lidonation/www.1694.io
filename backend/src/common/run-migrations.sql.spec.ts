import { randomUUID } from 'node:crypto';
import { DataSource, type MigrationInterface, type QueryRunner } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MIGRATION_LOCK, runMigrations } from './run-migrations';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const database = `migrate_${randomUUID().replaceAll('-', '')}`;

class AddsRow1700000000001 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('SELECT pg_sleep(0.3)');
    await q.query('INSERT INTO seeded DEFAULT VALUES');
  }
  async down() {}
}
class IndexesLive1700000000002 implements MigrationInterface {
  transaction = false;
  async up(q: QueryRunner) {
    await q.query('CREATE INDEX CONCURRENTLY seeded_id ON seeded (id)');
  }
  async down() {}
}
class AddsSlowRow1700000000004 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('INSERT INTO slow DEFAULT VALUES');
    await q.query('SELECT pg_sleep(1)');
  }
  async down() {}
}
class Fails1700000000003 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('SELECT * FROM missing_table');
  }
  async down() {}
}

const pod = (migrations: (new () => MigrationInterface)[]) => {
  const target = new URL(url);
  target.pathname = `/${database}`;
  return new DataSource({
    type: 'postgres',
    url: target.href,
    migrations,
    migrationsTransactionMode: 'each',
  });
};

// A database of its own: CREATE INDEX CONCURRENTLY waits for every transaction in it.
describe.skipIf(!url)('runMigrations (Postgres)', () => {
  const admin = new DataSource({ type: 'postgres', url });
  const reader = pod([]);

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE DATABASE ${database}`);
    await reader.initialize();
    await reader.query('CREATE TABLE seeded (id serial)');
  });
  afterAll(async () => {
    await reader.destroy();
    await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);
    await admin.destroy();
  });

  it('applies each migration once when pods start together', async () => {
    const all = [AddsRow1700000000001, IndexesLive1700000000002];
    const runs = await Promise.all([
      runMigrations(pod(all), 20),
      runMigrations(pod(all), 20),
      runMigrations(pod(all), 20),
    ]);
    expect(runs.map((run) => run.length).sort()).toEqual([0, 0, 2]);
    expect(await reader.query('SELECT id FROM seeded')).toHaveLength(1);
  });

  it('stops the pod when its lock connection drops, so no change is applied twice', async () => {
    await reader.query('CREATE TABLE slow (id serial)');
    const run = () => runMigrations(pod([AddsSlowRow1700000000004]), 20);
    const first = run();
    const stopped = expect(first).rejects.toThrow('lock connection closed');
    await vi.waitFor(async () => {
      const dropped = await reader.query(
        `SELECT pg_terminate_backend(l.pid) FROM pg_locks l
         JOIN pg_stat_activity running ON running.query LIKE '%pg_sleep(1)%'
          AND running.datname = current_database() AND running.pid <> pg_backend_pid()
         WHERE l.locktype = 'advisory' AND l.objid = ${MIGRATION_LOCK} AND l.granted`,
      );
      expect(dropped).toHaveLength(1);
    });
    await stopped;
    await expect(run()).resolves.toHaveLength(1);
    expect(await reader.query('SELECT id FROM slow')).toHaveLength(1);
  });

  it('fails the pod, and lets the next one try, when a migration fails', async () => {
    await expect(runMigrations(pod([Fails1700000000003]), 20)).rejects.toThrow(
      'missing_table',
    );
    await expect(
      runMigrations(pod([IndexesLive1700000000002]), 20),
    ).resolves.toEqual([]);
  });
});
