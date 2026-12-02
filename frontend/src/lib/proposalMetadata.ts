import type { Metadata } from 'next';
import type { Locale } from '@/constants/locales';
import { headerDestinations } from '@/components/layout/header.types';
import { publicRouteMetadata } from './publicMetadata';

const listPath = headerDestinations.offChain;

type Query = Record<string, string | string[] | undefined>;
const listKeys = [
  'search',
  'page',
  'categories',
  'committees',
  'sort',
  'order',
  'group',
  'cycle',
  'onchain',
] as const;

export function proposalListMetadata(locale: Locale, params: Query): Metadata {
  const canonical = new URLSearchParams();
  for (const key of listKeys) {
    const raw = params[key];
    const value = Array.isArray(raw) ? raw.at(-1) : raw;
    if (!value) continue;
    if (key === 'page' && (!/^[1-9]\d*$/.test(value) || value === '1'))
      continue;
    canonical.set(key, value);
  }
  return {
    title: 'Budget proposals',
    ...publicRouteMetadata(locale, listPath, {
      query: canonical.toString(),
      indexable: [...canonical.keys()].every((key) => key === 'page'),
    }),
  };
}

export function proposalDetailMetadata(locale: Locale, id: string): Metadata {
  // The page reads Number(id): only plain digits name a record, and leading
  // zeros are aliases of the same record, so they share one canonical.
  const numeric = /^\d+$/.test(id);
  return {
    title: 'Budget proposal',
    ...publicRouteMetadata(
      locale,
      `${listPath}/${numeric ? id.replace(/^0+(?=\d)/, '') : encodeURIComponent(id)}`,
      { query: '', indexable: numeric },
    ),
  };
}
