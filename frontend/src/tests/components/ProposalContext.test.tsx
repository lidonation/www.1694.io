import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { ProposalContext } from '@/components/votingCenter/ProposalContext';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import fixture from '../../../cypress/fixtures/governance-action-route.json';
import { renderUi } from './ui/helpers';

vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceActionDetail: vi.fn(),
}));

function show(state: 'match' | 'mismatch') {
  const data = governanceActionDetailRecord.parse(fixture.record);
  data.identity.entity = null;
  data.treasury = null;
  Object.assign(data.anchor, {
    state,
    motivation: '### Alignment with Cardano Pillars',
    rationale:
      '### Milestones/Budget breakdown\n\n| Milestones | Duration | Cost |\n| --- | --- | --- |\n| **Total** | 12 weeks | ₳514,445 |',
  });
  vi.mocked(getGovernanceActionDetail).mockResolvedValue({ kind: 'ok', data });
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <ProposalContext
        action={data.id}
        entries={[]}
        expanded
        onExpand={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

test('renders verified Cast Vote proposal headings and budget table as Markdown', async () => {
  show('match');
  expect(await screen.findByText(fixture.record.anchor.abstract)).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Alignment with Cardano Pillars' }),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Milestones/Budget breakdown' }),
  ).toBeVisible();
  const budget = within(screen.getByRole('table'));
  expect(budget.getByRole('columnheader', { name: 'Cost' })).toBeVisible();
  expect(
    budget.getByRole('cell', { name: 'Total' }).querySelector('strong'),
  ).toHaveTextContent('Total');
}, 15000);

test('does not render unverified Cast Vote proposal text', async () => {
  show('mismatch');
  await screen.findByText(/verified proposal text/i);
  expect(
    screen.queryByText(fixture.record.anchor.abstract),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
}, 15000);
