import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import ProposalsPage from '@/app/[locale]/cardano-governance-proposals/content';
import { CycleSummaryCards } from '@/components/budget/CycleSummary';
import { ProposalCardList } from '@/components/budget/ProposalCardList';
import { MboDetail } from '@/components/mbos/MboDetail';
import { cycleProposalListSchema } from '@/lib/cycleProposalList';
import {
  fundingCycleSchema,
  proposalFundingGroupsSchema,
} from '@/lib/fundingGroups';
import { mboGroupDetailSchema } from '@/lib/mboGroupDetail';
import { mboGroupsSchema } from '@/lib/mboGroups';
import { parseCycleSummary } from '@/services/cycleSummary.schema';
import recorded from '../../lib/mirWithdrawalsResponses.json';
import { expectNoAxeViolations, renderUi } from '../ui/helpers';

const nav = vi.hoisted(() => ({ address: '' }));
const get = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/en/cardano-governance-proposals',
  useSearchParams: () => new URLSearchParams(nav.address),
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));

const { directory, detail, list, rows, cycle, summaries } = recorded;
const [transfer] = list.data;
const [round, october2021, testPayment] = rows;
const pagePath = '/analytics/treasury-before-governance';
/** Words of a governance process that these payments never had. */
const notOurs =
  /requested|remaining|approved proposals|rejected|\bpolls?\b|DRep|voting|not published|not imported|not applicable/i;

const wrap = (node: React.ReactElement) =>
  renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {node}
    </QueryClientProvider>,
  );

function showCard(row: object) {
  const { data, cardContext } = cycleProposalListSchema.parse({
    ...list,
    data: [row],
  });
  const view = wrap(
    <ProposalCardList proposals={data} context={cardContext!} />,
  );
  return { ...view, card: screen.getByRole('article') };
}

beforeEach(() => {
  nav.address = '';
  get.mockReset().mockReturnValue(new Promise(() => {}));
});

describe('the card of a MIR withdrawal', () => {
  test('a large transfer shows its amount, date, recipients, pot and who approved it', async () => {
    const { card, container } = showCard(transfer);
    expect(card).toHaveAccessibleName('Transfer, epoch 374');
    expect(card).toHaveTextContent(
      'Approved by genesis keys, no governance vote',
    );
    const fact = (label: string) =>
      within(card).getByText(label, { selector: 'dt' }).nextElementSibling;
    expect(fact('Paid')).toHaveTextContent(/33[.,]9/);
    expect(fact('Date')).toHaveTextContent(/2022/);
    expect(fact('Recipients')).toHaveTextContent('1');
    expect(fact('Pot')).toHaveTextContent('Treasury');
    expect(
      within(card).getByRole('link', {
        name: 'View withdrawal: Transfer, epoch 374',
      }),
    ).toHaveAttribute(
      'href',
      expect.stringContaining('mir-treasury-374-transfer'),
    );
    expect(container).not.toHaveTextContent(notOurs);
    await expectNoAxeViolations(container);
  });

  test('small rewards show one total and no wallet', () => {
    const { card } = showCard(round);
    expect(card).toHaveAccessibleName('Small payments, epoch 374');
    expect(
      within(card).getByText('Recipients').nextElementSibling,
    ).toHaveTextContent(
      new Intl.NumberFormat('en').format(round.mirWithdrawal.recipients.count),
    );
    expect(card).not.toHaveTextContent('stake1');
  });

  test('a payment from the reserves says that it is in no treasury total', () => {
    const { card } = showCard(october2021);
    expect(card).toHaveAccessibleName('Payments to six wallets, epoch 298');
    expect(within(card).getByText('Pot').nextElementSibling).toHaveTextContent(
      'Reserves',
    );
    expect(card).toHaveTextContent('It is in no treasury total.');
  });

  test('the test payment is marked as one', () => {
    const { card } = showCard(testPayment);
    expect(within(card).getByText('Test')).toBeVisible();
    expect(card).toHaveTextContent('It is not counted.');
  });

  test('a purpose without a checked source is not confirmed, and nothing is guessed', () => {
    const { card, container } = showCard(transfer);
    expect(within(card).getByText('Purpose not confirmed')).toBeVisible();
    expect(card).not.toHaveTextContent(/catalyst|probably/i);
    expect(container).toHaveTextContent(
      'No source that we checked says what these payments were for.',
    );
  });

  test('a confirmed purpose is the title, with its source and the day it was read', () => {
    const { card, container } = showCard({
      ...transfer,
      title: 'Project Catalyst Fund 9',
      paymentLabel: {
        purpose: 'Project Catalyst Fund 9',
        catalystFunds: [9],
        entity: null,
        sources: [
          {
            url: 'https://adastat.net/transactions/911bbe13',
            supports: 'Note',
          },
        ],
        readOn: '2026-12-31',
        reviewer: 'A Reviewer',
        reviewedOn: '2026-12-31',
      },
    });
    expect(card).toHaveAccessibleName('Project Catalyst Fund 9');
    expect(within(card).getByText('Purpose confirmed')).toBeVisible();
    expect(
      within(card).getByRole('link', { name: /adastat\.net/ }),
    ).toHaveAttribute('href', 'https://adastat.net/transactions/911bbe13');
    expect(card).toHaveTextContent(/read .*2026/);
    expect(container).not.toHaveTextContent('No source that we checked');
  });

  test('October 2021 links to the report and has no purpose of ours', () => {
    const { card } = showCard({
      ...october2021,
      paymentLabel: {
        purpose: null,
        catalystFunds: [],
        entity: null,
        sources: [
          {
            url: 'https://www.adaredemptiontransparency.com/investigative-report.pdf',
            supports: 'The report',
          },
        ],
        readOn: '2026-12-31',
        reviewer: 'A Reviewer',
        reviewedOn: '2026-12-31',
      },
    });
    expect(card).not.toHaveTextContent(/Purpose (not )?confirmed/);
    expect(
      within(card).getByRole('link', { name: /Investigation report/ }),
    ).toHaveAttribute('href', expect.stringContaining('investigative-report'));
    expect(card).toHaveTextContent('Commissioned by Input Output');
    expect(card).toHaveTextContent(october2021.mirWithdrawal.notes[0].text);
  });
});

