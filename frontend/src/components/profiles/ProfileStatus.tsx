'use client';
import UnknownDRep from '@/app/[locale]/dreps/[drepid]/not-found';
import RouteError from '@/app/[locale]/error';
export function ProfileStatus({
  status,
  drepId,
}: {
  status: 404 | 503;
  drepId: string;
}) {
  return status === 404 ? (
    <UnknownDRep drepId={drepId} />
  ) : (
    <RouteError
      error={new Error('Profile lookup unavailable')}
      reset={() => window.location.reload()}
    />
  );
}
