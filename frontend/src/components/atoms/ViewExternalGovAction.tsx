'use client';
import { GovernanceLinks } from '@/components/ui/ExternalLink';

export const ViewExternalGovAction = ({
  actionId,
  txHash,
  txIndex = 0,
  minimal = false,
}: {
  actionId: string;
  txHash?: string;
  govActionHash?: string;
  txIndex?: number;
  minimal?: boolean;
}) => (
  <div
    className={`flex flex-wrap gap-2 ${minimal ? 'items-center' : 'flex-col'}`}
  >
    <GovernanceLinks
      id={{ id: actionId || txHash || '', txHash, index: txIndex }}
    />
  </div>
);
