import { localeRouteRoots } from '../localeRouteRoots';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { bareRoutePatterns, isBarePagePath } from '@/i18n/bareRoutes';

// Production page files (next.config pageExtensions without dev.tsx).
const pageFile = /^page\.(tsx|ts|jsx|js)$/;

// Fail when a new page would otherwise silently become a bare-address 404.
function pages(directory: string, prefix = ''): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory())
      return pages(
        join(directory, entry.name),
        entry.name.startsWith('(') ? prefix : `${prefix}/${entry.name}`,
      );
    return pageFile.test(entry.name) ? [prefix || '/'] : [];
  });
}

describe('bare page route contract', () => {
  test('covers exactly production locale pages, except the missing-route catch-all', () => {
    expect([...bareRoutePatterns].sort()).toEqual(
      localeRouteRoots(join(process.cwd(), 'src/app'))
        .flatMap((root) => pages(root))
        .filter((path) => path !== '/[...rest]')
        .sort(),
    );
  });
  test.each(['page.tsx', 'page.ts', 'page.jsx', 'page.js'])(
    'counts %s as a production page',
    (name) => {
      expect(pageFile.test(name)).toBe(true);
    },
  );
  test.each(['page.dev.tsx', 'layout.tsx', 'page.tsx.snap'])(
    'does not count %s as a production page',
    (name) => {
      expect(pageFile.test(name)).toBe(false);
    },
  );
  test.each([
    '/',
    '/dreps',
    '/dreps/test/notes/8',
    '/dreps/list/',
    '/learn/cip-1694',
    '/%64reps/list',
    '/dreps/drep_always_abstain/timeline',
    '/voters/stake1test/impact',
    '/review',
    '/review/claims',
    '/review/disputes/dsp_e3ea8a39-9267-4727-8cb3-d5d74a95fbaa',
    '/review/changes',
    '/review/changes/kijani-labs',
    '/review/plutus',
    '/review/plutus/7d2b6c1e-5a3f-4e8b-9c0d-1f2e3a4b5c6d',
    '/review/ties',
    '/review/ties/12345678-1234-4234-8234-123456789012',
    '/review/entities',
    '/review/entities/kijani-labs',
    '/dreps/workflow/profile/update/step1',
    '/voting-center/connect/openrouter',
  ])('recognizes %s', (path) => {
    expect(isBarePagePath(path)).toBe(true);
  });
  test.each([
    '/nonsense',
    '/dreps/%2F',
    '/dreps/%5C',
    '/dreps/%ZZ',
    '/enough',
    '/fr/dreps',
    '/dreps/list/extra',
    '/dreps/workflow/nope',
    '/dreps/id/unknown',
    '/dev/components',
    '/review/unavailable',
    '/review/changes/kijani-labs/extra',
    '/review/plutus/7d2b6c1e-5a3f-4e8b-9c0d-1f2e3a4b5c6d/extra',
    '/review/ties/item/extra',
    '/review/entities/kijani-labs/merge',
    '/review/claims/id/extra',
    '/learn/cip-1694/extra',
    '/voting-center/connect/openrouter/extra',
  ])('rejects unknown path %s', (path) => {
    expect(isBarePagePath(path)).toBe(false);
  });
});
