import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { bech32 } from 'bech32';
import { DataSource } from 'typeorm';
import { describe, expect, test, vi } from 'vitest';
import { SitemapFiles1797100000000 } from '../../../backend/src/migrations/1797100000000-SitemapFiles';
import { canonicalDRepId } from '../og-images/types/drep';
import { sitemapFiles } from './sitemap-inventory';
import { SitemapWorker } from './sitemap.worker';

const view = (header: number, fill: number) =>
  bech32.encode(
    'drep',
    bech32.toWords(Buffer.concat([Buffer.of(header), Buffer.alloc(28, fill)])),
    200,
  );
// The directory lists CIP-129 IDs; pages are canonical under the CIP-105 one.
const listed = view(0x22, 1);
const id = canonicalDRepId(listed);
const script = canonicalDRepId(view(0x23, 2));
const lists: Record<string, unknown> = {
  '/dreps?includeRetired=true&perPage=100&page=1': {
    data: [{ view: listed }, { view: 'nonsense' }],
    totalPages: 2,
  },
  '/dreps?includeRetired=true&perPage=100&page=2': {
    data: [{ view: id }, { view: view(0x23, 2) }],
    totalPages: 2,
  },
  '/governance-actions?page=1&pageSize=100': {
    data: [{ id: 'gov_action1abc' }],
    totalPages: 1,
  },
  '/funding-groups': {
    entries: [{ slug: 'intersect', cycles: [{ slug: '2026' }] }],
  },
  '/actions-proposals?group=intersect&cycle=2026&page=1': {
    data: [{ id: 'abc' }],
    last_page: 1,
  },
  '/entities?page=1': {
    data: [{ slug: 'kijani-labs' }, { slug: '../bad' }],
    totalPages: 1,
  },
};
const read = async (path: string) => lists[path] ?? null;

