'use client';
import { useEffect } from 'react';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { GovernanceReferenceCompact } from '@/components/governance/GovernanceReferenceCompact';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import { VotingCenterCard } from '@/components/governance/VotingCenterCta';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { AddVoteRationale } from '@/components/dreps/votes/AddVoteRationale';
import { ImpactVoteCard } from '@/components/voters/ImpactVoteCard';
import { openPreferences } from '@/components/preferences/dialogState';
import { externalConfig } from '@/lib/external/config';
import type { GovernanceReference } from '@/lib/governanceReference.types';
import type { BodyTally } from '../../types/governance-tally';
import type { GovernanceTallyRowsProps } from '@/components/governance/governanceTally.types';
import { OwnershipGallery } from '@/app/[locale]/dev/ownership/OwnershipGallery';
import DelegationGallery from '@/app/[locale]/dev/delegation/page.dev';
import TalliesPage from '@/app/[locale]/dev/tallies/page.dev';

const drepId = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const txHash = 'ab'.repeat(32);
const base: GovernanceReference = {
  id: `gov_action1${'q'.repeat(52)}`,
  link: { txHash, id: txHash, index: 0 },
  found: true,
  vote: 'yes',
  type: 'info_action',
  status: 'voting_open',
  openUntilEpoch: 600,
  title: 'Community governance funding',
  votedAt: '2026-11-01T10:00:00Z',
  votedEpoch: 590,
  voteTxHash: txHash,
  rationale: null,
};
const rationale = {
  url: 'https://example.org/rationale.json',
  hash: 'fixture',
};
const metadata = {
  body: {
    comment:
      'A public rationale for this governance action.\n\n| Budget | Amount |\n| --- | --- |\n| Infrastructure | 100 ADA |',
  },
};
export function CaptureScenarios({ scenario }: { scenario: string }) {
  useEffect(() => {
    if (!scenario.startsWith('preferences-')) return;
    const previous = externalConfig.internalPageAvailable;
    externalConfig.internalPageAvailable = scenario === 'preferences-available';
    openPreferences(document.body, false);
    return () => {
      externalConfig.internalPageAvailable = previous;
    };
  }, [scenario]);
  let content;
  if (scenario === 'ownership') content = <OwnershipGallery />;
  else if (scenario === 'delegation') content = <DelegationGallery />;
  else if (scenario.startsWith('preferences-')) content = null;
  else if (scenario === 'reference-labels') {
    const types = [
      'treasury_withdrawals',
      'parameter_change',
      'hard_fork_initiation',
      'new_committee',
      'new_constitution',
      'no_confidence',
      'info_action',
      'unknown',
    ] as const;
    const statuses = [
      'voting_open',
      'ratified',
      'enacted',
      'expired',
      'dropped',
      'unknown',
      'voting_open',
      'voting_open',
    ] as const;
    const votes = [
      'yes',
      'no',
      'abstain',
      'countedAbstain',
      'yes',
      'yes',
      'yes',
      'yes',
    ] as const;
    content = types.map((type, i) => (
      <GovernanceReferenceCard
        key={type}
        reference={{
          ...base,
          id: `${base.id}-${i}`,
          type,
          status: statuses[i],
          vote: votes[i],
          openUntilEpoch: i === 7 ? null : 600,
        }}
      />
    ));
  } else if (scenario === 'reference-absent') {
    content = (
      <>
        {(['expired', 'voting_open', 'unknown'] as const).map((status) => (
          <GovernanceReferenceCard
            key={status}
            reference={{
              ...base,
              id: `${base.id}-${status}`,
              vote: 'notVoted',
              status,
            }}
          />
        ))}
        <GovernanceReferenceCard
          reference={{ ...base, title: null, votedAt: null }}
        />
        <GovernanceReferenceCard
          reference={{
            ...base,
            id: `${base.id}-missing`,
            found: false,
            title: null,
          }}
        />
      </>
    );
  } else if (scenario === 'reference-rationale') {
    const reference = { ...base, rationale };
    content = (
      <>
        <GovernanceReferenceCard
          reference={reference}
          initialRationale={metadata}
          actions={<AddVoteRationale reference={reference} drepId={drepId} />}
        />
        <GovernanceReferenceCompact
          reference={reference}
          drepId={drepId}
          linkContext="Timeline governance vote"
        />
        <VotingCenterCard
          actionId={canonicalGovernanceActionId(txHash)!}
          actionType="info"
          bodies={['drep', 'spo', 'committee']}
          role="drep"
        />
        <VotingCenterCard
          actionId={canonicalGovernanceActionId(txHash)!}
          actionType="info"
          bodies={['drep', 'spo', 'committee']}
          role="drep"
          vote="no"
        />
        <VotingCenterCard
          actionId={canonicalGovernanceActionId(txHash)!}
          actionType="treasury-withdrawal"
          bodies={['drep', 'committee']}
          role="spo"
        />
        <ImpactVoteCard
          action={{
            governance_type: 'info_action',
            url: null,
            epoch_no: 590,
            vote_tx_hash: txHash,
            drep_id: drepId,
            enacted_epoch: null,
            ratified_epoch: null,
            dropped_epoch: null,
            expired_epoch: null,
            description: { tag: 'InfoAction' },
            row_kind: 'cast',
            voter: drepId,
            counted_epoch: null,
            delegation_period: null,
            proposal: {
              title: 'Community governance funding',
              abstract: null,
              rationale: null,
              type: 'info_action',
              txHash,
            },
            view: drepId,
            drep_name: 'Ada Lovelace',
            vote: 'Yes',
            gov_action_proposal_id: txHash,
            gov_action_proposal_index: 0,
            proposal_tx_hash: txHash,
            metadata: { body: { title: 'Community governance funding' } },
            type: 'info_action',
            time_voted: '2026-11-01T10:00:00Z',
            expiration_epoch: 600,
          }}
        />
      </>
    );
  } else if (
    scenario === 'reference-loading' ||
    scenario === 'reference-failed'
  ) {
    content = <GovernanceReferenceCard reference={{ ...base, rationale }} />;
  } else if (scenario === 'reference-tallies') {
    const unavailable: BodyTally = {
      body: 'spo',
      yes: 0,
      no: 0,
      abstain: 0,
      yesStakeLovelace: null,
      noStakeLovelace: null,
      abstainStakeLovelace: null,
      yesPercentage: null,
      noPercentage: null,
      explicitNoPercentage: null,
      threshold: null,
      membersSeated: null,
      seatedYes: null,
      seatedNo: null,
      seatedAbstain: null,
      seatedNotVoted: null,
      availability: [],
    };
    const tally: GovernanceTallyRowsProps['tally'] = {
      votingBodies: ['spo'],
      tallies: [unavailable],
      tallyState: 'open',
      bootstrapPhase: false,
    };
    content = (
      <>
        <GovernanceTallyRows tally={tally} onRetry={() => {}} />
        <GovernanceTallyRows tally={tally} onRetry={() => {}} checking />
        <TalliesPage />
      </>
    );
  } else throw new Error('Unknown Weblate fixture scenario');
  return (
    <section
      className="gap-space-5 py-space-5 flex min-w-0 flex-col"
      data-weblate-scenario={scenario}
    >
      <h1 className="type-title-lg">Running component fixture: {scenario}</h1>
      {content}
    </section>
  );
}
