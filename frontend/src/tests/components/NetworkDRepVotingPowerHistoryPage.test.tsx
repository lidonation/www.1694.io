import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Page from '@/app/[locale]/analytics/dreps/page';

const configuration = vi.hoisted(() => ({ network: 'preview' }));
vi.mock('next/server', () => ({ connection: vi.fn() }));
vi.mock('@/constants/urls', () => ({
  get CONFIGURED_NETWORK() {
    return configuration.network;
  },
}));
vi.mock('@/components/analytics/DRepAnalytics', () => ({
  DRepAnalytics: () => <div>Existing analytics</div>,
}));
vi.mock('@/components/analytics/NetworkDRepVotingPowerHistory', () => ({
  NetworkDRepVotingPowerHistory: () => <div>Network DRep history</div>,
}));

vi.mock('@/components/analytics/TreasuryDRepTurnout', () => ({
  TreasuryDRepTurnout: () => <div>Expired Treasury DRep turnout</div>,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  configuration.network = 'preview';
});

it.each([
  ['preview', undefined, false],
  ['mainnet', 'true', false],
  ['preview', 'true', true],
])(
  'only mounts the network history on flagged Preview (%s, %s)',
  async (network, flag, expected) => {
    configuration.network = network;
    vi.stubEnv('DREP_NETWORK_VOTING_POWER_HISTORY_ENABLED', flag);
    render(await Page());
    expect(screen.getByText('Existing analytics')).toBeInTheDocument();
    expect(Boolean(screen.queryByText('Network DRep history'))).toBe(expected);
  },
);

it.each([
  ['preview', undefined, false],
  ['mainnet', 'false', false],
  ['mainnet', 'true', true],
  ['preview', 'true', true],
])(
  'mounts Treasury turnout independently of history on either flagged network (%s, %s)',
  async (network, flag, expected) => {
    configuration.network = network;
    vi.stubEnv('TREASURY_DREP_TURNOUT_ENABLED', flag);
    vi.stubEnv('DREP_NETWORK_VOTING_POWER_HISTORY_ENABLED', 'false');
    render(await Page());
    expect(screen.getByText('Existing analytics')).toBeInTheDocument();
    expect(screen.queryByText('Network DRep history')).not.toBeInTheDocument();
    expect(Boolean(screen.queryByText('Expired Treasury DRep turnout'))).toBe(
      expected,
    );
  },
);
