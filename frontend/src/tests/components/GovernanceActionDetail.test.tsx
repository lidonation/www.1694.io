import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { GovernanceActionSteps } from '@/components/governance/GovernanceActionSteps';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createAgent } from '@ui-sdk/react/agent';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { GovernanceActionDetail } from '@/components/governance/GovernanceActionDetail';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import fixture from '../../../cypress/fixtures/governance-action-route.json';
import { resetPreferences, setPreference } from '@/lib/preferences/store';
import { renderUi, expectNoAxeViolations } from './ui/helpers';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));

const { useAccountBoundSession, getActionReview } = vi.hoisted(() => ({
  useAccountBoundSession: vi.fn(),
  getActionReview: vi.fn(),
}));
vi.mock('@/components/votingCenter/useVotingCenter', async (original) => ({
  ...(await original<object>()),
  useAccountBoundSession,
}));
vi.mock('@/services/requests/votingCenter', async (original) => ({
  ...(await original<object>()),
  getActionReview,
}));
const { getCommitteeReview, getGovernanceActionVotes } = vi.hoisted(() => ({
  getCommitteeReview: vi.fn(),
  getGovernanceActionVotes: vi.fn(),
}));
vi.mock('@/services/requests/committeeReview', () => ({ getCommitteeReview }));
vi.mock('@/services/requests/governanceActions', async (original) => ({
  ...(await original<object>()),
  getGovernanceActionVotes,
}));
const agent = createAgent();
beforeEach(() => {
  resetPreferences();
  useAccountBoundSession.mockReturnValue({ session: { data: null } });
  getActionReview.mockResolvedValue({ vote: null });
});

const labels = {
  home: 'Home',
  proposals: 'Proposals',
  onChain: 'On chain',
  action: 'Action',
  votes: 'Votes',
};
const record = () =>
  governanceActionDetailRecord.parse(structuredClone(fixture.record));
test('voting deadline is in the server-rendered steps, readable without JavaScript', () => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages}>
      <GovernanceActionSteps record={record()} />
    </NextIntlClientProvider>,
  );
  const doc = new DOMParser().parseFromString(html, 'text/html');
  expect(doc.querySelector('noscript')).toBeNull();
  expect(doc.querySelector('[data-step="voting"]')?.textContent).toContain(
    '4 epochs left',
  );
  expect(doc.querySelector('[data-step-note]')?.textContent).toContain(
    'Open until the end of epoch 673',
  );
});

function show(r = record()) {
  return renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <GovernanceActionDetail
        record={r}
        labels={labels}
        copyUrl="https://www.1694.io/en/test"
      />
    </QueryClientProvider>,
  );
}
test('renders complete title, badges, submission, freshness and copies whole ID and link', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  show();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    fixture.record.title,
  );
  expect(screen.getByText('Mandate action')).toBeVisible();
  expect(screen.getByText(/Submitted in epoch 570/)).toHaveTextContent(
    'July 18, 2025',
  );
  fireEvent.click(
    screen.getByRole('button', { name: /Copy governance action ID/ }),
  );
  await vi.waitFor(() =>
    expect(writeText).toHaveBeenCalledWith(fixture.record.id),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  await vi.waitFor(() =>
    expect(writeText).toHaveBeenCalledWith('https://www.1694.io/en/test'),
  );
});
for (const status of [
  'voting',
  'ratified',
  'enacted',
  'expired',
  'dropped',
] as const)
  test(`${status}: ordered status steps with no voting CTA for visitors`, async () => {
    const r = record();
    r.status = status;
    if (status === 'ratified')
      r.lifecycle.expectedEnactment = { epoch: 674, date: null };
    const { container } = show(r);
    expect(
      screen.queryByRole('link', { name: 'Open in the Voting Center' }),
    ).toBeNull();
    const steps = within(
      screen.getByRole('list', { name: 'Status' }),
    ).getAllByRole('listitem');
    expect(steps.map((s) => s.getAttribute('data-step'))).toEqual(
      status === 'dropped'
        ? ['submission', 'drop']
        : status === 'expired'
          ? ['submission', 'voting', 'expiry']
          : ['submission', 'voting', 'ratification', 'enactment'],
    );
    const step = (name: string) =>
      container.querySelector(`[data-step="${name}"]`) as HTMLElement;
    const note = container.querySelector('[data-step-note]');
    // Every detail is on the page: no step hides it behind a button.
    expect(
      within(screen.getByRole('list', { name: 'Status' })).queryAllByRole(
        'button',
      ),
    ).toHaveLength(0);
    expect(step('submission')).toHaveTextContent('Epoch 570 · July 18, 2025');
    if (status === 'voting') {
      expect(within(step('voting')).getByText('4 epochs left')).toBeVisible();
      expect(step('voting')).toHaveAttribute('aria-current', 'step');
      expect(step('ratification')).toHaveTextContent(
        /^Ratified · Not reached$/,
      );
      expect(note).toHaveTextContent(
        'Open until the end of epoch 673 · December 15, 2026',
      );
    }
    if (status === 'enacted') expect(note).toBeNull();
    if (status === 'expired')
      expect(note).toHaveTextContent(/An info action cannot be ratified/);
    if (status === 'dropped')
      expect(note).toHaveTextContent(/Another action of the same kind/);
  });
