import type { CycleProposalList } from './cycleProposalList';
import { correctedProposalAddress, proposalQuery } from './proposalScope';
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
// Ad-click and campaign tags never change the list, so they do not block indexing.
const isTrackingParam = (key: string) =>
  key === 'gclid' || key === 'fbclid' || key.startsWith('utm_');

export function proposalListMetadata(
  locale: Locale,
  params: Query,
  result?: CycleProposalList,
): Metadata {
  if (result)
    params = Object.fromEntries(
      new URLSearchParams(
        correctedProposalAddress(proposalQuery(params), result),
      ),
    );
  if (result && params.page)
    params = { ...params, page: String(result.current_page) };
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
    title: ['Budget proposals', result?.groupName, result?.cycleLabel]
      .filter(Boolean)
      .join(' · '),
    ...publicRouteMetadata(locale, listPath, {
      query: canonical.toString(),
      indexable:
        (result ? Boolean(result.cycle) : true) &&
        Object.entries(params).every(([key, raw]) => {
          const value = Array.isArray(raw) ? raw.at(-1) : raw;
          return (
            !value ||
            ['page', ...(result ? ['group', 'cycle'] : [])].includes(key) ||
            isTrackingParam(key)
          );
        }),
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