describe('sitemap inventory', () => {
  test('lists every public record once and leaves private pages out', async () => {
    const files = await sitemapFiles(read);
    const paths = files.flatMap((file) => file.paths);
    expect(files.map((file) => file.name)).toEqual([
      'pages-1',
      'dreps-1',
      'governance-actions-1',
      'budget-proposals-1',
      'organisations-1',
    ]);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/en/roadmap',
        '/en/analytics/treasury-before-governance',
        '/en/learn/ai-agents',
        '/en/learn/api',
        '/en/learn/cardano-governance-action-types',
        `/en/dreps/${id}/votes`,
        `/en/dreps/${script}`,
        '/en/cardano-governance-proposals?group=intersect&cycle=2026',
        '/en/dreps/drep_always_abstain/timeline',
        '/en/cardano-governance-actions/gov_action1abc',
        '/en/cardano-governance-proposals/abc',
        '/en/cardano-mbos-groups/intersect',
        '/en/cardano-treasury-funded-entities/kijani-labs',
      ]),
    );
    expect(new Set(paths).size).toBe(paths.length);
    expect(script).toMatch(/^drep_script1/);
    expect(paths.join()).not.toContain(listed);
    // Redirected by canonical to a group's cycle, so never listed bare.
    expect(paths).not.toContain('/en/cardano-governance-proposals');
    expect(paths.join()).not.toMatch(
      /notes|voters|workflow|nonsense|bad|drep_always_abstain\/votes/,
    );
  });

  test('splits a section at the file limit', async () => {
    const files = await sitemapFiles(read, 4);
    expect(files.every((file) => file.paths.length <= 4)).toBe(true);
    expect(files.map((file) => file.name)).toContain('dreps-2');
  });

  test.each([
    [
      '/dreps?includeRetired=true&perPage=100&page=2',
      { data: [], totalPages: 2 },
    ],
    ['/governance-actions?page=1&pageSize=100', { data: [], totalPages: 0 }],
    ['/entities?page=1', { data: [], totalPages: 0 }],
    ['/funding-groups', { entries: [] }],
    ['/funding-groups', null],
  ])('an empty or missing %s fails the run', async (broken, body) => {
    await expect(
      sitemapFiles(async (path) => (path === broken ? body : read(path))),
    ).rejects.toThrow();
  });

  test('a cycle with no proposals yet is not a fault', async () => {
    const files = await sitemapFiles(async (path) => {
      if (path === '/funding-groups')
        return {
          entries: [
            { slug: 'intersect', cycles: [{ slug: '2026' }, { slug: '2027' }] },
          ],
        };
      if (path.includes('cycle=2027')) return { data: [], last_page: 1 };
      return read(path);
    });
    expect(files.flatMap((file) => file.paths)).toContain(
      '/en/cardano-governance-proposals?group=intersect&cycle=2027',
    );
  });

  test('payments made before governance have a page for their group, each cycle and each withdrawal', async () => {
    const read = vi.fn(async (path: string) =>
      path === '/funding-groups'
        ? {
            entries: [
              { slug: 'intersect', cycles: [{ slug: '2026', round: 'vote' }] },
              {
                slug: 'mir-withdrawals',
                cycles: [{ slug: '2024', round: 'record' }],
              },
            ],
          }
        : path.includes('group=mir-withdrawals&cycle=2024')
          ? { data: [{ id: 'mir-treasury-495-transfer' }], last_page: 1 }
          : lists[path],
    );
    const paths = (await sitemapFiles(read)).flatMap((file) => file.paths);
    expect(paths.filter((path) => path.includes('mir-')).sort()).toEqual([
      '/en/cardano-governance-proposals/mir-treasury-495-transfer',
      '/en/cardano-governance-proposals?group=mir-withdrawals&cycle=2024',
      '/en/cardano-mbos-groups/mir-withdrawals',
    ]);
  });

  test('a failed run writes nothing and says so', async () => {
    const logged = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
    const db = { transaction: vi.fn() };
    const worker = new SitemapWorker(db as never, {} as never);
    await expect(worker.process()).rejects.toThrow();
    expect(db.transaction).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledOnce();
  });

  test('boot queues one retried run and keeps a failed one visible', async () => {
    const add = vi.fn();
    await new SitemapWorker({} as never, { add } as never).onModuleInit();
    expect(add).toHaveBeenCalledWith(
      'sitemap-job',
      {},
      expect.objectContaining({
        deduplication: { id: 'sitemap-boot' },
        removeOnFail: 24,
      }),
    );
  });
});

const url = process.env.BUDGET_TEST_DATABASE_URL;
test.skipIf(!url)(
  'saves concurrent runs and dates only real changes',
  async () => {
    const schema = `sitemap_${randomUUID().replaceAll('-', '')}`;
    const db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    const saved = (): Promise<{ name: string; built_at: Date }[]> =>
      db.query('SELECT name, built_at FROM sitemap_files ORDER BY name');
    try {
      await runner.query(`CREATE SCHEMA ${schema}`);
      const migration = new SitemapFiles1797100000000();
      await migration.up(runner);
      await db.query(
        `INSERT INTO sitemap_files (name, paths, built_at)
       VALUES ('gone-1', '[]', now()), ('pages-1', '[]', '2020-01-01')`,
      );
      const worker = () => {
        const made = new SitemapWorker(db, {} as never);
        Object.assign(made, { read });
        return made;
      };
      await Promise.all([worker().process(), worker().process()]);
      const first = await saved();
      expect(first.map((row) => row.name).sort()).toEqual(
        (await sitemapFiles(read)).map((file) => file.name).sort(),
      );
      expect(
        first.find((row) => row.name === 'pages-1').built_at.getFullYear(),
      ).toBeGreaterThan(2020);
      await worker().process();
      expect(await saved()).toEqual(first);
      await migration.down(runner);
    } finally {
      await runner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await runner.release();
      await db.destroy();
    }
  },
);
