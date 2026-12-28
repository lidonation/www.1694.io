'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ActionTreasury } from '@/components/governance/GovernanceActionFunding';
import { ProposalOnchain } from '@/components/budget/ProposalOnchain';
import { actionCards } from '@/services/requests/governanceActionCards.contract';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { onchainEnvelope } from '@/dev/fixtures/proposalOnchain';
import {
  trackedDistributions,
  trackedProposal,
  trackedTreasury,
  type TrackedState,
} from '@/dev/fixtures/treasuryTracking';

export default function TreasuryTrackingFixture() {
  const [state, setState] = useState<TrackedState>('ada');
  const envelope = onchainEnvelope();
  const record = detailFromEnvelope({
    ...envelope,
    record: { ...envelope.record, ...trackedProposal(state) },
  })!.record;
  return (
    <div className="gap-space-5 p-space-4 flex min-w-0 flex-col">
      <p className="type-caption">Recorded figures · development fixture</p>
      <div className="gap-space-2 flex flex-wrap">
        {(Object.keys(trackedDistributions) as TrackedState[]).map((name) => (
          <Button key={name} onClick={() => setState(name)}>
            {name}
          </Button>
        ))}
      </div>
      <div className="gap-space-5 grid min-w-0 items-start lg:grid-cols-2">
        <div data-card="action" key={`action-${state}`} className="min-w-0">
          <ActionTreasury
            treasury={actionCards.shape.treasury.parse(trackedTreasury(state))}
            status="enacted"
            groupName="Intersect"
          />
        </div>
        <div
          data-card="proposal"
          key={`proposal-${state}`}
          className="gap-space-5 flex min-w-0 flex-col"
        >
          {record && <ProposalOnchain record={record} />}
        </div>
      </div>
    </div>
  );
}
