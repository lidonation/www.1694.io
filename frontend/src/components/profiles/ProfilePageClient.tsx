'use client';

import { useContext } from 'react';
import DynamicDRepProfileCard from '@/components/atoms/DynamicDRepProfileCard';
import { ProfileOverviewContext } from '@/components/dreps/profile/ProfileFrame';
import { PreviewDRepVotingPowerHistory } from './DRepVotingPowerHistory';
import { profileKind } from './profileStates';

export function ProfilePageClient({
  showVotingPowerHistory = false,
}: { showVotingPowerHistory?: boolean } = {}) {
  const overview = useContext(ProfileOverviewContext);
  if (!overview) return null;
  const { drep, drepId, frame } = overview;
  return (
    <>
      <DynamicDRepProfileCard
        key={drepId}
        drep={drep}
        voterId={drepId}
        frame={frame}
      />
      {showVotingPowerHistory && profileKind(drep) !== 'automatic' && (
        <PreviewDRepVotingPowerHistory
          key={`${drepId}-voting-power`}
          credential={drep.view || drepId}
        />
      )}
    </>
  );
}