test('Info actions show actual ballots and known non-voters without a ratification tally', () => {
  const r = record();
  r.status = 'voting';
  r.votes.cast = [
    {
      body: 'drep',
      yes: 1,
      no: 2,
      abstain: 3,
      didNotVote: null,
      yesStakeLovelace: '1000000',
      noStakeLovelace: '300000000',
      abstainStakeLovelace: '100500000',
      didNotVoteStakeLovelace: '1100000000',
    },
    { body: 'spo', yes: 0, no: 0, abstain: 0, didNotVote: null },
    { body: 'committee', yes: 0, no: 1, abstain: 0, didNotVote: 3 },
  ];
  r.votes.tallies.forEach((row) => {
    row.yesPercentage = 0;
    row.noPercentage = 100;
    if (row.body === 'committee') {
      row.membersSeated = 4;
      row.seatedYes = 0;
      row.seatedNo = 4;
    }
  });
  show(r);
  const votes = within(screen.getByRole('region', { name: 'Votes' }));
  expect(votes.getByRole('heading', { name: 'Votes cast' })).toBeVisible();
  const [drep, spo, committee] = votes.getAllByRole('definition');
  expect(votes.getByText(/no on-chain ratification threshold/)).toBeVisible();
  expect(drep).toHaveTextContent(/Yes: 1 \(₳\s*1(?:\.00)?\)/);
  expect(drep).toHaveTextContent(/Explicit No: 2 \(₳\s*300(?:\.00)?\)/);
  expect(drep).toHaveTextContent(/Abstain: 3 \(₳\s*100\.50?\)/);
  expect(drep).toHaveTextContent(
    /Not voted yet: Count unavailable \(₳\s*1[,.]?100(?:\.00)?\)/,
  );
  expect(drep.querySelector('[data-ballot-bar]')).toBeNull();
  expect(spo.querySelector('[data-ballot-bar]')).toBeNull();
  expect(spo).toHaveTextContent(
    'Not voted yet: Count unavailable (Ada unavailable)',
  );
  expect(committee).toHaveTextContent('Explicit No: 1');
  expect(committee).toHaveTextContent('Not voted yet: 3');
  expect(committee).not.toHaveTextContent(/Ada|₳/);
  const no = committee.querySelector('[data-ballot-segment="no"]');
  const pending = committee.querySelector('[data-ballot-segment="didNotVote"]');
  expect(no).toHaveClass('bg-status-danger');
  expect(no).toHaveStyle({ flexGrow: '1' });
  expect(pending).toHaveClass('bg-status-info');
  expect(pending).toHaveStyle({ flexGrow: '3' });
  expect(votes.queryByRole('group', { name: 'Tally so far' })).toBeNull();
  expect(votes.queryByText(/100\.0% No|3 members Yes|counts as No/)).toBeNull();
});

