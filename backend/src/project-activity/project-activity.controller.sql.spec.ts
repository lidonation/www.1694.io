import { randomUUID } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { expect, test, vi } from 'vitest';
import { ProjectActivity1797200000000 } from '../migrations/1797200000000-ProjectActivity';
import { ProjectActivityController } from './project-activity.controller';

const url = process.env.BUDGET_TEST_DATABASE_URL;
test.skipIf(!url)(
  'serves the saved copy with its date, never GitLab',
  async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const schema = `activity_api_${randomUUID().replaceAll('-', '')}`;
    const db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    try {
      await runner.query(`CREATE SCHEMA ${schema}`);
      await new ProjectActivity1797200000000().up(runner);
      const api = new ProjectActivityController(db);
      const setHeader = vi.fn();
      const res = { setHeader } as unknown as Response;
      await expect(api.page(res)).rejects.toThrow(ServiceUnavailableException);
      expect(setHeader).not.toHaveBeenCalled();
      await db.query(
        `INSERT INTO project_activity (page, summary, work, refreshed_at)
         VALUES ('{"a":1}', '{"b":2}', '[3]', '2026-12-23T10:00:00Z')`,
      );
      const refreshedAt = new Date('2026-12-23T10:00:00Z');
      expect(await api.page(res)).toEqual({ refreshedAt, data: { a: 1 } });
      expect(await api.summary(res)).toEqual({ refreshedAt, data: { b: 2 } });
      expect(await api.work(res)).toEqual({ refreshedAt, data: [3] });
      expect(setHeader).toHaveBeenCalledWith(
        'Cache-Control',
        'public, max-age=60',
      );
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      await runner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await runner.release();
      await db.destroy();
    }
  },
);
