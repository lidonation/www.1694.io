import { afterEach, expect, it, vi } from 'vitest';
import Page from '@/app/[locale]/dreps/[drepid]/(profile)/page';

const network = vi.hoisted(() => ({ current: 'preview' }));
vi.mock('@/constants/urls', () => ({
  get CONFIGURED_NETWORK() {
    return network.current;
  },
}));
vi.mock('@/components/profiles/ProfilePageClient', () => ({
  ProfilePageClient: () => null,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  network.current = 'preview';
});

it('does not enable history until the server-side Preview flag is on', () => {
  vi.stubEnv('DREP_VOTING_POWER_HISTORY_ENABLED', 'false');
  expect(Page().props).toMatchObject({ showVotingPowerHistory: false });
  vi.stubEnv('DREP_VOTING_POWER_HISTORY_ENABLED', 'true');
  expect(Page().props).toMatchObject({ showVotingPowerHistory: true });
});

it('keeps history off on Mainnet even when the flag is on', () => {
  network.current = 'mainnet';
  vi.stubEnv('DREP_VOTING_POWER_HISTORY_ENABLED', 'true');
  expect(Page().props).toMatchObject({ showVotingPowerHistory: false });
});
