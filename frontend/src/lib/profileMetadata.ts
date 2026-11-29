import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';
import { isLocale } from '@/constants/locales';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
import { publicProfileName } from './profileIdentity';
import { siteTitle } from './brandMetadata';
import { profileDisplayName, isVotingOptionView } from './drepDisplay';
import { profileTabPath, type ProfileTab } from './profileTabs';
import { publicRouteMetadata } from './publicMetadata';

export type ProfileRouteParams = Promise<{ locale: string; drepid: string }>;

// One lookup per request, shared by the frame and each tab's metadata.
export const loadPublicDRep = cache(getPublicDRep);

// A title set in the frame's layout drops the site's template for the tabs
// below it, so each title carries the brand itself.
const branded = (title: string) => ({ absolute: siteTitle(title) });

/**
 * Profile, Timeline, Votes and Delegators are separate indexable pages with
 * their own canonical. The canonical carries no query, so a Delegators page or
 * sort order points at the bare tab. Notes is not indexed until it has content,
 * and neither is a profile the server could not confirm.
 */
export async function profileTabMetadata(
  params: ProfileRouteParams,
  tab: ProfileTab,
): Promise<Metadata> {
  const { locale, drepid } = await params;
  if (!isLocale(locale)) notFound();
  const [t, result] = await Promise.all([
    getTranslations({ locale }),
    loadPublicDRep(drepid),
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
  const body = result.drep.metadata?.json_metadata?.body;
  const rawBio = body?.bio || body?.objectives;
  let bio = '';
  if (typeof rawBio === 'string') bio = rawBio;
  else if (typeof rawBio?.['@value'] === 'string') bio = rawBio['@value'];
  // Plain text for the description: markdown links and images keep only
  // their text, and the cut never splits a character.
  const summary = Array.from(
    bio
      .replace(/<[^>]*>/g, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[#*_`\[\]]/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
  )
    .slice(0, 240)
    .join('')
    .trim();
  return {
    ...(tab === 'profile'
      ? {
          description: t('profilePublic.description', { name, summary }).trim(),
        }
      : {}),
    title: branded(
      t('profileFrame.metaTitle', {
        name,
        tab: tabName,
      }),
    ),
    ...publicRouteMetadata(
      locale,
      profileTabPath(result.drep.view || drepid, tab),
      { query: '', indexable: tab !== 'notes' },
    ),
  };
}
