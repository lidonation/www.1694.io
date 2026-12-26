import {
  canonicalProposalId,
  proposalPath,
  proposalTitle,
  type ProposalDetailResult,
} from './proposalDetail';
import englishCatalog from '../../messages/en.json';
const { proposalDetail: english, proposalFrame } = englishCatalog;
import type { CycleProposalList } from './cycleProposalList';
import { correctedProposalAddress, proposalQuery } from './proposalScope';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { proposalTrail } from './pageTrails';
import { proposalSubject } from './proposalStructuredData';
import { pageGraph } from './webpageStructuredData';
import { loadMboGroupDetail } from '@/services/requests/getMboGroupDetail';
import type { Locale } from '@/constants/locales';
import { headerDestinations } from '@/components/layout/header.types';
import {
  isTrackingParam,
  publicOgMetadata,
  publicRouteMetadata,
} from './publicMetadata';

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

/** The address of the list variant, and whether it may be indexed. */
export function proposalListVariant(params: Query, result?: CycleProposalList) {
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
  };
}

export function proposalListMetadata(
  locale: Locale,
  params: Query,
  result?: CycleProposalList,
  title = proposalFrame.title,
): Metadata {
  return {
    title: [title, result?.groupName, result?.cycleLabel]
      .filter(Boolean)
      .join(' · '),
    ...publicRouteMetadata(
      locale,
      listPath,
      proposalListVariant(params, result),
    ),
  };
}

/** A found proposal is indexed unless one of its sources failed. */
const isIndexedProposal = (
  result: ProposalDetailResult,
): result is Extract<ProposalDetailResult, { status: 'found' }> =>
  result.status === 'found' && !result.value.sourceFailed;

export async function proposalDetailGraph(
  locale: Locale,
  id: string,
  result: ProposalDetailResult,
) {
  // Checked before the group is read, so an unlisted page asks for nothing.
  if (!isIndexedProposal(result)) return null;
  const { record } = result.value;
  const group = record && (await loadMboGroupDetail(record.group.slug));
  const t = await getTranslations({ locale, namespace: 'proposalDetail' });
  const title = proposalTitle(result.value);
  return pageGraph({
    locale,
    path: proposalPath(id),
    indexable: true,
    name: title,
    inLanguage: null,
    // A group that could not be read is left out; the proposal is still known.
    mainEntity: proposalSubject(
      id,
      result.value,
      group?.status === 'ok' ? group.detail.identity : undefined,
    ),
    trail: proposalTrail(t, title, record),
  });
}

/**
 * `ogHash` is the budget proposal's stored OG image hash (#796); a found
 * proposal links its own card when there is one, else the branded card.
 */
export function proposalDetailMetadata(
  locale: Locale,
  id: string,
  result?: ProposalDetailResult,
  fallbackTitle = english.proposal,
  ogHash?: string | null,
): Metadata {
  const numeric = /^\d+$/.test(id);
  const title =
    result?.status === 'found' ? proposalTitle(result.value) : fallbackTitle;
  const description =
    result?.status === 'found'
      ? [
          proposalTitle(result.value),
          result.value.record?.group.name,
          result.value.record?.cycle.label,
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined;
  const route = publicRouteMetadata(locale, proposalPath(id), {
    query: '',
    indexable: result ? isIndexedProposal(result) : numeric,
  });
  return {
    title,
    ...(description === undefined ? {} : { description }),
    ...route,
    ...(result?.status === 'found'
      ? publicOgMetadata({
          locale,
          title,
          description,
          url: String(route.alternates?.canonical),
          type: 'article',
          image: {
            type: 'budget-proposal',
            id: canonicalProposalId(id),
            hash: ogHash,
            alt: title,
          },
        })
      : {}),
  };
}
