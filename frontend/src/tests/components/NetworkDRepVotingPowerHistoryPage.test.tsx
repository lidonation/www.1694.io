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
  ['mainnet', false],
  ['preview', true],
])(
  'mounts the network history on Preview only, without a flag (%s)',
  async (network, expected) => {
    configuration.network = network;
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
  'mounts Treasury turnout only when its flag is on (%s, %s)',
  async (network, flag, expected) => {
    configuration.network = network;
    vi.stubEnv('TREASURY_DREP_TURNOUT_ENABLED', flag);
    render(await Page());
    expect(screen.getByText('Existing analytics')).toBeInTheDocument();
    expect(Boolean(screen.queryByText('Expired Treasury DRep turnout'))).toBe(
      expected,
    );
  },
);
