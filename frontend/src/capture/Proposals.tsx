'use client';
import { ProposalGroupCard } from '@/components/proposals/ProposalGroupCard';
import { ProposalToolbar } from '@/components/molecules/ProposalToolbar';
import { ProposalCommentList } from '@/components/proposals/ProposalCommentList';
import { PollResponse } from '@/components/proposals/PollResponse';
import { DecisionCard } from '@/components/proposals/DecisionCard';
import {
  PollResponseError,
  type PollEligibility,
  type PollFailure,
} from '@/lib/pollResponse';
import { ProposalCommentError } from '@/lib/proposalComments';
import type { FundingGroup, FundingCycle } from '@/lib/fundingGroups';
import catalogue from '../../cypress/fixtures/funding-groups.json';
import Cards from '@/app/[locale]/dev/proposal-cards/page.dev';
import Summary from '@/app/[locale]/dev/cycle-summary/page.dev';
import Figures from '@/app/[locale]/dev/cycle-figures/page.dev';
import Mandate from '@/app/[locale]/dev/mandate-action/page.dev';
import Onchain from '@/app/[locale]/dev/proposal-onchain/page.dev';
import Detail from '@/app/[locale]/dev/proposal-detail/page.dev';
const groups = catalogue.groups.map((group) => ({
  ...group,
  cycles: catalogue.cycles.filter((cycle) => cycle.groupSlug === group.slug),
})) as unknown as FundingGroup[];
const eligibility: PollEligibility = {
  canComment: true,
  canRespond: true,
  canChange: false,
  canWithdraw: false,
  reason: null,
  reasonText: null,
  drepId: 'drep_fixture',
  drepName: 'Maoni_日本語',
  votingPowerAda: '42.000001',
  response: null,
  network: 'preview',
  publishedTo: 'GovTool',
  pollId: '2',
};
const comment = {
  id: '1',
  attributes: {
    comment_text: 'Maoni_日本語 — **source text**',
    user_govtool_username: 'ada',
    createdAt: '2026-12-03T19:00:00Z',
    uploads: [],
  },
};
export function ProposalCapture({
  surface = 'frame',
  outcome = 'success',
  operation = 'new',
}: {
  surface?: string;
  outcome?: string;
  operation?: string;
}) {
  const write = async () => {
    if (outcome === 'pending') return new Promise<void>(() => {});
    if (outcome !== 'success')
      throw new PollResponseError(outcome as PollFailure);
  };
  const own = operation !== 'new';
  const e = {
    ...eligibility,
    canRespond: !own,
    canChange: own,
    canWithdraw: own,
    reason: own ? ('already_responded' as const) : null,
    response: own ? { id: '10', vote_result: true } : null,
  };
  let content;
  const views: Record<string, typeof Cards> = {
    cards: Cards,
    summary: Summary,
    figures: Figures,
    mandate: Mandate,
    onchain: Onchain,
    detail: Detail,
  };
  const View = views[surface];
  if (View) content = <View />;
  else if (surface === 'poll')
    content = (
      <PollResponse
        proposal="Maoni_日本語"
        cycle="Round 2026"
        eligibility={e}
        resultHref="#result"
        onPublish={write}
        onChange={write}
        onWithdraw={write}
        onGovtoolSignIn={async () => {}}
        onSignIn={() => {}}
      />
    );
  else if (surface === 'decision')
    content = (
      <div className="space-y-space-5">
        {(['dao-member-vote', 'committee', 'drep-poll'] as const).map(
          (kind) => (
            <DecisionCard
              key={kind}
              group={
                groups.find((group) => group.mechanism?.kind === kind) ?? {
                  name: 'Source group',
                  mechanism: { kind },
                }
              }
              poll={{ status: 'none' }}
            />
          ),
        )}
      </div>
    );
  else if (surface === 'comments')
    content = (
      <ProposalCommentList
        comments={[comment]}
        viewerUsername="ada"
        viewer={{
          username: 'ada',
          network: 'preview',
          canComment: true,
          isDrep: false,
        }}
        upload={async () => {
          throw new Error('No external upload in capture');
        }}
        onPublish={async () => {
          if (outcome !== 'success') throw new ProposalCommentError('failed');
          return comment;
        }}
        onSignIn={async () => {}}
      />
    );
  else
    content = (
      <div className="space-y-space-5">
        <ProposalGroupCard
          group={groups[0]}
          groups={groups}
          cycles={[catalogue.cycles[0] as unknown as FundingCycle]}
          selected={[catalogue.cycles[0].slug]}
          onChange={() => {}}
        />
        <ProposalToolbar
          query={{}}
          write={() => {}}
          externalSearch={{ query: '' }}
        />
      </div>
    );
  return (
    <div
      data-proposal-capture={surface}
      className="bg-surface-page text-text-primary p-space-4 mx-auto max-w-7xl min-w-0"
    >
      {content}
    </div>
  );
}
