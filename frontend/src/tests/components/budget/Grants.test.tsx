import { screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { GrantProposalCard } from '@/components/budget/GrantProposalCard';
import { GrantDetails, GrantStatus } from '@/components/budget/GrantDetails';
import { TrackRecordCard } from '@/components/budget/TrackRecordCard';
import { ProposalCardList } from '@/components/budget/ProposalCardList';
import { cycleProposalListSchema } from '@/lib/cycleProposalList';
import type { CycleProposal } from '@/services/requests/getActionsProposals';
import type { Grant, TrackRecord } from '@/lib/grantRecord';
import { renderUi, expectNoAxeViolations } from '../ui/helpers';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/cardano-governance-proposals',
}));

const source = {
  name: 'Intersect GitBook',
  url: 'https://intersect.gitbook.io/intersect-community-grants',
  readAt: '2026-12-20',
};
const grant: Grant = {
  committee: 'Intersect (CDH grants)',
  programme: '2024 Intersect community grants',
  cohort: 'Cohort 2',
  grantee: 'LidoNation',
  deliverable: 'Establish the first version of the DRep Campaign Platform',
  scope: 'A platform for DReps to campaign.',
  status: { text: 'Complete', state: 'complete' },
  milestones: [
    {
      id: 'm1',
      label: 'Milestone 1',
      state: 'delivered',
      evidence: ['https://drive.google.com/file/d/1/view'],
    },
    { id: 'm2', label: 'Milestone 2', state: 'pending', evidence: [] },
  ],
  closeOutReport: 'https://docs.google.com/document/d/close-out',
  call: {
    title: 'DRep campaign platform',
    url: 'https://docs.intersectmbo.org/call',
  },
  page: 'https://intersect.gitbook.io/intersect-community-grants/cohort-2/drep-campaign-platform',
  fundedFrom: 'Cardano Development Holdings 2024 grants budget',
  source,
};
const notPublished = {
  availability: 'not published' as const,
  reason: 'The source does not state this figure.',
};
const row = (overrides: Partial<CycleProposal> = {}): CycleProposal =>
  cycleProposalListSchema.shape.data.element.parse({
    id: 'intersect-grants-2024-lidonation',
    kind: 'grant',
    grant,
    title: 'DRep Campaign Platform',
    group: 'intersect',
    cycle: 'intersect-grants-2024',
    vendor: { value: 'LidoNation', source, mark: 'reported', note: 'Grantee.' },
    requested: notPublished,
    awarded: {
      availability: 'reported',
      value: 130000,
      unit: 'ADA',
      source,
      mark: 'reported',
      note: 'Grant value as published.',
    },
    paid: notPublished,
    status: {
      key: 'complete',
      label: 'Complete',
      mark: 'reported',
      note: 'As published.',
    },
    action: null,
    recipientAddress: null,
    distributionTransaction: null,
    poll: null,
    ...overrides,
  });
const context = {
  groupName: 'Intersect',
  cycleLabel: '2024 Intersect community grants',
  cycleState: 'closed' as const,
  mechanism: 'drep-poll' as const,
  hasAwardReports: false,
  programmeRecord: null,
};
const track: TrackRecord = {
  basis: 'committee',
  evidence: 'The proposing committee administered this grant round.',
  recordedOn: '2026-12-20',
  grants: 8,
  awarded: { availability: 'measured', value: 382400 },
  unpublishedAmounts: 1,
  milestones: { delivered: 9, total: 16 },
  rounds: [
    {
      group: 'intersect',
      cycle: 'product-research-2026',
      label: '2026 Product Committee research grants',
    },
  ],
  items: [],
};

test('a grant card is tagged as a committee grant with its milestone progress', async () => {
  const { container } = renderUi(<GrantProposalCard proposal={row()} />);
  const card = screen.getByRole('article', { name: 'DRep Campaign Platform' });
  expect(within(card).getByText('Committee grant')).toBeInTheDocument();
  expect(within(card).getByText(/LidoNation/)).toBeInTheDocument();
  expect(
    within(card).getByText(/1 of 2 milestones delivered/),
  ).toBeInTheDocument();
  expect(within(card).getAllByText(/130,000/).length).toBeGreaterThan(0);
  await expectNoAxeViolations(container);
});