test('closed Info actions label non-voters without implying voting is still open', () => {
  const r = record();
  r.status = 'expired';
  r.votes.cast = [
    { body: 'committee', yes: 0, no: 0, abstain: 0, didNotVote: 3 },
  ];
  show(r);
  const votes = within(screen.getByRole('region', { name: 'Votes' }));
  const committee = votes.getByRole('definition');
  expect(committee).toHaveTextContent('Did not vote: 3');
  expect(committee).not.toHaveTextContent('Not voted yet');
  const segments = committee.querySelectorAll('[data-ballot-segment]');
  expect(segments).toHaveLength(1);
  expect(segments[0]).toHaveAttribute('data-ballot-segment', 'didNotVote');
});

test('committee abstentions use the shared neutral abstain tone', () => {
  const r = record();
  r.votes.cast = [
    { body: 'committee', yes: 2, no: 0, abstain: 1, didNotVote: 0 },
  ];
  show(r);
  const votes = within(screen.getByRole('region', { name: 'Votes' }));
  const drep = votes.getByRole('definition');
  expect(drep).toHaveTextContent('Abstain: 1');
  const abstain = drep.querySelector('[data-ballot-segment="abstain"]');
  expect(abstain).toHaveClass('bg-text-secondary');
  expect(abstain).not.toHaveClass('bg-status-warning');
  expect(abstain).toHaveStyle({ flexGrow: '1' });
});

test('snapshot non-voters do not form a proportion with all cast DRep ballots', () => {
  const r = record();
  r.votes.cast = [{ body: 'drep', yes: 3, no: 1, abstain: 0, didNotVote: 7 }];
  show(r);
  const drep = within(screen.getByRole('region', { name: 'Votes' })).getByRole(
    'definition',
  );
  expect(drep).toHaveTextContent('Not voted');
  expect(drep).toHaveTextContent(
    'Non-voter counts cover active DReps or pools in the stake snapshot',
  );
  expect(drep.querySelector('[data-ballot-bar]')).toBeNull();
});

test('Info actions distinguish unavailable vote counts from no votes cast', () => {
  const r = record();
  r.votes.cast = [];
  r.votes.tallyState = 'unavailable';
  show(r);
  const votes = within(screen.getByRole('region', { name: 'Votes' }));
  expect(votes.getByText('We could not load the votes')).toBeVisible();
  expect(votes.queryByText('No votes have been cast yet.')).toBeNull();
  expect(votes.queryByText('Tally unavailable')).toBeNull();
});

