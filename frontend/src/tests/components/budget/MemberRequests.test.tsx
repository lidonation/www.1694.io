import { screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { MemberRequestDetails } from '@/components/budget/MemberRequest';
import { CycleProposalCard } from '@/components/molecules/CycleProposalCard';
import { cycleProposalListSchema } from '@/lib/cycleProposalList';
import type { MemberRequest } from '@/lib/memberRequest';
import type { ProposalCardContext } from '@/services/requests/getActionsProposals';
import { renderUi, expectNoAxeViolations } from '../ui/helpers';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/cardano-governance-proposals',
}));

const source = {
  name: 'Member vote on Clarity',
  url: 'https://www.clarity.vote/vote',
  readAt: '2026-12-28',
};
const paid: MemberRequest = {
  summary: 'Continue its treasury tools.',
  usd: 150000,
  payoutPriceUsd: 0.21152,
  votes: { yes: 29, no: 3, abstain: 6 },
  outcome: 'paid',
  links: [
    { kind: 'vote', url: source.url },
    { kind: 'application', url: 'https://example.test/application' },
  ],
  kpis: [
    { label: 'DAOs created', unit: 'count', start: 14, target: 20, latest: 15 },
    {
      label: 'Value locked',
      unit: 'usd',
      start: 332811,
      target: 3000000,
      latest: null,
    },
  ],
  source,
  kpiSource: { ...source, name: 'KPI dashboard' },
};
const figure = (value: number) => ({
  availability: 'measured' as const,
  value,
  unit: 'ADA' as const,
  source,
  mark: 'verified' as const,
  note: 'Paid on chain.',
});
const card = (memberRequest: MemberRequest) => {
  const award = memberRequest.outcome === 'paid';
  const proposal = cycleProposalListSchema.shape.data.element.parse({
    id: 'cbdao-r2-clarity',
    kind: award ? 'award' : 'proposal',
    memberRequest,
    title: 'Clarity: treasury tools',
    group: 'cardano-builder-dao',
    cycle: 'round-2',
    vendor: { value: 'Clarity', source, mark: 'reported', note: 'Named.' },
    requested: figure(709153),
    awarded: figure(award ? 709153 : 0),
    paid: figure(award ? 709153 : 0),
    status: {
      key: 'distribution',
      label: 'Funding Distribution',
      mark: 'verified',
      note: 'Paid.',
    },
    action: null,
    recipientAddress: award ? 'addr1q8fpc7yrr4390xtepn5az58s3p353kqvupn' : null,
    recipientName: award ? 'Clarity' : null,
    distributionTransaction: award ? 'a'.repeat(64) : null,
    distributionDate: award ? '2026-03-18' : null,
  });
  const context: ProposalCardContext = {
    groupName: 'Cardano Builder DAO',
    cycleLabel: 'Round 2',
    cycleState: 'closed',
    mechanism: 'dao-member-vote',
    hasAwardReports: false,
    programmeRecord: null,
  };
  return renderUi(<CycleProposalCard proposal={proposal} context={context} />);
};

test('a paid request shows who asked, the dollars, the vote and the ada paid', async () => {
  const { container } = card(paid);
  const article = within(screen.getByRole('article'));
  expect(article.getByText('Funded')).toBeVisible();
  expect(article.getAllByText(/Clarity/).length).toBe(2);
  expect(article.getByText('$150,000')).toBeVisible();
  expect(article.getByText('29 yes · 3 no · 6 abstain')).toBeVisible();
  expect(article.getAllByText(/709,153/)[0]).toBeVisible();
  await expectNoAxeViolations(container);
});

test('a request that passed without money left says so and shows no ada', () => {
  card({ ...paid, outcome: 'no-funds-left' });
  const article = within(screen.getByRole('article'));
  expect(article.getByText('Passed, no money left')).toBeVisible();
  expect(article.queryByText(/709,153/)).toBeNull();
});

test('the page explains the request, its vote, its price and its targets', async () => {
  const { container } = renderUi(<MemberRequestDetails request={paid} />);
  expect(screen.getByText('Continue its treasury tools.')).toBeVisible();
  expect(screen.getByText(/\$0\.21152/)).toBeVisible();
  expect(screen.getByRole('link', { name: /Application/ })).toHaveAttribute(
    'href',
    'https://example.test/application',
  );
  const row = within(screen.getByRole('row', { name: /Value locked/ }));
  expect(row.getByText('$3,000,000')).toBeVisible();
  expect(row.getByText('Not published')).toBeVisible();
  await expectNoAxeViolations(container);
});

test('the page gives the reason a request was not paid', () => {
  renderUi(
    <MemberRequestDetails request={{ ...paid, outcome: 'no-funds-left' }} />,
  );
  expect(screen.getByText(/had used up the round’s money/)).toBeVisible();
});
