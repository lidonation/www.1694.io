'use client';

import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useAuth } from '@/context/authContext';
import { PATHS } from '@/constants/paths';
import { OwnershipBand } from '@/components/ownership/OwnershipBand';

export function NotesOwnershipBand({ drepId }: { drepId: string }) {
  const ownership = useProfileOwnership(drepId);
  const { requestSignIn } = useAuth();
  if (ownership.state !== 'owner-claimed') return null;
  return (
    <OwnershipBand
      editHref={PATHS.editDrepProfileFor(drepId)}
      state={ownership.state}
      address={ownership.address}
      drepId={drepId}
      onSignIn={() => requestSignIn()}
      onRetry={() => void ownership.retry()}
    />
  );
}
