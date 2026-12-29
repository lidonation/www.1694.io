import React from 'react';
import type { LifecycleStatus } from '@/lib/governanceThresholds';
import GovernanceLifecycleBadge from './GovernanceLifecycleBadge';

interface GovernanceMetaRowProps {
  status: LifecycleStatus;
  expirationEpoch: number | null;
  govActionLifetime: number | null;
}

const GovernanceMetaRow = ({
  status,
  expirationEpoch,
  govActionLifetime,
}: GovernanceMetaRowProps) => {
  return (
    <div className="gap-x-space-3 gap-y-space-1 pt-space-1 flex flex-wrap items-center text-[10px] text-gray-500">
      <GovernanceLifecycleBadge status={status} />

      {govActionLifetime !== null && (
        <span>
          Active{' '}
          <span className="font-semibold text-gray-600">
            {govActionLifetime}
          </span>{' '}
          epochs
        </span>
      )}

      {expirationEpoch !== null && (
        <span>
          Expires Ep.{' '}
          <span className="font-semibold text-gray-700">{expirationEpoch}</span>
        </span>
      )}
    </div>
  );
};

export default GovernanceMetaRow;
