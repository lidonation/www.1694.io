import { expect, test } from 'vitest';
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
