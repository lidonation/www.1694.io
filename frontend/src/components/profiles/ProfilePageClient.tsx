'use client';

import { useContext } from 'react';
import DynamicDRepProfileCard from '@/components/atoms/DynamicDRepProfileCard';
import { ProfileOverviewContext } from '@/components/dreps/profile/ProfileFrame';
import { EntityLinkBlock } from '@/components/entities/EntityLinkBlock';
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
      {drep.entity && (
        <EntityLinkBlock
          key={`${drepId}-entity`}
          to="entity"
          headingLevel={2}
          name={drep.entity.name}
          slug={drep.entity.slug}
        />
      )}
      {showVotingPowerHistory && profileKind(drep) !== 'automatic' && (
        <PreviewDRepVotingPowerHistory
          key={`${drepId}-voting-power`}
          credential={drep.view || drepId}
        />
      )}
    </>
  );
}
