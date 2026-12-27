import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';
import { isLocale } from '@/constants/locales';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
import { getOgImageHash } from '@/services/requests/ogImages';
import { profileLookupId } from './profileRoute';
import {
  authoredProfileName,
  profileSummary,
  publicProfileName,
} from './profileIdentity';
import { drepSubject } from './drepStructuredData';
import { drepVoteActions } from './drepVoteStructuredData';
import { profileTrail } from './pageTrails';
import { pageGraph } from './webpageStructuredData';
import { siteTitle } from './brandMetadata';
import { profileDisplayName, isVotingOptionView } from './drepDisplay';
import { profileTabPath, type ProfileTab } from './profileTabs';
import { publicOgMetadata, publicRouteMetadata } from './publicMetadata';
import type { DRepGovActionVote } from '../../types/drep-votes';

export type ProfileRouteParams = Promise<{ locale: string; drepid: string }>;

// One lookup per request, shared by the frame and each tab's metadata.
export const loadPublicDRep = cache(getPublicDRep);

// A title set in the frame's layout drops the site's template for the tabs
// below it, so each title carries the brand itself.
const branded = (title: string) => ({ absolute: siteTitle(title) });

/**
 * The schema.org markup of a profile tab, or null when nothing may be published.
 * Only the Profile tab describes the DRep, but every tab shows its name, so all
 * of them stay empty when the DRep may not be described.
 */
export async function profileTabGraph(
  params: ProfileRouteParams,
  tab: ProfileTab,
  votes: readonly DRepGovActionVote[] = [],
) {
  const { locale, drepid } = await params;
  if (!isLocale(locale)) notFound();
  const result = await loadPublicDRep(drepid);
  if (result.status !== 'found') return null;
  const { drep } = result;
  const subject = drepSubject(drep);
  if (!subject) return null;
  const [system, text] = await Promise.all([
    getTranslations({ locale, namespace: 'system' }),
    getTranslations({ locale, namespace: 'profilePublic' }),
  ]);
  const name = authoredProfileName(drep);
  const own = tab === 'profile';
  return pageGraph({
    type: own ? 'ProfilePage' : 'WebPage',
    locale,
    path: profileTabPath(drep.view || drepid, tab),
    indexable: true,
    // Without a name the heading is only a placeholder.
    name: name || null,
    inLanguage: null,
    mainEntity: own ? subject : 'none',
    trail: profileTrail(system, { label: name || text('noName') }),
    related: drepVoteActions(drep.view || drepid, votes),
  });
}

/**
 * Profile tabs are separate indexable pages with query-free canonicals.
 * A profile the server could not confirm is never indexed.
 */
export async function profileTabMetadata(
  params: ProfileRouteParams,
  tab: ProfileTab,
): Promise<Metadata> {
  const { locale, drepid } = await params;
  if (!isLocale(locale)) notFound();
  // The DRep's rendered card (#795) is keyed by its CIP-105 ID, whatever form
  // the address used; automatic voting options have none. Read beside the
  // record, so the page waits for the slower of the two only.
  const lookupId = profileLookupId(drepid);
  const ogId = lookupId && !isVotingOptionView(lookupId) ? lookupId : null;
  const [t, result, hash] = await Promise.all([
    getTranslations({ locale }),
    loadPublicDRep(drepid),
    ogId ? getOgImageHash('drep', ogId, locale) : null,
  ]);
  const tabName = t(`profileFrame.tabs.${tab}`);
  if (result.status !== 'found') {
    return {
      title: branded(
        result.status === 'not-found' ? t('system.unknownDRep') : tabName,
      ),
      robots: { index: false, follow: true },
    };
  }
  const name =
    tab === 'profile' || isVotingOptionView(result.drep.view)
      ? publicProfileName(result.drep, t('profilePublic.noName'), {
          abstain: t('directory.list.abstain'),
          noConfidence: t('directory.list.noConfidence'),
        })
      : profileDisplayName(result.drep, drepid);
  const summary = profileSummary(result.drep);
  const title = t('profileFrame.metaTitle', { name, tab: tabName });
  const description =
    tab === 'profile'
      ? t('profilePublic.description', { name, summary }).trim()
      : undefined;
  const route = publicRouteMetadata(
    locale,
    profileTabPath(result.drep.view || drepid, tab),
  );
  return {
    ...(description ? { description } : {}),
    title: branded(title),
    ...route,
    // Every tab shares the DRep's card once one is stored; else the branded one.
    ...publicOgMetadata({
      locale,
      title,
      description,
      url: String(route.alternates?.canonical),
      type: 'profile',
      image: { type: 'drep', id: ogId, hash, alt: name },
    }),
  };
}
