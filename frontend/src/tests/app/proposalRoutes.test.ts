import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';
import proxy from '@/proxy';

vi.mock('@/services/requests/getProposalDetail', () => ({
  getProposalDetail: vi.fn().mockResolvedValue({ status: 'found', value: {} }),
}));

const prefixes = ['', '/en', '/de', '/ja', '/sw', '/zh', '/vi'];
const query =
  '?search=Amaru%20%26%20friends&page=2&categories=a,b&committees=c&sort=budget&order=asc&group=amaru&cycle=round-2&categories=again';

test.each(prefixes)(
  'permanent exact list/detail migration for %s preserves the raw query',
  async (prefix) => {
    for (const suffix of ['', '/123']) {
      for (const method of ['GET', 'HEAD']) {
        const response = await proxy(
          new NextRequest(
            `https://www.1694.io${prefix}/proposals${suffix}${query}`,
            { method },
          ),
        );
        expect(response.status).toBe(308);
        const target = new URL(response.headers.get('location')!);
        expect(target.pathname).toBe(
          `${prefix}/cardano-governance-proposals${suffix}`,
        );
        expect(target.search).toBe(query);
        const destination = await proxy(
          new NextRequest(target.href, { method }),
        );
        expect(destination.headers.has('location')).toBe(false);
        expect(destination.status).toBe(200);
      }
    }
  },
);

test.each([
  '/fr/proposals',
  '/proposals/123/unknown',
  '/en/proposals/123/unknown',
  '/not-proposals',
  '/api/proposals/123',
])('does not redirect unrelated path %s', async (path) => {
  const response = await proxy(new NextRequest(`https://www.1694.io${path}`));
  expect(response.headers.has('location')).toBe(false);
});

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return sourceFiles(join(directory, entry.name));
    return /\.[jt]sx?$/.test(entry.name) ? [join(directory, entry.name)] : [];
  });
}

function emitsLegacyNavigation(source: string): boolean {
  // The backend deliberately retains /proposals/:id/votes for on-chain votes.
  const navigationSource = source.replace(
    /read\(\s*`\/proposals\/\$\{canonical\}\/votes`/g,
    'read(API_VOTES_RESOURCE',
  );
  return /["'`](?:\$\{[^}]+\})?(?:\/(?:[a-z]{2}|\$\{[^}]+\}))?\/proposals(?=[\/\?"'`])/.test(
    navigationSource,
  );
}

test('the legacy-page guard distinguishes the retained votes API from navigation even in request modules', () => {
  expect(
    emitsLegacyNavigation('read(`/proposals/${canonical}/votes`, schema)'),
  ).toBe(false);
  expect(
    emitsLegacyNavigation('router.push(`/proposals/${canonical}/votes`)'),
  ).toBe(true);
  expect(emitsLegacyNavigation('const href = "/proposals/20"')).toBe(true);
});

test('no production source emits an old proposal href or navigation target', () => {
  const stale = sourceFiles(join(process.cwd(), 'src')).filter(
    (file) =>
      !file.includes('/tests/') &&
      !file.endsWith('/proxy.js') &&
      emitsLegacyNavigation(readFileSync(file, 'utf8')),
  );
  expect(stale).toEqual([]);
});