test('ratifiable actions keep the tally and the bootstrap not-counted state', () => {
  const r = record();
  r.type = 'treasury-withdrawal';
  r.votes.bootstrapPhase = true;
  show(r);
  const votes = within(screen.getByRole('region', { name: 'Votes' }));
  expect(votes.getByRole('group', { name: 'Tally so far' })).toBeVisible();
  expect(votes.getByText(/Not counted/)).toBeVisible();
});
test('ratifiable actions preserve the tally and show available ballot breakdowns', () => {
  const r = record();
  r.type = 'treasury-withdrawal';
  const committee = r.votes.tallies.find((row) => row.body === 'committee')!;
  committee.seatedNotVoted = 1;
  show(r);
  const votes = within(screen.getByRole('region', { name: 'Votes' }));
  const rows = within(
    votes.getByRole('group', { name: 'Tally so far' }),
  ).getAllByRole('listitem');
  expect(rows[0]).toHaveTextContent('Votes cast: 198 Yes · 8 No · 1 Abstain');
  expect(rows[2]).toHaveTextContent(
    'Votes cast: 6 Yes · 0 No · 0 Abstain · 1 did not vote',
  );
  expect(votes.getByRole('heading', { name: 'Votes cast' })).toBeVisible();
  expect(votes.getAllByRole('definition').at(-1)).toHaveTextContent(
    'Explicit No: 0',
  );
});
test('empty votes, missing data, security-relevant eligibility, and no mandate', () => {
  const r = record();
  r.type = 'parameter-change';
  r.isMandate = false;
  r.title = null;
  r.votes.securityRelevant = true;
  r.votes.cast.forEach((c) => Object.assign(c, { yes: 0, no: 0, abstain: 0 }));
  r.votes.tallies = [];
  show(r);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Title unavailable',
  );
  expect(screen.queryByText('Mandate action')).toBeNull();
  expect(screen.getByText('No votes have been cast yet.')).toBeVisible();
  expect(
    screen.getByText(/Stake that did not vote counts as No\./),
  ).toBeVisible();
  expect(screen.getByText(/This parameter change touches/)).toBeVisible();
  expect(screen.getAllByText(/Tally unavailable/).length).toBeGreaterThan(0);
});
for (const theme of ['light', 'dark'])
  test(`axe ${theme} and side slots follow main in DOM`, async () => {
    document.documentElement.dataset.theme = theme;
    const { container } = renderUi(
      <QueryClientProvider client={new QueryClient()}>
        <GovernanceActionDetail
          record={record()}
          labels={labels}
          copyUrl="https://www.1694.io"
          identity={<section>Identity slot</section>}
          source={<section>Source slot</section>}
        />
      </QueryClientProvider>,
    );
    expect(
      container.querySelector('[data-action-main] > [data-public-sentiment]'),
    ).toHaveTextContent('Network sentiment');
    expect(container.querySelector('[data-action-columns]')).toHaveClass(
      'lg:grid-cols-[minmax(0,1fr)_360px]',
      '2xl:grid-cols-[minmax(0,1fr)_400px]',
    );
    expect(
      container.querySelector('[data-action-columns]')?.children[1],
    ).toHaveTextContent('Identity slotSource slot');
    // jsdom has no Tailwind layout: apply the desktop breadcrumb visibility.
    (container.querySelector('.md\\:hidden') as HTMLElement).style.display =
      'none';
    await expectNoAxeViolations(container);
    delete document.documentElement.dataset.theme;
  });

test('ratified, enacted and expired steps retain real dates and distinct ending marks', async () => {
  const r = record();
  r.status = 'ratified';
  r.type = 'treasury-withdrawal';
  const point = { epoch: 669, date: '2026-11-25T00:00:00.000Z' };
  r.lifecycle.votingCloses = point;
  r.lifecycle.ratification = point;
  r.lifecycle.expectedEnactment = {
    epoch: 670,
    date: '2026-11-30T00:00:00.000Z',
  };
  const { container, unmount } = show(r);
  const step = (c: HTMLElement, name: string) =>
    c.querySelector(`[data-step="${name}"]`);
  expect(step(container, 'voting')).toHaveTextContent(
    'Closed in epoch 669 · November 25, 2026',
  );
  expect(step(container, 'enactment')).toHaveTextContent(
    'Expected at the start of epoch 670 · November 30, 2026',
  );
  expect(container.querySelector('[data-step-note]')).toHaveTextContent(
    /^It reached every threshold\. It takes effect at the next epoch boundary\.$/,
  );
  expect(container.querySelector('[data-step="ratification"]')).toHaveAttribute(
    'data-state',
    'reached',
  );
  expect(container.querySelector('[data-step="enactment"]')).toHaveAttribute(
    'data-state',
    'current',
  );
  unmount();
  r.status = 'enacted';
  r.lifecycle.enactment = r.lifecycle.expectedEnactment;
  const enacted = show(r);
  expect(
    enacted.container.querySelector('[data-step="enactment"]'),
  ).toHaveAttribute('data-state', 'reached');
  expect(step(enacted.container, 'enactment')).toHaveTextContent(
    'Epoch 670 · November 30, 2026',
  );
  expect(step(enacted.container, 'enactment')).not.toHaveTextContent(
    'Expected',
  );
  enacted.unmount();
  r.status = 'expired';
  r.lifecycle.expiry = point;
  const expired = show(r);
  expect(step(expired.container, 'expiry')).toHaveTextContent(
    'Epoch 669 · November 25, 2026',
  );
  expect(expired.container.querySelector('[data-step-note]')).toHaveTextContent(
    'It did not reach its thresholds before its deadline.',
  );
  expect(
    expired.container.querySelector('[data-step="expiry"]'),
  ).toHaveAttribute('data-state', 'ended');
});

