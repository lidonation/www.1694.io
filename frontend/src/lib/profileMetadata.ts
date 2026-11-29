import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';
import { isLocale } from '@/constants/locales';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
import { publicProfileName } from '@/components/profiles/profileIdentity';
import { siteTitle } from './brandMetadata';
import { profileDisplayName } from './drepDisplay';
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
    tab === 'profile'
      ? publicProfileName(result.drep, t('profilePublic.noName'))
      : profileDisplayName(result.drep, drepid);
  const body = result.drep.metadata?.json_metadata?.body;
  const rawBio = body?.bio || body?.objectives;
  const bio =
    typeof rawBio === 'string'
      ? rawBio
      : typeof rawBio?.['@value'] === 'string'
        ? rawBio['@value']
        : '';
  const summary = bio
    .replace(/<[^>]*>/g, '')
    .replace(/[#*_`\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
  return {
    ...(tab === 'profile'
      ? { description: t('profilePublic.description', { name, summary }) }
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
