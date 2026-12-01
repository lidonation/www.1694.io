import { afterEach, expect, test, vi } from 'vitest';
import { publicOrigin, publicRouteMetadata } from '@/lib/publicMetadata';

afterEach(() => vi.unstubAllEnvs());

test('the default origin is the production www host', () => {
  vi.stubEnv('SITE_ORIGIN', undefined);
  expect(publicOrigin()).toBe('https://www.1694.io');
});

test('a configured trusted HTTPS origin controls all canonical and alternate URLs', () => {
  vi.stubEnv('SITE_ORIGIN', 'https://canonical.example/');
  expect(publicOrigin()).toBe('https://canonical.example');
  const meta = publicRouteMetadata('de', '/dreps');
  expect(meta.alternates?.canonical).toBe('https://canonical.example/de/dreps');
  expect(meta.alternates?.languages?.en).toBe(
    'https://canonical.example/en/dreps',
  );
});

test.each([
  'http://example.com',
  'https://user:pass@example.com',
  'https://example.com/path',
  'https://example.com?host=evil',
  'https://example.com/#fragment',
  'not a URL',
  '',
])('rejects invalid configured origin %s', (origin) => {
  vi.stubEnv('SITE_ORIGIN', origin);
  expect(publicOrigin).toThrow();
});

test('the base directory is indexable with a parameter-free canonical and six verified alternates', () => {
  const meta = publicRouteMetadata('de', '/dreps/list');
  expect(meta.alternates?.canonical).toBe('https://www.1694.io/de/dreps/list');
  expect(Object.keys(meta.alternates?.languages ?? {})).toHaveLength(6);
  expect(meta.robots).toEqual({ index: true, follow: true });
});

test('a later directory page keeps its own canonical and alternates and stays indexable', () => {
  const meta = publicRouteMetadata('en', '/dreps/list', {
    query: 'page=3',
    indexable: true,
  });
  expect(meta.alternates?.canonical).toBe(
    'https://www.1694.io/en/dreps/list?page=3',
  );
  expect(meta.alternates?.languages).toMatchObject({
    de: 'https://www.1694.io/de/dreps/list?page=3',
  });
  expect(meta.robots).toEqual({ index: true, follow: true });
});

test('a search, filter or sort variant retains its canonical state but advertises no indexable alternates', () => {
  const meta = publicRouteMetadata('en', '/dreps/list', {
    query: 'on_chain=inactive&page=2',
    indexable: false,
  });
  expect(meta.alternates?.canonical).toBe(
    'https://www.1694.io/en/dreps/list?on_chain=inactive&page=2',
  );
  expect(meta.alternates?.languages).toBeUndefined();
  expect(meta.robots).toEqual({ index: false, follow: true });
});

test.each(['/', '/dreps'] as const)(
  'localized editorial route %s has a self-canonical and reciprocal languages',
  (path) => {
    const en = publicRouteMetadata('en', path);
    const de = publicRouteMetadata('de', path);
    expect(en.alternates?.languages).toEqual(de.alternates?.languages);
    expect(en.alternates?.canonical).toBe(
      `https://www.1694.io/en${path === '/' ? '' : path}`,
    );
  },
);

test.each([
  '/learn/cip-1694',
  '/dreps/drep1example',
  '/dreps/drep1example/notes',
] as const)(
  'original-language or unverified content %s never claims six translations',
  (path) => {
    const meta = publicRouteMetadata('de', path);
    expect(meta.alternates?.canonical).toBe(`https://www.1694.io/de${path}`);
    expect(meta.alternates?.languages).toBeUndefined();
  },
);
