'use client';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { CycleProposalCard } from '@/components/molecules/CycleProposalCard';
import { ProposalCardList } from '@/components/budget/ProposalCardList';
import { Button } from '@/components/ui/Button';
import { proposalGridClass } from '@/components/ui/ShapedLoader';
import { updatePreferences } from '@/lib/preferences/store';
import type {
  CycleProposal,
  ProposalCardContext,
  CardPoll,
} from '@/services/requests/getActionsProposals';

const amount = (value: number) => ({
  availability: 'measured' as const,
  value,
  unit: 'ADA' as const,
  source: {
    name: 'Sample chain source',
    url: 'https://example.com',
    readAt: '2026-11-19',
  },
  mark: 'matched',
  note: 'Sample verification data',
});
const base: CycleProposal = {
  id: 'a'.repeat(64) + '#0',
  kind: 'proposal',
  group: 'intersect',
  cycle: 'sample',
  title:
    '₳ Community-maintained open governance tools — an intentionally long proposer title that wraps without obscuring the rest of the record',
  vendor: {
    value: 'Sample contributor',
    source: amount(0).source,
    mark: 'reported',
    note: 'Sample',
  },
  entity: {
    slug: 'cyber-castellum',
    name: 'Cyber Castellum',
    status: 'unclaimed',
    logo: {
      light: '/images/funding-groups/cyber-castellum-0.png',
      dark: '/images/funding-groups/cyber-castellum-0.png',
      icon: null,
      permission: 'Sample',
    },
    tie: { basis: 'public_record', recordedOn: '2026-12-28' },
  },
  requested: amount(1280000),
  awarded: amount(1000000),
  paid: amount(426000),
  status: {
    key: 'sample',
    label: 'Milestone payments in progress',
    mark: 'reported',
    note: 'Sample group step',
  },
  action: {
    network: CONFIGURED_NETWORK,
    id: 'a'.repeat(64) + '#0',
    type: 'TreasuryWithdrawals',
    status: 'enacted',
    shortId: 'aaaaaaaa…#0',
    drepYesShare: 71.4,
  },
  recipientAddress: null,
  distributionTransaction: null,
};
const context: ProposalCardContext = {
  groupName: 'Intersect',
  cycleLabel: 'Sample Round 1',
  cycleState: 'open',
  mechanism: 'drep-poll',
  hasAwardReports: false,
  programmeRecord: null,
};
const poll: CardPoll = {
  state: 'live',
  yesShare: '81.25',
  noShare: '12.5',
  responses: 28,
  ownResponse: 'yes',
};
const award: CycleProposal = {
  ...base,
  id: 'sample-award',
  group: 'cardano-builder-dao',
  kind: 'award',
  title: 'Sample award recipient',
  vendor: null,
  action: null,
  recipientAddress: 'addr1' + 'x'.repeat(90),
  distributionTransaction: 'b'.repeat(64),
  distributionDate: '2025-09-29',
  awarded: amount(277066.8),
  paid: amount(277066.8),
};
export default function ProposalCardsVerification() {
  return (
    <div className="space-y-space-6 p-space-4">
      <h1 className="type-title-lg">
        Proposal card verification — sample data, not live records
      </h1>
      <div className="gap-space-3 flex flex-wrap">
        {(['1694', 'govtool', 'adastat'] as const).map((view) => (
          <Button
            key={view}
            onClick={() => updatePreferences({ governanceActionView: view })}
          >
            {view}
          </Button>
        ))}
      </div>
      {(['light', 'dark'] as const).map((theme) => (
        <section
          key={theme}
          data-card-theme={theme}
          data-theme={theme}
          className="bg-surface-page text-text-primary p-space-4 space-y-space-5"
        >
          <h2 className="type-title-md">{theme}</h2>
          <div className={proposalGridClass}>
            <CycleProposalCard proposal={base} context={context} poll={poll} />
            <CycleProposalCard
              proposal={{
                ...base,
                id: '124',
                action: null,
                title: 'An off-chain proposal',
              }}
              context={{ ...context, cycleState: 'closed' }}
              poll={{ ...poll, state: 'pending' }}
            />
            <CycleProposalCard
              proposal={{
                ...base,
                group: 'amaru',
                id: 'amaru',
                title: 'Amaru contributor budget',
                paid: {
                  availability: 'not published',
                  reason: 'No payments published',
                },
              }}
              context={{
                ...context,
                groupName: 'Amaru',
                mechanism: 'committee',
              }}
              poll={poll}
            />
            <CycleProposalCard
              proposal={{
                ...base,
                id: 'not-ratified',
                awarded: amount(0),
                title: 'Not ratified proposal',
                action: { ...base.action!, status: 'Not ratified' },
              }}
              context={context}
            />
            <CycleProposalCard
              proposal={award}
              context={{
                ...context,
                groupName: 'Cardano Builder DAO',
                mechanism: 'dao-member-vote',
              }}
            />
            <CycleProposalCard
              proposal={{
                ...award,
                id: 'reported-award',
                title: 'An award with a group report',
                recipientName: 'Sample recipient',
                reportedFigures: {
                  awarded: {
                    ...amount(277067.8),
                    availability: 'reported',
                    source: { ...amount(0).source, name: 'DAO own report' },
                  },
                },
              }}
              context={{
                ...context,
                groupName: 'Cardano Builder DAO',
                mechanism: 'dao-member-vote',
                hasAwardReports: true,
              }}
            />
          </div>
          <ProposalCardList
            proposals={[]}
            context={{
              ...context,
              groupName: 'AlphaGrowth',
              mechanism: 'operating-group',
              programmeRecord: {
                label: 'Cardano PRIME',
                url: 'https://alphagrowth.io/cardano-prime/',
              },
            }}
          />
        </section>
      ))}
    </div>
  );
}
