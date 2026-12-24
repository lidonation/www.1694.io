import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import Page from '@/app/[locale]/dreps/[drepid]/(profile)/page';
import TimelineLayout from '@/app/[locale]/dreps/[drepid]/(profile)/timeline/layout';
import VotesLayout from '@/app/[locale]/dreps/[drepid]/(profile)/votes/layout';
import DelegatorsLayout from '@/app/[locale]/dreps/[drepid]/(profile)/delegators/layout';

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
  profileTabGraph: () => new Promise(() => {}),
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

it.each([
  ['Timeline', TimelineLayout],
  ['Votes', VotesLayout],
  ['Delegators', DelegatorsLayout],
])('opens the %s tab without waiting for its markup', (_, Layout) => {
  expect(
    renderToStaticMarkup(
      <Layout params={Promise.resolve({ locale: 'en', drepid: 'drep1' })}>
        <p>tab</p>
      </Layout>,
    ),
  ).toContain('<p>tab</p>');
});
