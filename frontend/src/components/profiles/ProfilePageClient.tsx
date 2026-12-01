'use client';

import { useContext } from 'react';
import DynamicDRepProfileCard from '@/components/atoms/DynamicDRepProfileCard';
import { ProfileOverviewContext } from '@/components/dreps/profile/ProfileFrame';

export function ProfilePageClient() {
  const overview = useContext(ProfileOverviewContext);
  if (!overview) return null;
  const { drep, drepId, frame } = overview;
  return (
    <DynamicDRepProfileCard
      key={drepId}
      drep={drep}
      voterId={drepId}
      frame={frame}
    />
  );
}
