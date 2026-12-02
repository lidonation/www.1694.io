import type { Metadata } from 'next';
import type { Locale } from '@/constants/locales';
import { publicRouteMetadata } from './publicMetadata';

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
    ...publicRouteMetadata(locale, '/cardano-governance-proposals', {
      query: canonical.toString(),
      indexable: [...canonical.keys()].every((key) => key === 'page'),
    }),
  };
}

export function proposalDetailMetadata(locale: Locale, id: string): Metadata {
  return {
    title: 'Budget proposal',
    ...publicRouteMetadata(
      locale,
      `/cardano-governance-proposals/${encodeURIComponent(id)}`,
    ),
  };
}
