import { Suspense } from 'react';
import { ProfilePageClient } from '@/components/profiles/ProfilePageClient';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import {
  profilePageGraph,
  type ProfileRouteParams,
} from '@/lib/profileMetadata';

type PageProps = { params: ProfileRouteParams };

async function ProfileJsonLd({ params }: PageProps) {
  return <WebpageJsonLd data={await profilePageGraph(params)} />;
}

export default function Page({ params }: PageProps) {
  // The history card uses the Preview epoch calendar and copy.
  return (
    <>
      {/* Opening this tab from another one must not wait for the lookup. */}
      <Suspense fallback={null}>
        <ProfileJsonLd params={params} />
      </Suspense>
      <ProfilePageClient
        showVotingPowerHistory={CONFIGURED_NETWORK === 'preview'}
      />
    </>
  );
}
