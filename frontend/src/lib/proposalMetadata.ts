import {
  canonicalProposalId,
  proposalPath,
  proposalTitle,
  type ProposalDetailResult,
} from './proposalDetail';
import englishCatalog from '../../messages/en.json';
const { proposalDetail: english, proposalFrame } = englishCatalog;
import type { CycleProposalList } from './cycleProposalList';
import {
  correctedProposalAddress,
  cycleSlugs,
  proposalQuery,
} from './proposalScope';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { transactionPeriod, withdrawalName } from './mirWithdrawal';
import { lovelaceAdaValue, moneyValue } from './valueFormatters';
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
      (result ? cycleSlugs(result.cycle).length === 1 : true) &&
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
  const title =
    (await withdrawalMetadata(locale, result))?.title ??
    proposalTitle(result.value);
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

/** The words for a payment made before governance (#922), or null for any other proposal. */
export async function withdrawalMetadata(
  locale: Locale,
  result: ProposalDetailResult,
) {
  const record = result.status === 'found' ? result.value.record : null;
  if (!record?.mirWithdrawal) return null;
  const { pot, epoch, paid, transactions } = record.mirWithdrawal;
  const purpose = record.paymentLabel?.purpose;
  const [t, card] = await Promise.all([
    getTranslations({ locale, namespace: 'mirWithdrawal.meta' }),
    getTranslations({ locale, namespace: 'proposalCards.withdrawal.names' }),
  ]);
  const { first, last } = transactionPeriod(transactions);
  return {
    // Several transfers have the same purpose, so the epoch tells them apart.
    title: purpose
      ? t('title', { purpose, epoch })
      : card(withdrawalName(record.mirWithdrawal), { epoch }),
    description: t('description', {
      pot,
      epoch,
      amount: moneyValue(lovelaceAdaValue(paid), {
        locale,
        context: 'whole',
      }),
      date: new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeZone: 'UTC',
      }).formatRange(new Date(first), new Date(last)),
    }),
  };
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
  withdrawal?: { title: string; description: string } | null,
): Metadata {
  const numeric = /^\d+$/.test(id);
  const title =
    withdrawal?.title ??
    (result?.status === 'found' ? proposalTitle(result.value) : fallbackTitle);
  const description =
    withdrawal?.description ??
    (result?.status === 'found'
      ? [
          proposalTitle(result.value),
          result.value.record?.group.name,
          result.value.record?.cycle.label,
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined);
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
