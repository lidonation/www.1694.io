import { describe, expect, test, vi } from 'vitest';
import {
  buildSitemap,
  sitemapXml,
  sitemapRequestEligible,
} from '@/lib/sitemap';

const id = 'a'.repeat(56);
const view = 'b'.repeat(56);
const directory = vi.fn(async () => ({
  data: [{ view: id }, { view: 'unknown' }, { view: id }],
  currentPage: 1,
  totalItems: 3,
  totalPages: 1,
}));
const profile = vi.fn(async (value: string) => ({
  status: 'found' as const,
  drep: { view: value },
}));
const options = () => ({ origin: 'https://www.1694.io', directory, profile });

describe('public sitemap inventory', () => {
  test('matches the bounded canonical public inventory and parses as XML', async () => {
    const entries = await buildSitemap(options());
    const xml = sitemapXml(entries);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    const urls = [...doc.querySelectorAll('loc')].map((n) => n.textContent);
    expect(urls).toHaveLength(28);
    expect(urls).toContain('https://www.1694.io/en/cardano-governance-surveys');
    expect(urls).toContain(`https://www.1694.io/en/dreps/${id}`);
    for (const path of [
      '/sitemap',
      '/cardano-governance-actions',
      '/cardano-governance-proposals',
    ])
      expect(urls).toContain(`https://www.1694.io/en${path}`);
    expect(urls).toContain('https://www.1694.io/de/dreps/list');
    expect(urls).toContain('https://www.1694.io/en/learn/cip-1694');
    expect(urls).toContain(
      'https://www.1694.io/en/learn/cardano-governance-constitution',
    );
    expect(
      urls.some((url) =>
        /unknown|notes|workflow|analytics|proposals\/|voters|\?/.test(url!),
      ),
    ).toBe(false);
    expect(urls).not.toContain('https://www.1694.io/de/learn/cip-1694');
    expect(urls).not.toContain(`https://www.1694.io/de/dreps/${id}`);
    expect(
      doc.querySelectorAll('lastmod, changefreq, priority, link'),
    ).toHaveLength(0);
  });

  test('omits unavailable or identity-mismatched profiles', async () => {
    const entries = await buildSitemap({
      ...options(),
      profile: async () => ({ status: 'found', drep: { view } }),
    });
    expect(entries.some((url) => url.includes(id) || url.includes(view))).toBe(
      false,
    );
    const absent = await buildSitemap({
      ...options(),
      profile: async () => ({ status: 'not-found' }),
    });
    expect(absent).toHaveLength(24);
    await expect(
      buildSitemap({
        ...options(),
        profile: async () => ({ status: 'failed' }),
      }),
    ).rejects.toThrow();
  });

  test('reads real directory pages, validates their counts and caps discovery', async () => {
    const read = vi.fn(async (page: number) => ({
      data: Array.from({ length: 24 }, () => ({ view: 'invalid' })),
      currentPage: page,
      totalPages: 100,
      totalItems: 2400,
    }));
    const urls = await buildSitemap({ ...options(), directory: read });
    expect(read).toHaveBeenCalledTimes(2);
    expect(urls).toContain('https://www.1694.io/en/dreps/list?page=2');
    expect(urls.some((url) => url.includes('page=3'))).toBe(false);
    await expect(
      buildSitemap({ ...options(), directory: async () => null }),
    ).rejects.toThrow();
    await expect(
      buildSitemap({
        ...options(),
        directory: async () => ({
          data: [],
          currentPage: 2,
          totalPages: 1,
          totalItems: 1,
        }),
      }),
    ).rejects.toThrow();
  });

  test('automatic options never advertise redirected Votes or private Notes', async () => {
    const urls = await buildSitemap({
      ...options(),
      directory: async () => ({
        data: [{ view: 'drep_always_abstain' }],
        currentPage: 1,
        totalItems: 1,
        totalPages: 1,
      }),
    });
    expect(urls).toContain('https://www.1694.io/en/dreps/drep_always_abstain');
    expect(
      urls.some((url) => url.includes('/votes') || url.includes('/notes')),
    ).toBe(false);
  });

  test('escapes XML and enables only explicit same-origin mainnet production', () => {
    const env = { NEXT_PUBLIC_NETWORK_ID: '1' };
    expect(
      sitemapRequestEligible(
        new Request('https://www.1694.io/sitemap.xml'),
        'https://www.1694.io',
        env,
      ),
    ).toBe(true);
    for (const url of [
      'https://preview.1694.io/sitemap.xml',
      'http://www.1694.io/sitemap.xml',
    ]) {
      expect(
        sitemapRequestEligible(new Request(url), 'https://www.1694.io', env),
      ).toBe(false);
    }
    expect(
      sitemapRequestEligible(
        new Request('https://www.1694.io/sitemap.xml'),
        'https://www.1694.io',
        {},
      ),
    ).toBe(false);
    expect(
      sitemapRequestEligible(
        new Request('https://www.1694.io/sitemap.xml'),
        'https://www.1694.io',
        {
          ...env,
          NEXT_PUBLIC_NETWORK_ID: '0',
        },
      ),
    ).toBe(false);
    expect(
      sitemapRequestEligible(
        new Request('http://127.0.0.1:3000/sitemap.xml', {
          headers: { Host: 'www.1694.io', 'X-Forwarded-Proto': 'https' },
        }),
        'https://www.1694.io',
        env,
      ),
    ).toBe(true);
    expect(
      sitemapRequestEligible(
        new Request('http://127.0.0.1:3000/sitemap.xml', {
          headers: { Host: 'preview.1694.io', 'X-Forwarded-Proto': 'https' },
        }),
        'https://www.1694.io',
        env,
      ),
    ).toBe(false);
    const xml = sitemapXml(['https://www.1694.io/en?a=1&b=2']);
    expect(xml).toContain('a=1&amp;b=2');
  });
});

