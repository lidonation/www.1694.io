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
