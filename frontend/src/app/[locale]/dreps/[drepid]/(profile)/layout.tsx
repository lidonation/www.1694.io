import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { OfflineGone, OfflineStandIn } from '@/components/offline/OfflineCopy';
import { ProfileFrame } from '@/components/dreps/profile/ProfileFrame';
import { isLocale } from '@/constants/locales';
import {
  loadPublicDRep,
  profileTabMetadata,
  type ProfileRouteParams,
} from '@/lib/profileMetadata';
import { profileTabPath } from '@/lib/profileTabs';
import UnknownDRep from '../not-found';

type LayoutProps = { children: ReactNode; params: ProfileRouteParams };

export function generateMetadata({ params }: LayoutProps) {
  return profileTabMetadata(params, 'profile');
}

// The public record is resolved here, before any tab renders, so a shared link
// carries the DRep's name in its HTML. When the API cannot be reached the
// frame looks the record up again in the browser instead of calling it unknown.
export default async function Layout({ children, params }: LayoutProps) {
  const { locale, drepid } = await params;
  if (!isLocale(locale)) notFound();
  const result = await loadPublicDRep(drepid);
  const profile = `/${locale}${profileTabPath(drepid)}`;
  if (result.status === 'not-found')
    return (
      <>
        <OfflineGone />
        <OfflineStandIn path={profile} />
        <UnknownDRep />
      </>
    );
  return (
    <ProfileFrame
      drepId={drepid}
      initialDRep={result.status === 'found' ? result.drep : null}
    >
      {result.status === 'found' && <OfflineStandIn path={profile} />}
      {children}
    </ProfileFrame>
  );
}
