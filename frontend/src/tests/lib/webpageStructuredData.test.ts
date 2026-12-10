import { afterEach, expect, test, vi } from 'vitest';
import { aboutDrepsData, cipReaderData } from '@/lib/webpageStructuredData';
import { publicCanonical, publicRouteMetadata } from '@/lib/publicMetadata';
import { CIP_NAME } from '@/lib/cip1694/markdown';

afterEach(() => vi.unstubAllEnvs());

test('the canonical helper is the URL the route metadata publishes', () => {
  vi.stubEnv('SITE_ORIGIN', 'https://canonical.example');
  expect(publicCanonical('de', '/')).toBe('https://canonical.example/de');
  expect(publicCanonical('de', '/dreps')).toBe(
    publicRouteMetadata('de', '/dreps').alternates?.canonical,
  );
});

test('About DReps breadcrumbs always describe the localized home and page', () => {
  expect(aboutDrepsData('de', ['Startseite', 'Über DReps'])).toEqual({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': 'https://www.1694.io/de/dreps#breadcrumbs',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Startseite',
        item: 'https://www.1694.io/de',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Über DReps',
        item: 'https://www.1694.io/de/dreps',
      },
    ],
  });
});

test('the CIP reader names the page with the visible reader title', () => {
  const data = cipReaderData('en', 'Home', {
    kind: 'ready',
    stale: false,
    document: {
      markdown: '',
      title: 'Governance',
      status: 'Active',
      created: '2022-11-18',
      commit: 'abc1234',
      changedAt: '2026-12-01T10:00:00Z',
      fetchedAt: '2026-12-02T10:00:00Z',
    },
  });
  expect(data?.name).toBe(CIP_NAME);
  expect(data?.breadcrumb.itemListElement[1].name).toBe(CIP_NAME);
  expect(cipReaderData('en', 'Home', { kind: 'error' })).toBeNull();
});
