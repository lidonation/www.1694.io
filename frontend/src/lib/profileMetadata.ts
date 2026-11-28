import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';
import { isLocale } from '@/constants/locales';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
import { profileDisplayName } from './drepDisplay';
import { profileTabPath, type ProfileTab } from './profileTabs';
import { publicRouteMetadata } from './publicMetadata';

export type ProfileRouteParams = Promise<{ locale: string; drepid: string }>;

// One lookup per request, shared by the frame and each tab's metadata.
export const loadPublicDRep = cache(getPublicDRep);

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
      title: result.status === 'not-found' ? t('system.unknownDRep') : tabName,
      robots: { index: false, follow: true },
    };
  }
  return {
    title: t('profileFrame.metaTitle', {
      name: profileDisplayName(result.drep, drepid),
      tab: tabName,
    }),
    ...publicRouteMetadata(
      locale,
      profileTabPath(result.drep.view || drepid, tab),
      { query: '', indexable: tab !== 'notes' },
    ),
  };
}
