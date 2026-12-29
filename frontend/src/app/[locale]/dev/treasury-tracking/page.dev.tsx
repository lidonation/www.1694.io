'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ActionTreasury } from '@/components/governance/GovernanceActionFunding';
import { ProposalOnchain } from '@/components/budget/ProposalOnchain';
import { GroupTreasuryContracts } from '@/components/budget/TreasuryContracts';
import { EntityFundsFigures } from '@/components/entities/EntityFunds';
import { groupContractsSchema, linkedContract } from '@/lib/treasuryTracking';
import { actionCards } from '@/services/requests/governanceActionCards.contract';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { onchainEnvelope } from '@/dev/fixtures/proposalOnchain';
import {
  trackedDistributions,
  trackedProposal,
  trackedTreasury,
  type TrackedState,
} from '@/dev/fixtures/treasuryTracking';

import recorded from '@/dev/fixtures/treasuryContracts.json';

const onChain = { kind: 'on chain', readAt: '2026-12-27' } as const;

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
      {(['intersect', 'amaru'] as const).map((group) => (
        <section
          key={group}
          aria-label={group}
          data-card={group}
          className="gap-space-4 flex min-w-0 flex-col"
        >
          <GroupTreasuryContracts
            data={groupContractsSchema.parse(recorded[group])}
          />
        </section>
      ))}
      <div data-card="entity" className="gap-space-4 flex min-w-0 flex-col">
        <EntityFundsFigures
          entity={{ name: 'Sample', slug: 'sample', status: 'claimed' }}
          funds={{
            kind: 'figures',
            awarded: {
              kind: 'amount',
              amount: '8436929500000',
              source: onChain,
            },
            distributed: {
              kind: 'amount',
              amount: '936929500000',
              source: onChain,
              tokens: [{ ticker: 'USDCx', amount: '3092813.13' }],
              countedOnce: 1,
            },
            returned: { kind: 'zero', amount: '0', source: onChain },
            sharedProjects: [
              {
                id: 'sample',
                title: 'A project that two entities share',
                url: 'https://treasury.sundae.fi/budgets/sample/project/sample',
                paid: [{ ticker: 'ADA', amount: '1000.5' }],
                readAt: '2026-12-27',
              },
            ],
            contracts: [linkedContract.parse(recorded.blinkLabs)],
          }}
        />
      </div>
      {([undefined, true] as const).map((onlyUsdm) => (
        <div key={String(onlyUsdm)} data-card="usdm">
          <EntityFundsFigures
            entity={{ name: 'Sample', slug: 'sample', status: 'claimed' }}
            awards={{
              totals: [
                ...(onlyUsdm ? [] : [{ ticker: 'ADA', amount: '8436929.5' }]),
                { ticker: 'USDM', amount: '791390.75' },
              ],
              missing: ['shared'],
            }}
            funds={{
              kind: 'figures',
              awarded: {
                kind: 'amount',
                amount: '8436929500000',
                source: onChain,
              },
              distributed: { kind: 'not published' },
              returned: { kind: 'zero', amount: '0', source: onChain },
              paidInUsdm: {
                kind: 'amount',
                currency: 'USDM',
                amount: '791390.75',
                source: {
                  kind: 'reported',
                  reports: [
                    'Amaru treasury journal 2025',
                    'Payment record in the transaction',
                  ].map((name) => ({
                    name,
                    url: 'https://github.com/pragma-org/amaru-treasury',
                    readAt: '2026-12-28',
                  })),
                  readAt: '2026-12-28',
                },
                excludesShared: 1,
              },
              onlyUsdm,
            }}
          />
        </div>
      ))}
    </div>
  );
}
