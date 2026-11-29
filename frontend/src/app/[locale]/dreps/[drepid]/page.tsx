import { ProfilePageClient } from '@/components/profiles/ProfilePageClient';
import { loadPublicDRep, type ProfileRouteParams } from '@/lib/profileMetadata';

export default async function Page({ params }: { params: ProfileRouteParams }) {
  const { drepid } = await params;
  const result = await loadPublicDRep(drepid);
  return (
    <ProfilePageClient
      key={drepid}
      drepId={drepid}
      initialDRep={result.status === 'found' ? result.drep : undefined}
    />
  );
}
