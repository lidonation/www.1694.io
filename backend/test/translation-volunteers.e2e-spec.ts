import { RuntimeConfigService } from '../src/runtime-config/runtime-config.service';
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { configureInteractionBodies } from '../src/interactions/interaction-bodies';
import { TranslationVolunteerRequests1797000900000 } from '../src/migrations/1797000900000-TranslationVolunteerRequests';
import { TranslationVolunteersModule } from '../src/translation-volunteers/translation-volunteers.module';
import { WeblateReviewerMetrics } from '../src/translation-volunteers/weblate-reviewer-metrics';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const path = '/translation-volunteers';

describe.skipIf(!url)(
  'private translation signup with real HTTP and PostgreSQL',
  () => {
    const schema = `volunteers_${randomUUID().replaceAll('-', '')}`;
    let admin: DataSource, db: DataSource, app: INestApplication;
    let paused = false;
    const metrics = {
      read: vi.fn().mockResolvedValue({ state: 'unavailable' }),
    };
    const http = () => request(app.getHttpServer() as Server);

    beforeAll(async () => {
      admin = await new DataSource({ type: 'postgres', url }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      await db.transaction(async (m) =>
        new TranslationVolunteerRequests1797000900000().up(m as never),
      );
      const testModule = await Test.createTestingModule({
        imports: [TranslationVolunteersModule],
      })
        .useMocker((token) => {
          if (token === getDataSourceToken()) return db;
          if (token === RuntimeConfigService)
            return { isEnabled: () => !paused };
          if (token === ConfigService)
            return new ConfigService({
              JWT_SECRET: 'test-secret',
              TRANSLATION_VOLUNTEERS_ENABLED: 'true',
            });
        })
        .overrideProvider(WeblateReviewerMetrics)
        .useValue(metrics)
        .compile();
      app = testModule.createNestApplication({
        bodyParser: false,
        logger: false,
      });
      configureInteractionBodies(app);
      await app.init();
    });

    afterAll(async () => {
      await app?.close();
      await db?.destroy();
      await admin?.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin?.destroy();
    });

    it('handles concurrent duplicates, keeps requests private and applies a shared quota', async () => {
      const first = { username: 'NativeSpeaker', locale: 'zh' };
      await http()
        .post(path)
        .send({ ...first, locale: 'zh_Hans' })
        .expect(400);
      await http()
        .post(path)
        .send({ ...first, locale: 'en' })
        .expect(400);
      await http()
        .post(path)
        .send({ ...first, username: 'a'.repeat(2048) })
        .expect(413);
      const duplicate = await Promise.all([
        http().post(path).send(first),
        http().post(path).send(first),
      ]);
      for (const result of duplicate) {
        expect(result.status).toBe(202);
        expect(result.body).toEqual({ received: true });
        expect(result.headers['cache-control']).toBe('no-store');
      }
      await http()
        .post(path)
        .send({ ...first, username: 'nativespeaker' })
        .expect(202, { received: true });
      await http()
        .post(path)
        .send({ ...first, locale: 'de' })
        .expect(202);
      await http()
        .post(path)
        .send({ ...first, locale: 'de' })
        .expect(202);
      await http()
        .post(path)
        .set('X-Forwarded-For', '192.0.2.4')
        .send({ ...first, locale: 'ja' })
        .expect(429);
      const rows: unknown = await db.query(
        'SELECT username, locale, reviewed_at FROM translation_volunteer_requests ORDER BY locale',
      );
      expect(rows).toEqual([
        { username: first.username, locale: 'de', reviewed_at: null },
        { username: first.username, locale: 'zh', reviewed_at: null },
      ]);
      await http().get(path).expect(404);
      await http().get(`${path}/metrics`).expect(200, { state: 'unavailable' });
      expect(metrics.read).toHaveBeenCalledOnce();
    });

    it('rejects direct intake while paused without writing a request or quota', async () => {
      const applicant = { username: 'PauseTest', locale: 'ja' };
      await db.query('TRUNCATE translation_volunteer_quota');
      paused = true;
      try {
        await http().post(path).send(applicant).expect(503);
        expect(
          await db.query(
            'SELECT username FROM translation_volunteer_requests WHERE username = $1',
            [applicant.username],
          ),
        ).toEqual([]);
        expect(
          await db.query('SELECT bucket FROM translation_volunteer_quota'),
        ).toEqual([]);
      } finally {
        paused = false;
      }
      await http().post(path).send(applicant).expect(202);
      await http().post(path).send(applicant).expect(202);
      expect(
        await db.query(
          'SELECT username FROM translation_volunteer_requests WHERE username = $1',
          [applicant.username],
        ),
      ).toEqual([{ username: applicant.username }]);
    });

    it('rolls back a storage failure, hides driver details, and accepts a retry', async () => {
      await db.query('TRUNCATE translation_volunteer_quota');
      await db.query(
        "ALTER TABLE translation_volunteer_requests ADD CONSTRAINT unavailable_fixture CHECK (username <> 'private-outage-fixture')",
      );
      const input = { username: 'private-outage-fixture', locale: 'vi' };
      try {
        const failure = await http().post(path).send(input).expect(503);
        expect(failure.text).not.toContain(input.username);
        expect(
          await db.query('SELECT * FROM translation_volunteer_quota'),
        ).toEqual([]);
      } finally {
        await db.query(
          'ALTER TABLE translation_volunteer_requests DROP CONSTRAINT unavailable_fixture',
        );
      }
      await http().post(path).send(input).expect(202, { received: true });
    });
  },
);
