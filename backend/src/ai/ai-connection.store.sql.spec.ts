import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AiProviderConnections1797001011000 } from '../migrations/1797001011000-AiProviderConnections';
import { AiConnectionStore } from './ai-connection.store';

const url = process.env.AI_TEST_DATABASE_URL;
const schema = `ai_${randomUUID().replaceAll('-', '')}`;
const sealingKey = 'a'.repeat(64);
const drep = { role: 'drep' as const, credential: 'drep1one' };
const committee = { role: 'committee' as const, credential: 'drep1one' };
let admin: DataSource, db: DataSource;
const store = (key = sealingKey) =>
  new AiConnectionStore(
    db,
    new ConfigService(key ? { AI_CONNECTION_ENCRYPTION_KEY: key } : {}),
  );

beforeAll(async () => {
  if (!url) return;
  admin = await new DataSource({ type: 'postgres', url }).initialize();
  await admin.query(`CREATE SCHEMA ${schema}`);
  db = await new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  }).initialize();
  const runner = db.createQueryRunner();
  try {
    await new AiProviderConnections1797001011000().up(runner);
  } finally {
    await runner.release();
  }
});
afterAll(async () => {
  if (db?.isInitialized) await db.destroy();
  if (admin?.isInitialized) {
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.destroy();
  }
});

test.skipIf(!url)(
  'keeps each owner’s key sealed, separate per role, and replaceable',
  async () => {
    const keys = store();
    const saved = await keys.save(drep, 'openrouter', 'sk-or-first');
    expect(saved.keyHash).toBe(
      createHash('sha256').update('sk-or-first').digest('hex'),
    );
    const [row]: { sealed_key: string }[] = await db.query(
      'SELECT sealed_key FROM ai_provider_connection',
    );
    expect(row.sealed_key).not.toContain('sk-or-first');
    await expect(keys.secret(drep, 'openrouter')).resolves.toBe('sk-or-first');
    await expect(keys.secret(committee, 'openrouter')).resolves.toBeNull();
    await expect(keys.list(committee)).resolves.toEqual([]);

    await keys.save(drep, 'openrouter', 'sk-or-second');
    // A late rejection of the old key must not remove its replacement.
    await keys.removeRejected(drep, 'openrouter', 'sk-or-first');
    await expect(keys.secret(drep, 'openrouter')).resolves.toBe('sk-or-second');
    await expect(keys.list(drep)).resolves.toEqual([
      expect.objectContaining({ provider: 'openrouter' }),
    ]);

    // A sealed key copied to another owner does not open.
    await db.query(
      `INSERT INTO ai_provider_connection (owner, provider, sealed_key, key_hash)
       SELECT 'committee:drep1one', provider, sealed_key, key_hash FROM ai_provider_connection`,
    );
    await expect(keys.secret(committee, 'openrouter')).resolves.toBeNull();
    await expect(keys.list(committee)).resolves.toEqual([]);

    await keys.remove(drep, 'openrouter');
    await expect(keys.secret(drep, 'openrouter')).resolves.toBeNull();
  },
);

test.skipIf(!url)(
  'forgets keys sealed under a rotated key and stays off without one',
  async () => {
    await store().save(drep, 'openrouter', 'sk-or-old');
    const rotated = store('b'.repeat(64));
    await expect(rotated.secret(drep, 'openrouter')).resolves.toBeNull();
    await expect(rotated.list(drep)).resolves.toEqual([]);

    const off = store('');
    expect(off.enabled).toBe(false);
    await expect(off.list(drep)).rejects.toMatchObject({ status: 503 });
    await expect(
      off.save(drep, 'openrouter', 'sk-or-new'),
    ).rejects.toMatchObject({ status: 503 });
  },
);