test('missing epochs read as natural sentences instead of nesting the fallback label', async () => {
  const r = record();
  r.submissionEpoch = null;
  r.lifecycle.submission = { epoch: null, date: '2025-07-18T00:00:00.000Z' };
  r.lifecycle.votingDeadline = {
    epoch: null,
    date: null,
    epochsLeft: null,
  };
  const { container } = show(r);
  expect(container).not.toHaveTextContent(/epoch Epoch unavailable/i);
  expect(screen.getByText('Submitted · July 18, 2025')).toBeVisible();
  expect(container.querySelector('[data-step="submission"]')).toHaveTextContent(
    'Epoch unavailable · July 18, 2025',
  );
  expect(container.querySelector('[data-step="voting"]')).toHaveTextContent(
    'Epoch unavailable · Date unavailable',
  );
  expect(container.querySelector('[data-step-note]')).toHaveTextContent(
    'Open until the end of the voting period · Date unavailable',
  );
});

test('ended steps announce their outcome once to screen readers', () => {
  const r = record();
  r.status = 'expired';
  const { container } = show(r);
  expect(container.querySelector('[data-step="expiry"] h3')).toHaveTextContent(
    /^Expired$/,
  );
});

test.each(['1694', 'govtool', 'adastat'] as const)(
  'head follows %s and updates without reload',
  (view) => {
    setPreference('governanceActionView', view);
    const { container } = show();
    const head = container.querySelector('[data-action-head-links]')!;
    const links = within(head as HTMLElement).queryAllByRole('link');
    expect(links).toHaveLength(view === '1694' ? 0 : 1);
    if (view !== '1694') {
      expect(links[0]).toHaveTextContent(
        view === 'govtool' ? 'Open on GovTool' : 'Open on AdaStat',
      );
      expect(links[0]).toHaveAttribute('target', '_blank');
      expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
      expect(
        links[0].compareDocumentPosition(
          screen.getByRole('button', { name: 'Copy link' }),
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    act(() => setPreference('governanceActionView', '1694'));
    expect(within(head as HTMLElement).queryAllByRole('link')).toHaveLength(0);
    expect(screen.queryByRole('link', { name: /Vote on GovTool/ })).toBeNull();
  },
);

test('the head link and copy action have names an agent can discover and operate', async () => {
  setPreference('governanceActionView', 'govtool');
  show();
  const entries = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of entries) expect(entry.label).toBeTruthy();
  const labels = entries.map((entry) => entry.label);
  expect(labels).toContain('Open on GovTool, opens in a new tab');
  expect(labels).toContain('Copy link');
  const clicked = vi.fn((event) => event.preventDefault());
  screen
    .getByRole('link', { name: 'Open on GovTool, opens in a new tab' })
    .addEventListener('click', clicked);
  await act(async () => {
    const result = await agent.act({
      steps: [{ ref: 'Open on GovTool, opens in a new tab', action: 'press' }],
    });
    expect(result.ok, result.error?.message).toBe(true);
  });
  expect(clicked).toHaveBeenCalledOnce();
});

function openTreasury() {
  const r = record();
  r.status = 'voting';
  r.type = 'treasury-withdrawal';
  r.votes.tallyState = 'open';
  r.votes.votingBodies = ['drep', 'committee'];
  return r;
}
function signIn(role: string, stale = false) {
  useAccountBoundSession.mockReturnValue({
    session: { data: { role, credential: 'fixture' } },
    stale,
  });
}

test('deep-links an eligible voter to this action and shows their confirmed vote', async () => {
  signIn('drep');
  getActionReview.mockResolvedValue({ vote: { choice: 'no' } });
  const r = openTreasury();
  show(r);
  expect(screen.getByText('Vote on this action')).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Open in the Voting Center' }),
  ).toHaveAttribute('href', `/en/voting-center/actions/${r.id}`);
  expect(await screen.findByText('You voted No on this action')).toBeVisible();
});

test('explains why a pool cannot vote and names who decides', () => {
  signIn('spo');
  show(openTreasury());
  expect(
    screen.getByText('Stake pools do not vote on treasury withdrawals.'),
  ).toBeVisible();
  expect(screen.getByText(/^Who decides:/)).toHaveTextContent(
    /DReps.*Constitutional/,
  );
  expect(
    screen.queryByRole('link', { name: 'Open in the Voting Center' }),
  ).toBeNull();
  expect(getActionReview).not.toHaveBeenCalled();
});

test.each([
  ['delegator', false],
  ['drep', true],
] as const)('leaves the tally alone for %s (stale: %s)', (role, stale) => {
  signIn(role, stale);
  const { container } = show(openTreasury());
  expect(
    container.querySelector(
      '[data-voting-center-cta], [data-voting-center-notice]',
    ),
  ).toBeNull();
});

test('labels only the committee member’s own recorded vote', async () => {
  signIn('committee');
  getCommitteeReview.mockResolvedValue({
    members: [
      { own: false, vote: { choice: 'yes' } },
      { own: true, vote: { choice: 'abstain' } },
    ],
  });
  show(openTreasury());
  expect(
    await screen.findByText('You voted Abstain on this action'),
  ).toBeVisible();
});

test('uses an exact pool ID match rather than the first search result', async () => {
  signIn('spo');
  getGovernanceActionVotes.mockResolvedValue({
    kind: 'ok',
    data: {
      items: [
        { voterId: 'other-pool', vote: 'no' },
        { voterId: 'fixture', vote: 'yes' },
      ],
    },
  });
  const r = record();
  r.status = 'voting';
  show(r);
  expect(await screen.findByText('You voted Yes on this action')).toBeVisible();
  expect(getGovernanceActionVotes).toHaveBeenCalledWith(
    r.id,
    expect.objectContaining({ body: 'pools', q: 'fixture' }),
    expect.anything(),
  );
});

test.each(['drep', 'committee', 'spo'] as const)(
  '%s with no recorded vote is a successful empty read, not a query error',
  async (role) => {
    signIn(role);
    getActionReview.mockResolvedValue({ vote: null });
    getCommitteeReview.mockResolvedValue({
      members: [{ own: true, vote: null }],
    });
    getGovernanceActionVotes.mockResolvedValue({
      kind: 'ok',
      data: { items: [] },
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const r = openTreasury();
    r.votes.votingBodies = ['drep', 'committee', 'spo'];
    renderUi(
      <QueryClientProvider client={client}>
        <GovernanceActionDetail
          record={r}
          labels={labels}
          copyUrl="https://www.1694.io/en/test"
        />
      </QueryClientProvider>,
    );
    await waitFor(() => {
      const query = client
        .getQueryCache()
        .getAll()
        .find((entry) => entry.queryKey.includes('action-cta'));
      expect(query?.state.status).toBe('success');
      expect(query?.state.data).toBeNull();
    });
    expect(screen.getByText('Vote on this action')).toBeVisible();
    expect(screen.queryByText(/^You voted/)).toBeNull();
  },
);

test('treasury vote cards keep non-voting pools visible without a turnout or threshold', () => {
  const r = record();
  r.type = 'treasury-withdrawal';
  r.votes.bootstrapPhase = false;
  r.votes.votingBodies = ['drep', 'committee'];
  r.votes.cast = [
    { body: 'drep', yes: 1, no: 0, abstain: 0, didNotVote: 4 },
    { body: 'committee', yes: 5, no: 0, abstain: 1, didNotVote: 2 },
  ];
  const drep = r.votes.tallies.find((row) => row.body === 'drep')!;
  Object.assign(drep, { yesPercentage: 68, noPercentage: 32, threshold: 67 });
  const { container } = show(r);
  const panel = container.querySelector('[data-vote-participation]')!;
  const pools = panel.querySelector('[data-voting-body="spo"]')!;
  expect(pools).toHaveTextContent('Does not vote on this action');
  expect(
    pools.querySelector('[data-turnout-value], [data-vote-threshold]'),
  ).toBeNull();
  const representatives = panel.querySelector('[data-voting-body="drep"]')!;
  expect(representatives).toHaveTextContent(
    'Turnout unavailable for this snapshot',
  );
  expect(representatives).toHaveTextContent('68.0% counted as Yes');
  expect(representatives).toHaveTextContent('67% Yes required');
  expect(
    representatives.querySelector('[data-vote-support] [data-vote-threshold]'),
  ).not.toBeNull();
  const committee = panel.querySelector('[data-voting-body="committee"]')!;
  expect(committee).toHaveTextContent('75.0%');
  expect(committee).toHaveTextContent('6 of 8 eligible voters voted');
});

test('eligible zero turnout is not ineligibility and Info Actions never display a threshold', () => {
  const r = record();
  r.type = 'info';
  r.votes.bootstrapPhase = false;
  r.votes.votingBodies = ['drep', 'spo', 'committee'];
  r.votes.cast = [{ body: 'drep', yes: 0, no: 0, abstain: 0, didNotVote: 22 }];
  const { container } = show(r);
  const panel = container.querySelector('[data-vote-participation]')!;
  expect(panel).toHaveTextContent('0.0%');
  expect(panel).toHaveTextContent('0 of 22 eligible voters voted');
  expect(
    panel.querySelector('[data-vote-threshold], [data-voting-ineligible]'),
  ).toBeNull();
});

test('unknown security relevance does not claim that pools cannot vote', () => {
  const r = record();
  r.type = 'parameter-change';
  r.votes.securityRelevant = null;
  r.votes.votingBodies = ['drep', 'committee'];
  const { container } = show(r);
  const pools = container.querySelector('[data-voting-body="spo"]')!;
  expect(pools).toHaveTextContent('Voting eligibility could not be determined');
  expect(pools).not.toHaveAttribute('data-voting-ineligible');
});

test('the thresholds summary counts only eligible bodies whose Yes share reaches the threshold', () => {
  const r = record();
  r.type = 'treasury-withdrawal';
  r.votes.bootstrapPhase = false;
  r.votes.votingBodies = ['drep', 'committee'];
  const drep = r.votes.tallies.find((row) => row.body === 'drep')!;
  Object.assign(drep, { yesPercentage: 68, noPercentage: 32, threshold: 67 });
  const committee = r.votes.tallies.find((row) => row.body === 'committee')!;
  Object.assign(committee, {
    yesPercentage: 50,
    noPercentage: 50,
    threshold: (2 / 3) * 100,
  });
  const { container } = show(r);
  const panel = container.querySelector('[data-vote-participation]')!;
  expect(panel).toHaveTextContent(
    '1 of 2 voting thresholds met. Meeting them does not confirm ratification.',
  );
  expect(
    panel.querySelector('[data-voting-body="committee"]'),
  ).toHaveTextContent('66.67% Yes required');
});

test('DReps in the bootstrap phase are labelled as not counting, with no figures', () => {
  const r = record();
  r.type = 'treasury-withdrawal';
  r.votes.bootstrapPhase = true;
  r.votes.votingBodies = ['drep', 'committee'];
  const { container } = show(r);
  const representatives = container.querySelector(
    '[data-vote-participation] [data-voting-body="drep"]',
  )!;
  expect(representatives).toHaveTextContent('Does not count during bootstrap');
  expect(
    representatives.querySelector('[data-turnout-value], [data-vote-support]'),
  ).toBeNull();
});