describe('the figures of a cycle of withdrawals', () => {
  test.each([
    ['2024', 'Amount withdrawn', '154,280,000', '2'],
    ['reserves', 'Paid from the reserves', '913,000,590', '4'],
  ] as const)(
    '%s has the amount and the number, and no approved or rejected count',
    (slug, label, amount, count) => {
      const { container } = renderUi(
        <CycleSummaryCards
          groupName="MIR withdrawals"
          data={parseCycleSummary(summaries[slug])}
        />,
      );
      const cards = screen.getAllByRole('article');
      expect(cards).toHaveLength(2);
      expect(cards[0]).toHaveTextContent(label);
      expect(cards[0]).toHaveTextContent(amount);
      expect(cards[1]).toHaveTextContent('Withdrawals');
      expect(cards[1]).toHaveTextContent(count);
      expect(container).not.toHaveTextContent(notOurs);
      expect(container).not.toHaveTextContent(/enacted|ratified|awarded/i);
    },
  );
});

describe('the group in off-chain proposals', () => {
  const show = () => {
    nav.address = 'group=mir-withdrawals&cycle=2022';
    return wrap(
      <ProposalsPage
        seed={{
          query: nav.address,
          groups: proposalFundingGroupsSchema.parse(directory),
          detail: fundingCycleSchema.parse({
            ...cycle,
            cycle: { ...cycle.cycle, slug: '2022', label: '2022' },
          }),
          result: cycleProposalListSchema.parse(list),
        }}
      />,
    );
  };

  test('says what the withdrawals were, and links to the page about them', () => {
    const { container } = show();
    const card = container.querySelector<HTMLElement>(
      '[data-slot=group-card]',
    )!;
    expect(card).toHaveTextContent('MIR withdrawals');
    expect(card).toHaveTextContent('Historical record');
    // Nobody owns this record, so no logo is missing.
    expect(card.querySelector('[data-logo-placeholder]')).toBeNull();
    expect(card).toHaveTextContent('Move Instantaneous Rewards (MIR)');
    expect(
      within(card).getByRole('link', {
        name: 'Treasury payments before governance',
      }),
    ).toHaveAttribute('href', expect.stringContaining(pagePath));
    expect(card).not.toHaveTextContent(/polls/i);
  });

  test('filters by purpose and pot, not by governance action', () => {
    show();
    const rail = screen.getByRole('complementary', { name: 'Filters' });
    expect(
      within(rail)
        .getAllByRole('group')
        .map((group) => group.querySelector('legend')?.textContent),
    ).toEqual(['Purpose', 'Pot']);
  });

  test('sorts by date and amount, and counts withdrawals', () => {
    const { container } = show();
    expect(container).toHaveTextContent('Date paid · Descending');
    expect(container).toHaveTextContent('1 withdrawal');
    expect(container).not.toHaveTextContent('1 proposal');
  });
});

test('the page of the group shows its cycles, its figures and how it was approved', async () => {
  nav.address = 'cycle=2024';
  const groups = mboGroupsSchema.parse(directory);
  const { container } = wrap(
    <MboDetail
      detail={mboGroupDetailSchema.parse(detail)}
      group={groups[0]}
      groups={groups}
    />,
  );
  const main = container.querySelector<HTMLElement>('[data-slot=main]')!;
  expect(main).toHaveTextContent(
    'Approved by genesis keys, no governance vote',
  );
  expect(main).toHaveTextContent('2024 is closed and its record is final.');
  expect(main).not.toHaveTextContent('How proposals are decided');
  expect(container.querySelector('[data-logo-placeholder]')).toBeNull();
  expect(
    within(main).getByRole('heading', { name: 'Cycle figures' }),
  ).toBeVisible();
  expect(
    within(main).getByRole('link', { name: 'View withdrawals' }),
  ).toHaveAttribute(
    'href',
    expect.stringContaining('group=mir-withdrawals&cycle=2024'),
  );
  expect(
    within(main).getByRole('link', {
      name: 'Treasury payments before governance',
    }),
  ).toHaveAttribute('href', expect.stringContaining(pagePath));
  // No contract of a vendor ever held this money, so none is asked for.
  expect(get.mock.calls.flat().join()).not.toContain('contract');
  await expectNoAxeViolations(container);
});
