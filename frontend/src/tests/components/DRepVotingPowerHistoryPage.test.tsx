import { afterEach, expect, it, vi } from 'vitest';
import Page from '@/app/[locale]/dreps/[drepid]/(profile)/page';

vi.mock('@/components/profiles/ProfilePageClient', () => ({
  ProfilePageClient: () => null,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('does not enable history until the server-side Preview flag is on', () => {
  vi.stubEnv('DREP_VOTING_POWER_HISTORY_ENABLED', 'false');
  expect(Page().props).toMatchObject({ showVotingPowerHistory: false });
  vi.stubEnv('DREP_VOTING_POWER_HISTORY_ENABLED', 'true');
  expect(Page().props).toMatchObject({ showVotingPowerHistory: true });
});
