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

it('shows history on Preview without any flag', () => {
  expect(Page().props).toMatchObject({ showVotingPowerHistory: true });
});

it('keeps history off on Mainnet', () => {
  network.current = 'mainnet';
  expect(Page().props).toMatchObject({ showVotingPowerHistory: false });
});
