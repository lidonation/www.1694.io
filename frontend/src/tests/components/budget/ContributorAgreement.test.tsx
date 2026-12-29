import { screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import {
  AgreementDetails,
  AgreementFigures,
  AgreementState,
} from '@/components/budget/ContributorAgreement';
import { ProposalCardList } from '@/components/budget/ProposalCardList';
import { ProposalPage } from '@/components/proposals/ProposalPage';
import { onchainEnvelope } from '@/dev/fixtures/proposalOnchain';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import type { CycleProposal } from '@/services/requests/getActionsProposals';
import type { Agreement } from '@/lib/agreement';
import { renderUi, expectNoAxeViolations } from '../ui/helpers';
import { wholeText } from '@/tests/utils/wholeText';

const agreement: Agreement = {
  summary: 'Operations work for stake pools.',
  scope: 'Operations and use cases',
  currency: 'USDM',
  total: 36000,
  signedOn: '2026-06-08',
  milestones: [
    { label: 'Refined documentation', amount: 18000, dueOn: '2026-09-30' },
    { label: 'Playground launch', amount: 18000, dueOn: '2026-10-31' },
  ],
  payments: [
    {
      transaction: 'a'.repeat(64),
      paidOn: '2026-10-27',
      amount: 18000,
      treasury: 'Operations and use cases',
      note: 'September',
    },
  ],
  note: 'October is not invoiced yet.',
  source: {
    name: 'Payment record in the transaction',
    url: 'https://cexplorer.io/tx/a',
    readAt: '2026-12-28',
  },
};

test('an agreement page lists what was agreed and each payment', async () => {
  const { container } = renderUi(<AgreementDetails agreement={agreement} />);
  expect(screen.getByText('Part paid')).toBeVisible();
  expect(screen.getByText('$36,000')).toBeVisible();
  expect(screen.getByText(agreement.note!)).toBeVisible();
  const payments = screen.getByRole('region', { name: 'Payments' });
  expect(within(payments).getByText('September')).toBeVisible();
  expect(within(payments).getByText(wholeText('18,000 USDM'))).toBeVisible();
  const milestones = screen.getByRole('region', { name: 'Agreed milestones' });
  expect(within(milestones).getByText('Playground launch')).toBeVisible();
  await expectNoAxeViolations(container);
});

test('an agreement with no total is never called paid, and says that no total was found', () => {
  const open = { ...agreement, total: null, currency: 'ADA' as const };
  renderUi(
    <>
      <AgreementState agreement={open} />
      <AgreementFigures agreement={open} />
    </>,
  );
  expect(screen.getByText('Payments made')).toBeVisible();
  expect(screen.queryByText('Paid')).toBeNull();
  expect(screen.getByText('No total found')).toBeVisible();
});

const record = {
  ...onchainEnvelope('amaru').record,
  kind: 'award',
  action: null,
  lumpSumAction: null,
  agreement,
};

test('an agreement page leaves out the sections a paid agreement cannot fill', () => {
  const value = detailFromEnvelope({ data: null, record })!;
  renderUi(
    <ProposalPage
      id="onchain"
      result={{ status: 'found', value }}
      onRetry={vi.fn()}
      pollState="none"
    />,
  );
  for (const name of ['The agreement', 'Funding steps', 'Returned to treasury'])
    expect(screen.getByRole('heading', { name, level: 2 })).toBeVisible();
  for (const name of [
    'On-chain identity',
    'Governance outcome',
    'Awarded and distributed',
  ]) {
    expect(screen.queryByRole('heading', { name })).toBeNull();
    expect(screen.queryByRole('link', { name })).toBeNull();
  }
});

test('a list of agreements does not say that the group publishes no amounts', () => {
  const proposal: CycleProposal = {
    id: 'agreement',
    kind: 'award',
    title: 'Stake pool relations',
    group: 'amaru',
    cycle: '2026',
    status: { key: 'paid', label: 'Paid', mark: 'verified', note: 'On chain' },
    vendor: null,
    requested: { availability: 'not published', reason: 'Paid in USDM.' },
    awarded: { availability: 'not published', reason: 'Paid in USDM.' },
    paid: { availability: 'not published', reason: 'Paid in USDM.' },
    action: null,
    recipientAddress: null,
    distributionTransaction: null,
    poll: null,
    agreement,
  };
  renderUi(
    <ProposalCardList
      proposals={[proposal]}
      context={{
        groupName: 'Amaru',
        cycleLabel: '2026',
        cycleState: 'ongoing',
        mechanism: 'none-published',
        hasAwardReports: false,
        programmeRecord: null,
      }}
    />,
  );
  expect(screen.getByText(wholeText('18,000 USDM'))).toBeVisible();
  expect(screen.queryByText(/publishes no figure/)).toBeNull();
});
