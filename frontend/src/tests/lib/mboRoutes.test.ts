import { expect, test } from 'vitest';
import {
  mboLocation,
  mboNavigation,
  mboPath,
  mboPageFrame,
} from '@/lib/mboRoutes';

test('reads and canonicalizes directory parameters, reporting an unknown kind', () => {
  expect(mboLocation('q=+Amaru+&kind=group&role=recipient').state).toEqual({
    q: 'Amaru',
    kind: 'group',
    role: 'recipient',
  });
  const invalid = mboLocation('q=PRAGMA&kind=unknown&role=both');
  expect(invalid.dropped).toContain('kind');
  expect(invalid.correction).toEqual({
    query: 'q=PRAGMA&role=both',
    method: 'replace',
  });
  expect(mboLocation('kind=mbo').correction).toBeNull();
  expect(mboLocation('kind=dao&kind=mbo&role=bad').dropped).toEqual([
    'kind',
    'role',
  ]);
});
test('search replaces; explicit filters push; changing one filter retains the others', () => {
  expect(
    mboNavigation('kind=mbo&role=administrator', { q: ' A&B + 日本語 ' }),
  ).toEqual({
    query:
      'q=A%26B+%2B+%E6%97%A5%E6%9C%AC%E8%AA%9E&kind=mbo&role=administrator',
    method: 'replace',
  });
  expect(mboNavigation('q=PRAGMA&role=both', { kind: 'dao' })).toEqual({
    query: 'q=PRAGMA&kind=dao&role=both',
    method: 'push',
  });
  expect(
    mboNavigation('q=Amaru&kind=group', { role: 'recipient' }).method,
  ).toBe('push');
  expect(
    mboNavigation('q=Am', { q: 'Amaru', kind: 'dao' }, false, 'push'),
  ).toEqual({ query: 'q=Amaru&kind=dao', method: 'push' });
  expect(
    mboNavigation('q=Amaru&kind=group&role=both', {
      q: '',
      kind: undefined,
      role: undefined,
    }).query,
  ).toBe('');
});
test('cycle is detail-only, round trips, and cannot escape its path', () => {
  expect(mboLocation('cycle=round-2', true).state).toEqual({
    q: '',
    cycle: 'round-2',
  });
  expect(mboNavigation('cycle=round-1', { cycle: 'round-2' }, true)).toEqual({
    query: 'cycle=round-2',
    method: 'push',
  });
  expect(mboLocation('cycle=../../oops', true).dropped).toEqual(['cycle']);
  expect(mboLocation('cycle=round-2').state).not.toHaveProperty('cycle');
  expect(mboPath('pragma')).toBe('/cardano-mbos-groups/pragma');
  expect(() => mboPath('../oops')).toThrow();
});
test('browser titles are absolute and breadcrumbs lead back to the unfiltered directory', () => {
  expect(mboPageFrame().metadata.title).toEqual({
    absolute: 'MBOs & Groups · 1694.io',
  });
  const frame = mboPageFrame({ name: 'PRAGMA', slug: 'pragma' });
  expect(frame.metadata.title).toEqual({
    absolute: 'PRAGMA · MBOs & Groups · 1694.io',
  });
  expect(frame.breadcrumbs).toEqual([
    { label: 'Home', href: '/' },
    { label: 'MBOs & Groups', href: '/cardano-mbos-groups' },
    { label: 'PRAGMA', sourceLanguage: 'en' },
  ]);
});