test('entities stay out of the sitemap until their actual pages ship', async () => {
  const urls = await buildSitemap({
    origin: 'https://www.1694.io',
    directory: async () => ({
      data: [],
      currentPage: 1,
      totalItems: 0,
      totalPages: 0,
    }),
    profile: async () => ({ status: 'not-found' }),
  });
  expect(urls.some((url) => url.includes('funded-entities'))).toBe(false);
});
test('published entity directory and profiles can be included, never private tabs or the legacy route', async () => {
  const urls = await buildSitemap({
    origin: 'https://www.1694.io',
    directory: async () => ({
      data: [],
      currentPage: 1,
      totalItems: 0,
      totalPages: 0,
    }),
    profile: async () => ({ status: 'not-found' }),
    entityPages: {
      directory: true,
      profileSlugs: ['kijani-labs', 'kijani-labs'],
    },
  });
  expect(urls.filter((url) => url.includes('funded-entities'))).toEqual([
    'https://www.1694.io/en/cardano-treasury-funded-entities',
    'https://www.1694.io/en/cardano-treasury-funded-entities/kijani-labs',
  ]);
});
test('a malformed entity slug is skipped instead of failing the sitemap', async () => {
  const urls = await buildSitemap({
    origin: 'https://www.1694.io',
    directory: async () => ({
      data: [],
      currentPage: 1,
      totalItems: 0,
      totalPages: 0,
    }),
    profile: async () => ({ status: 'not-found' }),
    entityPages: {
      directory: false,
      profileSlugs: ['../escape', 'Kijani', 'kijani-labs'],
    },
  });
  expect(urls.filter((url) => url.includes('funded-entities'))).toEqual([
    'https://www.1694.io/en/cardano-treasury-funded-entities/kijani-labs',
  ]);
});

test('MBO directory and every published group identity are included, without cycle variants or unsafe slugs', async () => {
  const urls = await buildSitemap({
    origin: 'https://www.1694.io',
    directory: async () => ({
      data: [],
      currentPage: 1,
      totalItems: 0,
      totalPages: 0,
    }),
    profile: async () => ({ status: 'not-found' }),
    mboSlugs: ['pragma', 'intersect', 'pragma', '../bad'],
  });
  expect(urls.filter((url) => url.includes('mbos-groups'))).toEqual([
    'https://www.1694.io/en/cardano-mbos-groups',
    'https://www.1694.io/en/cardano-mbos-groups/intersect',
    'https://www.1694.io/en/cardano-mbos-groups/pragma',
  ]);
});
