import { bech32 } from 'bech32';
import { localeRouteRoots } from '../localeRouteRoots';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  bareCanonicalPath,
  bareRoutePatterns,
  isBarePagePath,
} from '@/i18n/bareRoutes';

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

const credential = Buffer.alloc(28, 1);
const drep = bech32.encode('drep', bech32.toWords(credential), 200);
const cip129 = bech32.encode(
  'drep',
  bech32.toWords(Buffer.concat([Buffer.from([0x22]), credential])),
  200,
);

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
  test.each([
    ['/', '', '/'],
    ['/dreps/', '', '/dreps'],
    [`/dreps/${drep}/votes`, '?page=2', `/dreps/${drep}/votes`],
    // Every form of a DRep ID names the one address its profile does.
    [`/dreps/${credential.toString('hex')}`, '', `/dreps/${drep}`],
    [`/dreps/${cip129}/notes`, '', `/dreps/${drep}/notes`],
    ['/dreps/drep_always_abstain', '', '/dreps/drep_always_abstain'],
    // Tracking parameters select nothing, so the list is still the list.
    ['/dreps/list', '?utm_source=x&fbclid=y', '/dreps/list'],
    [
      '/cardano-governance-proposals/0042',
      '',
      '/cardano-governance-proposals/42',
    ],
    [
      '/cardano-governance-proposals/ab%230',
      '',
      '/cardano-governance-proposals/ab%230',
    ],
    [
      '/cardano-governance-actions/gov_action1x',
      '',
      '/cardano-governance-actions/gov_action1x',
    ],
  ])('%s%s stands for %s', (pathname, search, expected) => {
    expect(bareCanonicalPath(pathname, search)).toBe(expected);
  });
  test.each([
    ['/dreps/register', ''],
    ['/dreps/notes', ''],
    [`/dreps/${drep}/settings`, ''],
    [`/dreps/${drep}/notes/8`, ''],
    // A sibling page is not a DRep, and an automatic option has no such tabs.
    ['/dreps/list/votes', ''],
    ['/dreps/notes/timeline', ''],
    ['/dreps/drep_always_abstain/votes', ''],
    ['/dreps/drep_always_no_confidence/notes', ''],
    ['/voters/stake1x', ''],
    ['/transactions/ab', ''],
    ['/review', ''],
    ['/cardano-governance-actions/gov_action1x/votes', ''],
    ['/cardano-governance-actions/gov_action1x/work', ''],
    ['/dreps/list', '?s=ada'],
    ['/dreps/list', '?utm_source=x&s=ada'],
    // The proxy does not look a bare organisation up, so it may not exist.
    ['/cardano-treasury-funded-entities/nope', ''],
    ['/dreps/%ZZ', ''],
    ['/not-a-route', ''],
  ])('%s%s has no canonical page', (pathname, search) => {
    expect(bareCanonicalPath(pathname, search)).toBeNull();
  });
});
