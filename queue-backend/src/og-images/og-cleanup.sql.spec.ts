import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { OgImages1797001109000 } from '../../../backend/src/migrations/1797001109000-OgImages';
import { OgImageTranslations1797001114000 } from '../../../backend/src/migrations/1797001114000-OgImageTranslations';
import { OG_CLEANUP_MIN_AGE_MS, OgImageStore } from './og-image.store';
import { ogImageKey } from './queue';

const url = process.env.BUDGET_TEST_DATABASE_URL;
const schema = `og_cleanup_${randomUUID().replaceAll('-', '')}`;
const hash = (digit: string) => digit.repeat(32);
const key = (digit: string, id = 'one') => ogImageKey('drep', id, hash(digit));
const png = Buffer.from('png');

describe.skipIf(!url)('OG image cleanup', () => {
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  const files = new Map<string, Date>();
  let store: OgImageStore;
  let beforeDelete: () => Promise<void>;
  let deleteErrors: { Code: string }[];

  const age = () => {
    for (const name of files.keys())
      files.set(name, new Date(Date.now() - OG_CLEANUP_MIN_AGE_MS - 60_000));
  };

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA ${schema}`);
    await db.initialize();
    const runner = db.createQueryRunner();
    await new OgImages1797001109000().up(runner);
    await new OgImageTranslations1797001114000().up(runner);
    await runner.release();
  });

  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
    if (admin.isInitialized) {
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.destroy();
    }
  });

  beforeEach(async () => {
    await db.query('TRUNCATE og_images CASCADE');
    files.clear();
    beforeDelete = async () => {};
    deleteErrors = [];
    // Pages of two, so every run also follows continuation tokens.
    vi.spyOn(S3Client.prototype, 'send').mockImplementation((async (
      command: unknown,
    ) => {
      if (command instanceof PutObjectCommand) {
        files.set(command.input.Key, new Date());
        return {};
      }
      if (command instanceof ListObjectsV2Command) {
        const { Prefix = '', ContinuationToken = '' } = command.input;
        const rest = [...files.keys()]
          .filter((name) => name.startsWith(Prefix) && name > ContinuationToken)
          .sort();
        const page = rest.slice(0, 2);
        return {
          Contents: page.map((Key) => ({
            Key,
            Size: 10,
            LastModified: files.get(Key),
          })),
          IsTruncated: rest.length > 2,
          NextContinuationToken: page.at(-1),
        };
      }
      if (command instanceof DeleteObjectsCommand) {
        await beforeDelete();
        if (deleteErrors.length) return { Errors: deleteErrors };
        for (const { Key } of command.input.Delete.Objects) files.delete(Key);
        return {};
      }
      throw new Error('unexpected storage call');
    }) as never);
    store = new OgImageStore(
      new ConfigService({
        RUSTFS_ENDPOINT: 'http://storage.invalid',
        RUSTFS_BUCKET: 'test',
        RUSTFS_ACCESS_KEY_ID: 'test',
        RUSTFS_SECRET_ACCESS_KEY: 'test',
      }),
      db,
    );
  });

  afterEach(() => vi.restoreAllMocks());

  it('deletes replaced images and keeps the current one of every language', async () => {
    await store.save('drep', 'one', hash('a'), png);
    await store.save('drep', 'one', hash('b'), png);
    await store.save('drep', 'one', hash('c'), png, 'de');
    await store.save('drep', 'one', hash('d'), png, 'de');
    age();
    expect(await store.cleanup({ deletes: true })).toEqual({
      deletes: true,
      scanned: 4,
      unused: 2,
      unusedBytes: 20,
      deleted: 2,
    });
    expect([...files.keys()].sort()).toEqual([key('b'), key('d')]);
  });

  it('compares the object as well as the hash', async () => {
    await store.save('drep', 'one', hash('a'), png);
    await store.save('drep', 'two', hash('a'), png);
    await store.save('drep', 'two', hash('b'), png);
    age();
    await store.cleanup({ deletes: true });
    expect([...files.keys()].sort()).toEqual([key('a'), key('b', 'two')]);
  });

  it('only counts while deletion is off', async () => {
    await store.save('drep', 'one', hash('a'), png);
    await store.save('drep', 'one', hash('b'), png);
    age();
    expect(await store.cleanup({ deletes: false })).toMatchObject({
      unused: 1,
      deleted: 0,
    });
    expect(files.size).toBe(2);
  });

  it('leaves recent files and files that are not rendered images', async () => {
    files.set('og/readme.txt', new Date(0));
    files.set('uploads/photo.png', new Date(0));
    files.set(key('a'), new Date());
    expect(await store.cleanup({ deletes: true })).toMatchObject({
      unused: 0,
      deleted: 0,
    });
    expect(files.size).toBe(3);
  });

  it('stops deleting at the cap but still counts the rest', async () => {
    for (const digit of ['a', 'b', 'c', 'd', 'e'])
      files.set(key(digit), new Date(0));
    expect(await store.cleanup({ deletes: true, maxDeletes: 3 })).toMatchObject(
      { unused: 5, deleted: 3 },
    );
    expect(files.size).toBe(2);
  });

  it('never loses an image that becomes current again during a delete', async () => {
    await store.save('drep', 'one', hash('a'), png);
    await store.save('drep', 'one', hash('b'), png);
    age();
    let saved!: Promise<void>;
    beforeDelete = async () => {
      saved = store.save('drep', 'one', hash('a'), png);
      await new Promise((resolve) => setTimeout(resolve, 200));
    };
    await store.cleanup({ deletes: true });
    await saved;
    expect(await store.latestHash('drep', 'one')).toBe(hash('a'));
    expect(files.has(key('a'))).toBe(true);
  });

  it('fails the job when storage refuses a delete', async () => {
    files.set(key('a'), new Date(0));
    deleteErrors = [{ Code: 'AccessDenied' }];
    await expect(store.cleanup({ deletes: true })).rejects.toThrow(
      'could not delete 1 files: AccessDenied',
    );
  });
});