test('a missing grant amount reads as not published, never zero', () => {
  renderUi(<GrantProposalCard proposal={row({ awarded: notPublished })} />);
  expect(screen.getAllByText(/not published/i).length).toBeGreaterThan(0);
  expect(screen.queryByText(/₳\s?0\b/)).not.toBeInTheDocument();
});

test('the card list renders grant rows as grant cards', () => {
  renderUi(
    <ProposalCardList
      proposals={[row()]}
      context={context}
      renderCard={() => <p>poll card</p>}
    />,
  );
  expect(screen.getByText('Committee grant')).toBeInTheDocument();
  expect(screen.queryByText('poll card')).not.toBeInTheDocument();
});

test('an operating group with grants lists them instead of saying it published none', () => {
  renderUi(
    <ProposalCardList
      proposals={[row(), row({ id: 'second-grant', title: 'Second grant' })]}
      context={{
        ...context,
        groupName: 'AlphaGrowth',
        mechanism: 'operating-group',
      }}
    />,
  );
  expect(screen.getAllByRole('article')).toHaveLength(2);
  expect(screen.getByRole('heading', { name: 'Second grant' })).toBeVisible();
  expect(screen.queryByText(/has published no awards/)).toBeNull();
});

test('grant details list milestone evidence, the call and the close-out report', async () => {
  const { container } = renderUi(<GrantDetails grant={grant} />);
  const milestones = screen.getByRole('list', { name: 'Milestones' });
  expect(within(milestones).getAllByRole('listitem')).toHaveLength(2);
  expect(
    within(milestones).getByRole('link', { name: /Milestone 1 evidence 1/ }),
  ).toHaveAttribute('href', 'https://drive.google.com/file/d/1/view');
  expect(
    screen.getByRole('link', { name: /Close-out report/ }),
  ).toHaveAttribute('href', grant.closeOutReport);
  expect(
    screen.getByRole('link', { name: /DRep campaign platform/ }),
  ).toBeInTheDocument();
  await expectNoAxeViolations(container);
});

test('the grant status panel shows state and delivered milestones, not a poll', () => {
  renderUi(<GrantStatus grant={grant} />);
  expect(screen.getByText('Complete')).toBeInTheDocument();
  expect(screen.getByText(/1 of 2 milestones delivered/)).toBeInTheDocument();
  expect(screen.queryByText(/poll/i)).not.toBeInTheDocument();
});

test('a track record summarises the previous round and links to it', async () => {
  const { container } = renderUi(<TrackRecordCard trackRecord={track} />);
  const card = screen.getByRole('region', { name: 'Previous round' });
  expect(within(card).getByText(/8 grants/)).toBeInTheDocument();
  expect(within(card).getAllByText(/382,400/).length).toBeGreaterThan(0);
  expect(within(card).getByText(/1 amount not published/)).toBeInTheDocument();
  expect(
    within(card).getByText(/9 of 16 milestones delivered/),
  ).toBeInTheDocument();
  expect(
    within(card).getByRole('link', {
      name: /2026 Product Committee research grants/,
    }),
  ).toHaveAttribute(
    'href',
    expect.stringContaining('cycle=product-research-2026'),
  );
  await expectNoAxeViolations(container);
});

test('a grantee track record is titled as a track record', () => {
  renderUi(<TrackRecordCard trackRecord={{ ...track, basis: 'grantee' }} />);
  expect(
    screen.getByRole('region', { name: 'Track record' }),
  ).toBeInTheDocument();
});

test('a track record item links to its grant in its own group and cycle', () => {
  renderUi(
    <TrackRecordCard
      trackRecord={{
        ...track,
        items: [
          {
            id: 'pr-2026-01',
            title: 'Wallet usability study',
            grantee: 'MLabs',
            group: 'intersect',
            cycle: 'product-research-2026',
            awarded: { availability: 'not published' },
            state: 'in-progress',
            milestones: { delivered: 1, total: 3 },
          },
        ],
      }}
    />,
  );
  const href = screen
    .getByRole('link', { name: 'Wallet usability study' })
    .getAttribute('href');
  expect(href).toContain('/pr-2026-01?');
  expect(href).toContain('group=intersect');
  expect(href).toContain('cycle=product-research-2026');
});
