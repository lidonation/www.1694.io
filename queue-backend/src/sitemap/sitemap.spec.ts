import { bech32 } from 'bech32';
import { describe, expect, test, vi } from 'vitest';
import { sitemapFiles } from './sitemap-inventory';
import { SitemapWorker } from './sitemap.worker';

const view = bech32.encode('drep', bech32.toWords(Buffer.alloc(29, 1)), 200);
const lists: Record<string, unknown> = {
  '/dreps?page=1': {
    data: [{ view }, { view: 'drep_always_abstain' }, { view: 'nonsense' }],
    totalPages: 2,
  },
  '/dreps?page=2': { data: [{ view }], totalPages: 2 },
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
        `/en/dreps/${view}/votes`,
        '/en/dreps/drep_always_abstain/timeline',
        '/en/cardano-governance-actions/gov_action1abc',
        '/en/cardano-governance-proposals/abc',
        '/en/cardano-mbos-groups/intersect',
        '/en/cardano-treasury-funded-entities/kijani-labs',
      ]),
    );
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.join()).not.toMatch(
      /notes|voters|workflow|nonsense|bad|drep_always_abstain\/votes/,
    );
  });

  test('splits a section at the file limit', async () => {
    const files = await sitemapFiles(read, 4);
    expect(files.every((file) => file.paths.length <= 4)).toBe(true);
    expect(files.map((file) => file.name)).toContain('dreps-2');
  });

  test('a failed or empty source writes nothing', async () => {
    await expect(sitemapFiles(async () => null)).rejects.toThrow();
    const db = { transaction: vi.fn() };
    const worker = new SitemapWorker(db as never, {} as never);
    await expect(worker.process()).rejects.toThrow();
    expect(db.transaction).not.toHaveBeenCalled();
  });
});
