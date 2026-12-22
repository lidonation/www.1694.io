import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { expect, test } from 'vitest';
import { SitemapFiles1797100000000 } from '../migrations/1797100000000-SitemapFiles';
import { SitemapController } from './sitemap.controller';

const url = process.env.BUDGET_TEST_DATABASE_URL;
test.skipIf(!url)('serves the saved files and nothing else', async () => {
  const schema = `sitemap_api_${randomUUID().replaceAll('-', '')}`;
  const db = await new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  }).initialize();
  const runner = db.createQueryRunner();
  const api = new SitemapController(db);
  try {
    await runner.query(`CREATE SCHEMA ${schema}`);
    const migration = new SitemapFiles1797100000000();
    await migration.up(runner);
    expect(await api.index()).toEqual({ files: [] });
    await db.query(
      `INSERT INTO sitemap_files (name, paths) VALUES ('dreps-1', '["/en/dreps/a"]')`,
    );
    expect(await api.index()).toEqual({
      files: [{ name: 'dreps-1', builtAt: expect.any(Date) }],
    });
    expect(await api.file('dreps-1')).toEqual({ paths: ['/en/dreps/a'] });
    await expect(api.file('dreps-2')).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      db.query(`INSERT INTO sitemap_files (name, paths) VALUES ('../x', '[]')`),
    ).rejects.toMatchObject({ code: '23514' });
    await migration.down(runner);
  } finally {
    await runner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await runner.release();
    await db.destroy();
  }
});
