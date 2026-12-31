import { randomUUID } from 'node:crypto';
import { DataSource, type MigrationInterface, type QueryRunner } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  accessReady,
  grantReadAccess,
  READABLE_COLUMNS,
  READABLE_TABLES,
} from './database-access';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const suffix = randomUUID().replaceAll('-', '');
const database = `public_api_${suffix}`;
const role = `public_api_${suffix.slice(0, 12)}`;
const PRIVATE = ['note', 'signature', 'entity_claims', 'entity_messages'];

class First1700000000001 implements MigrationInterface {
  async up(q: QueryRunner) {
    for (const table of [...READABLE_TABLES, ...PRIVATE])
      if (table !== 'migrations')
        await q.query(`CREATE TABLE ${table} (id serial, body text)`);
    for (const [table, columns] of Object.entries(READABLE_COLUMNS))
      await q.query(
        `CREATE TABLE ${table} (${columns.map((name) => `${name} text`).join(',')}, evidence text)`,
      );
  }
  async down() {}
}
class Second1700000000002 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE added_later (id int)`);
  }
  async down() {}
}

describe.skipIf(!url)('read access of the public API (PostgreSQL)', () => {
  let admin: DataSource;
  let owner: DataSource;
  let reader: DataSource;
  const at = (credentials: { username?: string; password?: string } = {}) => {
    const target = new URL(url);
    target.pathname = `/${database}`;
    if (credentials.username) {
      target.username = credentials.username;
      target.password = credentials.password ?? '';
    }
    return new DataSource({
      type: 'postgres',
      url: target.href,
      migrations: [First1700000000001, Second1700000000002],
    });
  };

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE DATABASE ${database}`);
    owner = await at().initialize();
    reader = at({ username: role, password: 'reader' });
  });

  afterAll(async () => {
    if (reader?.isInitialized) await reader.destroy();
    if (owner?.isInitialized) await owner.destroy();
    await admin?.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await admin?.query(`DROP ROLE IF EXISTS ${role}`);
    await admin?.destroy();
  });

  it('grants nothing until every migration is applied and the role exists', async () => {
    expect(await grantReadAccess(owner, role)).toBe(false);
    await owner.runMigrations({ transaction: 'each' });
    expect(await grantReadAccess(owner, role)).toBe(false);

    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD 'reader'`);
    await reader.initialize();
    expect(await accessReady(reader)).toBe(false);
    expect(await grantReadAccess(owner, role)).toBe(true);
    expect(await accessReady(reader)).toBe(true);
  });

  it('lets the role read the listed tables and nothing else', async () => {
    for (const table of READABLE_TABLES)
      await reader.query(`SELECT * FROM ${table}`);
    for (const table of [...PRIVATE, 'added_later'])
      await expect(reader.query(`SELECT * FROM ${table}`)).rejects.toThrow(
        /permission denied/,
      );
  });

  it('lets the role read only the listed columns of a table with private ones', async () => {
    for (const [table, columns] of Object.entries(READABLE_COLUMNS)) {
      await reader.query(`SELECT ${columns.join(',')} FROM ${table}`);
      await expect(
        reader.query(`SELECT evidence FROM ${table}`),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it('lets the role write nowhere', async () => {
    for (const statement of [
      `INSERT INTO funding_groups(body) VALUES ('x')`,
      `UPDATE funding_groups SET body = 'x'`,
      `DELETE FROM funding_groups`,
      `TRUNCATE funding_groups`,
      `CREATE TABLE mine (id int)`,
      `DROP TABLE funding_groups`,
    ])
      await expect(reader.query(statement)).rejects.toThrow(
        /permission denied|must be owner/,
      );
  });

  it('takes back access that is not on the list', async () => {
    const [table] = Object.keys(READABLE_COLUMNS);
    await owner.query(`GRANT ALL ON note TO ${role}`);
    await owner.query(`GRANT SELECT (evidence) ON ${table} TO ${role}`);
    await reader.query('SELECT * FROM note');
    await reader.query(`SELECT evidence FROM ${table}`);
    expect(await grantReadAccess(owner, role)).toBe(true);
    for (const statement of [
      'SELECT * FROM note',
      `SELECT evidence FROM ${table}`,
    ])
      await expect(reader.query(statement)).rejects.toThrow(
        /permission denied/,
      );
  });

  it('is not ready while one listed column cannot be read', async () => {
    await owner.query(`REVOKE SELECT (id) ON entities FROM ${role}`);
    expect(await accessReady(reader)).toBe(false);
    expect(await grantReadAccess(owner, role)).toBe(true);
    expect(await accessReady(reader)).toBe(true);
  });

  it('waits again when a migration is missing', async () => {
    await owner.query(
      `DELETE FROM migrations WHERE name = 'Second1700000000002'`,
    );
    expect(await accessReady(reader)).toBe(false);
    expect(await grantReadAccess(owner, role)).toBe(false);
  });
});
