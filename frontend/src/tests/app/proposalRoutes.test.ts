import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { NextRequest } from 'next/server';
import proxy from '@/proxy';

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
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(join(directory, entry.name))
      : /\.[jt]sx?$/.test(entry.name)
        ? [join(directory, entry.name)]
        : [],
  );
}

test('no production source emits an old proposal href or navigation target', () => {
  const stale = sourceFiles(join(process.cwd(), 'src')).filter(
    (file) =>
      !file.includes('/tests/') &&
      !file.endsWith('/proxy.js') &&
      /(?:["'`])(?:\$\{window.location.origin\})?(?:\/[a-z]{2})?\/proposals(?:[\/\?"'`])/.test(
        readFileSync(file, 'utf8'),
      ),
  );
  expect(stale).toEqual([]);
});
