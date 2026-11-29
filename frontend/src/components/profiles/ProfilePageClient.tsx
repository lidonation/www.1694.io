'use client';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import DynamicDRepProfileCard from '@/components/atoms/DynamicDRepProfileCard';
import { ProfileChainLoading } from './DRepProfile';
import type { SingleDRep } from '../../../types/api';

export function ProfilePageClient({
  drepId,
  initialDRep,
}: {
  drepId: string;
  initialDRep?: SingleDRep;
}) {
  const { dRep, isDRepLoading } = useGetSingleDRepQuery(drepId, initialDRep);
  if (!dRep) return <ProfileChainLoading />;
  return (
    <DynamicDRepProfileCard
      drep={dRep}
      voterId={drepId}
      loading={isDRepLoading}
    />
  );
}
