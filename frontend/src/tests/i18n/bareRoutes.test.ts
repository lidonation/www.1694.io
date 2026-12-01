import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { bareRoutePatterns, isBarePagePath } from '@/i18n/bareRoutes';

// Fail when a new page would otherwise silently become a bare-address 404.
function pages(directory: string, prefix = ''): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory())
      return pages(join(directory, entry.name), `${prefix}/${entry.name}`);
    return entry.name === 'page.tsx' ? [prefix || '/'] : [];
  });
}

describe('bare page route contract', () => {
  test('covers exactly production locale pages, except the missing-route catch-all', () => {
    expect([...bareRoutePatterns].sort()).toEqual(
      pages(join(process.cwd(), 'src/app/[locale]'))
        .filter((path) => path !== '/[...rest]')
        .sort(),
    );
  });
  test.each([
    '/',
    '/dreps',
    '/dreps/list/',
    '/learn/cip-1694',
    '/%64reps/list',
    '/dreps/drep_always_abstain/timeline',
    '/voters/stake1test/impact',
    '/dreps/workflow/profile/update/step1',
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
    '/learn/cip-1694/extra',
  ])('rejects unknown path %s', (path) => {
    expect(isBarePagePath(path)).toBe(false);
  });
});
