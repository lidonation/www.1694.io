import { ProfileParticipation } from '@/components/atoms/ProfileParticipation';
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import VoterDelegationHistory from '@/components/voters/VoterDelegationHistory';
import VoterWalletStats from '@/components/voters/VoterWalletStats';
import { renderUi } from './components/ui/helpers';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../messages/en.json';
import type { VoterData } from '../../types/api';

vi.mock('@/hooks', () => ({
  useScreenDimension: () => ({ isMobile: false, screenWidth: 1280 }),
}));
vi.mock('@/components/atoms/StatusChip', () => ({
  default: ({ status }: { status: string }) => <span>{status}</span>,
}));

function voter(): VoterData {
  return {
    address: 'stake_test',
    stake_address: 'stake_test',
    total_stake: 0,
    drep_id: 'drep_always_abstain',
    isDelegated: true,
    current_delegation: {
      kind: 'always_abstain',
      drep_id: null,
      source: 'blockfrost',
    },
    delegationHistory: [
      {
        drep_id: 'drep_always_no_confidence',
        is_current: false,
        tx_hash: 'old',
      },
      { drep_id: 'drep_always_abstain', is_current: true },
      { drep_id: 'drep_always_abstain', is_current: false, tx_hash: 'earlier' },
    ],
  };
}
describe('profile API consumers', () => {
  it('marks the explicit current row, not the first, and renders automatic options without a hex credential', () => {
    renderUi(<VoterDelegationHistory voterData={voter()} />);
    const current = screen
      .getAllByRole('row')
      .filter((row) => within(row).queryByText(/Current/));
    expect(current).toHaveLength(1);
    expect(within(current[0]).getByText('Always abstain')).toBeInTheDocument();
    expect(within(current[0]).queryByRole('link')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Invalid Date|undefined/),
    ).not.toBeInTheDocument();
  });
  it('shows a known zero balance and distinguishes unknown', () => {
    const data = voter();
    const { rerender } = renderUi(<VoterWalletStats voterData={data} />);
    expect(screen.getByText('₳ 0.00')).toBeInTheDocument();
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <VoterWalletStats
          voterData={{
            ...data,
            total_stake: null,
            current_delegation: {
              kind: 'none',
              drep_id: null,
              source: 'unavailable',
            },
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByText('₳ 0.00')).not.toBeInTheDocument();
    expect(screen.getAllByText('Not available').length).toBeGreaterThan(0);
  });
  it('does not call a DRep identity undelegated when delegation does not apply', () => {
    renderUi(
      <VoterWalletStats
        voterData={{
          ...voter(),
          isDelegated: false,
          current_delegation: {
            kind: 'none',
            drep_id: null,
            source: 'not_applicable',
          },
        }}
      />,
    );
    expect(screen.queryByText('Not Delegated')).not.toBeInTheDocument();
    expect(screen.getByText('Not applicable')).toBeInTheDocument();
  });
});

it('renders scoped participation with text rather than making the bar the only content', () => {
  const { unmount } = renderUi(
    <ProfileParticipation
      loading={false}
      data={{
        participation: 3,
        total_actions: 4,
        non_participation: 1,
        rate: 75,
        reason: null,
        window: { kind: 'since_registration', registration_epoch: 500 },
      }}
    />,
  );
  expect(screen.getByText('since registration')).toBeInTheDocument();
  expect(screen.getByText('3 of 4 actions')).toBeInTheDocument();
  expect(screen.getByText('75.00%')).toBeInTheDocument();
  expect(screen.getByText('Registered in epoch 500')).toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  unmount();
  const next = renderUi(
    <ProfileParticipation
      loading={false}
      data={{
        participation: null,
        total_actions: null,
        non_participation: null,
        rate: null,
        reason: 'no_closed_actions',
        window: { kind: 'since_registration', registration_epoch: 500 },
      }}
    />,
  );
  expect(
    screen.getByText(
      'Participation since registration: Not available. No governance action has closed in this window.',
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText(/0%|NaN|Infinity/)).not.toBeInTheDocument();
  next.unmount();
  const failure = renderUi(<ProfileParticipation loading={false} failed />);
  expect(screen.getByText('Participation could not load.')).toBeInTheDocument();
  failure.unmount();
  renderUi(<ProfileParticipation loading={false} automatic />);
  expect(
    screen.getByText('Automatic options have no participation figure.'),
  ).toBeInTheDocument();
});
