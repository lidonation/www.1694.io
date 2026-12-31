import { screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { CycleProposalCard } from '@/components/molecules/CycleProposalCard';
import { MboDetail } from '@/components/mbos/MboDetail';
import { ProposalPage } from '@/components/proposals/ProposalPage';
import { cycleProposalListSchema } from '@/lib/cycleProposalList';
import { proposalFundingGroupsSchema } from '@/lib/fundingGroups';
import { mboGroupDetailSchema } from '@/lib/mboGroupDetail';
import { mboGroupsSchema } from '@/lib/mboGroups';
import { mboGroupSubject } from '@/lib/mboStructuredData';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { run } from '../agentTools/runRecorded';
import { renderUi } from '../components/ui/helpers';
// What the API answers for the stored group (#935), with one row of its list.
import recorded from './mirWithdrawalsResponses.json';

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/en/cardano-mbos-groups/mir-withdrawals',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/mbos/MboCycleFigures', () => ({
  MboCycleFigures: () => null,
  MboCycleSources: () => null,
}));
vi.mock('@/components/mbos/MboTreasuryContracts', () => ({
  MboTreasuryContracts: () => null,
}));

const { directory, detail, list, record, summaries } = recorded;
const [entry] = directory.entries;

describe('MIR withdrawals in the pages that exist', () => {
  test('the proposals menu offers the group, and refuses a damaged one', () => {
    expect(proposalFundingGroupsSchema.parse(directory)).toMatchObject([
      { slug: 'mir-withdrawals', defaultCycle: '2024' },
    ]);
    for (const change of [
      { cycles: [] },
      { mechanism: { ...entry.mechanism, kind: 'committee' } },
      { fundingModelReason: null },
      { cycles: [{ ...entry.cycles[0], round: 'vote' }] },
    ])
      expect(
        proposalFundingGroupsSchema.safeParse([{ ...entry, ...change }])
          .success,
      ).toBe(false);
  });

  test('its group page has no link to an official site', () => {
    const groups = mboGroupsSchema.parse(directory);
    const parsed = mboGroupDetailSchema.parse(detail);
    renderUi(<MboDetail detail={parsed} groups={groups} />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'MIR withdrawals' }),
    ).toBeVisible();
    expect(screen.queryByText('Official website')).toBeNull();
    expect(mboGroupSubject(parsed.identity).url).toBeUndefined();
  });

  test('its card says that the figures do not apply, not that they are missing', () => {
    const { data, cardContext } = cycleProposalListSchema.parse(list);
    renderUi(<CycleProposalCard proposal={data[0]} context={cardContext!} />);
    expect(screen.getAllByText('Not applicable').length).toBeGreaterThan(0);
    expect(screen.queryByText('Not published')).toBeNull();
    expect(screen.queryByText('Not imported')).toBeNull();
  });

  test('its record can be read', () => {
    expect(detailFromEnvelope({ source: 'record', record })).toMatchObject({
      record: {
        title: 'Transfer, epoch 374',
        requested: { availability: 'not applicable' },
      },
    });
  });

  test('its page claims no lump sum, vendor, vote or missing figure', () => {
    const value = detailFromEnvelope({ source: 'record', record })!;
    const { container } = renderUi(
      <ProposalPage
        id={record.id}
        result={{ status: 'found', value }}
        onRetry={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Transfer, epoch 374' }),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Funding steps' }),
    ).toBeVisible();
    expect(container).not.toHaveTextContent(
      /lump sum|not published|not imported|Governance outcome|Returned to treasury|Catalyst record|This proposal/i,
    );
  });

  test('agent tools read the group and its list', async () => {
    const answers = {
      'funding-groups': directory,
      'funding-groups/mir-withdrawals': detail,
      'funding-groups/mir-withdrawals/cycles/2024/summary': summaries['2024'],
      'actions-proposals': list,
      'actions-proposals/freshness': {
        basis: 'manual-cycle-flag',
        readAt: '2026-12-31',
        final: true,
      },
    };
    const group = { group: 'mir-withdrawals' };
    const described = await run('get_funding_group', group, answers);
    expect(described.outcome).toMatchObject({
      status: 'ok',
      result: {
        ...group,
        kind: 'Historical record',
        decidedBy: 'genesis-keys',
        round: {
          round: '2024',
          type: 'record',
          figures: { withdrawnAda: '154280000', withdrawals: 2 },
        },
      },
    });
    const reserves = await run(
      'get_funding_group',
      { ...group, round: 'reserves' },
      {
        ...answers,
        'funding-groups/mir-withdrawals': {
          ...detail,
          process: { ...detail.process, selectedCycle: 'reserves' },
        },
        'funding-groups/mir-withdrawals/cycles/reserves/summary':
          summaries.reserves,
      },
    );
    // The reserves are not the treasury, so the figure has another name.
    expect(reserves.outcome).toMatchObject({
      result: {
        round: {
          figures: { paidFromReservesAda: '913000590.686688', withdrawals: 4 },
        },
      },
    });
    expect(JSON.stringify(described.outcome)).not.toContain('website');
    const listed = await run('list_budget_proposals', group, answers);
    expect(listed.outcome).toMatchObject({
      status: 'ok',
      result: { total: 1 },
    });
    const refused = await run(
      'list_budget_proposals',
      { group: 'nope' },
      {
        ...answers,
        'actions-proposals': { ...list, corrections: { group: 'nope' } },
      },
    );
    expect(refused.outcome).toMatchObject({
      error: { message: 'No such group. Known: mir-withdrawals.' },
    });
  });
});
