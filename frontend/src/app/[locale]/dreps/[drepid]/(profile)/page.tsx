import { ProfilePageClient } from '@/components/profiles/ProfilePageClient';
import { ProfileTabJsonLd } from '@/components/dreps/profile/ProfileTabJsonLd';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import type { ProfileRouteParams } from '@/lib/profileMetadata';

export default function Page({ params }: { params: ProfileRouteParams }) {
  // The history card uses the Preview epoch calendar and copy.
  return (
    <>
      <ProfileTabJsonLd params={params} tab="profile" />
      <ProfilePageClient
        showVotingPowerHistory={CONFIGURED_NETWORK === 'preview'}
      />
    </>
  );
}
