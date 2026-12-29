import { Suspense } from 'react';
import { OfflineCopy } from '@/components/offline/OfflineCopy';
import { ProfilePageClient } from '@/components/profiles/ProfilePageClient';
import { ProfileTabJsonLd } from '@/components/dreps/profile/ProfileTabJsonLd';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { loadPublicDRep, type ProfileRouteParams } from '@/lib/profileMetadata';

/** The page may be saved only when the record was found (#897). */
async function FoundCopy({ params }: { params: ProfileRouteParams }) {
  const { status } = await loadPublicDRep((await params).drepid);
  return status === 'found' && <OfflineCopy />;
}

export default function Page({ params }: { params: ProfileRouteParams }) {
  // The history card uses the Preview epoch calendar and copy.
  return (
    <>
      <Suspense fallback={null}>
        <FoundCopy params={params} />
      </Suspense>
      <ProfileTabJsonLd params={params} tab="profile" />
      <ProfilePageClient
        showVotingPowerHistory={CONFIGURED_NETWORK === 'preview'}
      />
    </>
  );
}
