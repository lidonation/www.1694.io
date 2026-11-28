import { expect, test } from 'vitest';
import { publicRouteMetadata } from '@/lib/publicMetadata';

test('the base route is indexable with a parameter-free canonical and six alternates', () => {
  const meta = publicRouteMetadata('de', '/dreps/list');
  expect(meta.alternates?.canonical).toBe('https://www.1694.io/de/dreps/list');
  expect(Object.keys(meta.alternates?.languages ?? {})).toHaveLength(6);
  expect(meta.robots).toEqual({ index: true, follow: true });
});

test('a later page keeps its own canonical and alternates and stays indexable', () => {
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

test('a search, filter or sort variant keeps its state in the canonical but is not indexed', () => {
  const meta = publicRouteMetadata('en', '/dreps/list', {
    query: 'on_chain=inactive&page=2',
    indexable: false,
  });
  expect(meta.alternates?.canonical).toBe(
    'https://www.1694.io/en/dreps/list?on_chain=inactive&page=2',
  );
  expect(meta.robots).toEqual({ index: false, follow: true });
});
