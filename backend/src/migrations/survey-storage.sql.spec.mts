/// <reference types="vite/client" />

import { randomUUID } from 'node:crypto';
import { DataSource, type MigrationInterface } from 'typeorm';
import { expect, test } from 'vitest';

const url =
  process.env.VOTING_FEE_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
// Load through Vitest's transform so legacy TypeORM interface imports are erased.
const migrationModules = import.meta.glob<
  Record<string, new () => MigrationInterface>
>('./[0-9]*.ts', { eager: true });
const migrations = Object.values(migrationModules).flatMap((module) =>
  Object.values(module),
);

// A fresh database (not just a schema) is needed: older migrations refer to public.
test.skipIf(!url)(
  'the full migration chain leaves only budget-poll storage and saved survey answers',
  async () => {
    if (!url) throw new Error('Missing isolated PostgreSQL URL');
    const database = `survey_schema_${randomUUID().replaceAll('-', '')}`;
    const admin = await new DataSource({ type: 'postgres', url }).initialize();
    try {
      await admin.query(`CREATE DATABASE "${database}"`);
      try {
        const connection = new URL(url);
        connection.pathname = `/${database}`;
        const app = await new DataSource({
          type: 'postgres',
          url: connection.toString(),
          migrations,
          migrationsTransactionMode: 'each',
          synchronize: false,
        }).initialize();
        try {
          const applied = await app.runMigrations();
          expect(applied.map(({ name }) => name)).toContain(
            'DropPollState1797000500000',
          );
          const relations: { name: string }[] = await app.query(`
            SELECT c.relname AS name
            FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
              AND c.relkind IN ('r', 'p', 'f', 'm')
              AND c.relname ~* '(cip_?179|survey|poll|budget_response_weight)'
            ORDER BY c.relname
          `);
          expect(relations.map(({ name }) => name)).toEqual([
            'budget_poll_registry',
            'budget_poll_registry_intent',
            'budget_poll_registry_response',
            'budget_poll_result',
            'budget_response_weight',
            'survey_answer_progress',
          ]);
        } finally {
          await app.destroy();
        }
      } finally {
        await admin.query(`DROP DATABASE "${database}"`);
      }
    } finally {
      await admin.destroy();
    }
  },
  60_000,
);
