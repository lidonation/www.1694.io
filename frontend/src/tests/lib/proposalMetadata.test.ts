import { cycleProposalListSchema } from '@/lib/cycleProposalList';
import { describe, expect, test } from 'vitest';
import { OG_FALLBACK_IMAGE } from '@/lib/ogImage';
import type { ProposalDetailResult } from '@/lib/proposalDetail';
import {
  proposalListMetadata,
  proposalDetailMetadata,
} from '@/lib/proposalMetadata';

test('canonical moves with the list, retaining meaningful state but no tracking', () => {
  const meta = proposalListMetadata('de', {
    search: 'Amaru & friends',
    page: '2',
    categories: 'a,b',
    committees: 'c',
    sort: 'budget',
    order: 'asc',
    group: 'amaru',
    cycle: 'round-2',
    onchain: 'linked',
    utm_source: 'mail',
  });
  const url = new URL(String(meta.alternates?.canonical));
  expect(url.pathname).toBe('/de/cardano-governance-proposals');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    search: 'Amaru & friends',
    page: '2',
    categories: 'a,b',
    committees: 'c',
    sort: 'budget',
    order: 'asc',
    group: 'amaru',
    cycle: 'round-2',
    onchain: 'linked',
  });
  expect(meta.robots).toEqual({ index: false, follow: true });
  expect(meta.alternates?.languages).toBeUndefined();
});

test('base and later pages are self-canonical; empty/default/invalid pages do not create duplicates', () => {
  for (const page of [undefined, '', '1', '0', '-1', 'NaN']) {
    const meta = proposalListMetadata('en', { page, search: '' });
    expect(meta.alternates?.canonical).toBe(
      'https://www.1694.io/en/cardano-governance-proposals',
    );
    expect(meta.robots).toEqual({ index: true, follow: true });
  }
  expect(proposalListMetadata('en', { page: '2' }).alternates?.canonical).toBe(
    'https://www.1694.io/en/cardano-governance-proposals?page=2',
  );
});

test('duplicate values follow the current list reader, and canonical ordering is stable', () => {
  const a = proposalListMetadata('en', {
    page: '2',
    search: ['first', 'last'],
  });
  const b = proposalListMetadata('en', { search: 'last', page: '2' });
  expect(a).toEqual(b);
});

test('detail has a canonical new address, independent of incidental query state', () => {
  const meta = proposalDetailMetadata('ja', '123');
  expect(meta.alternates?.canonical).toBe(
    'https://www.1694.io/ja/cardano-governance-proposals/123',
  );
});

test('detail canonical collapses numeric aliases and never indexes a non-numeric id', () => {
  expect(proposalDetailMetadata('en', '020')).toEqual(
    proposalDetailMetadata('en', '20'),
  );
  for (const id of ['abc', '20abc', '-1', '1.5', '']) {
    const meta = proposalDetailMetadata('en', id);
    expect(meta.robots).toEqual({ index: false, follow: true });
  }
  expect(proposalDetailMetadata('en', '20').robots).toEqual({
    index: true,
    follow: true,
  });
});

test('a record-defined filter outside the built-in keys is never implicitly indexable', () => {
  expect(proposalListMetadata('en', { track: 'Core' }).robots).toEqual({
    index: false,
    follow: true,
  });
});

test('a resolved last-page clamp is also reflected in the server canonical', async () => {
  const { default: fixture } =
    await import('../../../cypress/fixtures/cycle-proposal-list.json');
  const meta = proposalListMetadata('en', { page: '999' }, {
    ...fixture,
    current_page: 4,
  } as never);
  expect(
    new URL(String(meta.alternates?.canonical)).searchParams.get('page'),
  ).toBe('4');
});

test('a list of several cycles is not indexed', async () => {
  const { default: fixture } =
    await import('../../../cypress/fixtures/cycle-proposal-list.json');
  const robots = (cycle: string) =>
    proposalListMetadata('en', { group: 'intersect', cycle }, {
      ...fixture,
      cycle,
    } as never).robots;
  expect(robots('2025-cardano-budget')).toMatchObject({ index: true });
  expect(robots('2025-cardano-budget,cardano-budget-2026')).toMatchObject({
    index: false,
  });
});

test('ad-click and campaign tags alone keep a page indexable', () => {
  for (const key of ['gclid', 'fbclid', 'utm_campaign'])
    expect(
      proposalListMetadata('en', { page: '2', [key]: 'x' }).robots,
    ).not.toEqual({ index: false, follow: true });
});

describe('budget proposal OG card (#796)', () => {
  const found = {
    status: 'found',
    value: { sourceFailed: false, record: null },
  } as unknown as ProposalDetailResult;
  const hash = 'ab12'.repeat(8);
  const id = `${'f'.repeat(64)}#4`;

  test('links the stored content-hashed image of a found proposal', () => {
    const meta = proposalDetailMetadata('en', id, found, 'Proposal', hash);
    const image = (meta.openGraph?.images as { url: string }[])[0];
    expect(image.url).toBe(
      `/og/budget-proposal/${encodeURIComponent(id)}/${hash}.png`,
    );
    expect(meta.twitter).toMatchObject({ card: 'summary_large_image' });
    expect(meta.openGraph).toMatchObject({
      type: 'article',
      url: String(meta.alternates?.canonical),
    });
  });

  test('a new hash moves the image URL', () => {
    const url = (h: string) =>
      (
        proposalDetailMetadata('en', id, found, 'Proposal', h).openGraph
          ?.images as { url: string }[]
      )[0].url;
    expect(url('cd34'.repeat(8))).not.toBe(url(hash));
  });

  test('falls back to the branded card with no stored image, and adds no card when not found', () => {
    const meta = proposalDetailMetadata('en', id, found, 'Proposal', null);
    expect((meta.openGraph?.images as { url: string }[])[0].url).toBe(
      OG_FALLBACK_IMAGE.url,
    );
    expect(
      proposalDetailMetadata('en', id, { status: 'not-found' }, 'P', hash)
        .openGraph,
    ).toBeUndefined();
  });
});
