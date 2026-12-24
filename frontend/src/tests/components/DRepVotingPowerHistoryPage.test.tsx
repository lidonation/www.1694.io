import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import Page from '@/app/[locale]/dreps/[drepid]/(profile)/page';

const network = vi.hoisted(() => ({ current: 'preview' }));
vi.mock('@/constants/urls', () => ({
  get CONFIGURED_NETWORK() {
    return network.current;
  },
}));
vi.mock('@/components/profiles/ProfilePageClient', () => ({
  ProfilePageClient: ({ showVotingPowerHistory = false }) => (
    <p>{showVotingPowerHistory ? 'history' : 'no history'}</p>
  ),
}));
// Never settles, so the page must render without waiting for the markup.
vi.mock('@/lib/profileMetadata', () => ({
  profilePageGraph: () => new Promise(() => {}),
}));

const show = () =>
  renderToStaticMarkup(
    <Page params={Promise.resolve({ locale: 'en', drepid: 'drep1' })} />,
  );

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  network.current = 'preview';
});

it('shows history on Preview without any flag', () => {
  expect(show()).toContain('<p>history</p>');
});

it('keeps history off on Mainnet', () => {
  network.current = 'mainnet';
  expect(show()).toContain('<p>no history</p>');
});
