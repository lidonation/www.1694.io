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
const { getActionAssignment, getActionSurveys } = vi.hoisted(() => ({
  getActionAssignment: vi.fn(),
  getActionSurveys: vi.fn(),
}));
vi.mock('@/services/requests/surveyLinks', async (original) => ({
  ...(await original<object>()),
  getActionAssignment,
  getActionSurveys,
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
  getActionAssignment.mockReset().mockRejectedValue(new Error('offline'));
  getActionSurveys.mockResolvedValue([]);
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
test('reads Catalyst Explorer only for an entity linked to a Catalyst group', () => {
  const fetchMock = vi.fn(
    (..._args: unknown[]) => new Promise<Response>(() => {}),
  );
  vi.stubGlobal('fetch', fetchMock);
  const withEntity = (entity: Record<string, unknown>) => {
    const raw = structuredClone(fixture.record) as Record<string, unknown> & {
      identity: Record<string, unknown>;
    };
    raw.identity.entity = {
      status: 'unclaimed',
      logo: null,
      tie: { basis: 'public_record', recordedOn: '2026-12-17' },
      ...entity,
    };
    return governanceActionDetailRecord.parse(raw);
  };
  const catalystReads = () =>
    fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/catalyst-proposals'),
    );
  const unlinked = show(
    withEntity({ slug: 'intersect', name: 'Intersect', catalystGroup: null }),
  );
  expect(document.querySelector('[data-catalyst]')).toBeNull();
  unlinked.unmount();
  const linked = withEntity({
    slug: 'blink-labs',
    name: 'Blink Labs',
    catalystGroup: 'blinklabs-io',
  });
  expect(linked.identity.entity?.catalystGroup).toBe('blinklabs-io');
  show(linked);
  expect(
    document.querySelector('[data-catalyst-state="loading"]'),
  ).not.toBeNull();
  expect(catalystReads()).toHaveLength(1);
  vi.unstubAllGlobals();
});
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
test('Info Actions show one chart-led panel, with no legacy prose or threshold', () => {
  const r = record();
  r.status = 'voting';
  r.votes.cast = [
    {
      body: 'drep',
      yes: 0,
      no: 0,
      abstain: 0,
      didNotVote: 22,
      yesStakeLovelace: '0',
      noStakeLovelace: '0',
      abstainStakeLovelace: '0',
      didNotVoteStakeLovelace: '1000000',
    },
    { body: 'spo', yes: 0, no: 0, abstain: 0, didNotVote: 709 },
    { body: 'committee', yes: 0, no: 0, abstain: 0, didNotVote: 3 },
  ];
  show(r);
  const region = screen.getByRole('region', { name: 'Votes' });
  const votes = within(region);
  expect(votes.getByText('Ratification does not apply')).toBeVisible();
  expect(votes.getAllByText('0.00%').length).toBeGreaterThanOrEqual(3);
  expect(region.querySelectorAll('[data-turnout-plot]')).toHaveLength(3);
  expect(region.querySelector('[data-vote-threshold]')).toBeNull();
  expect(votes.queryByRole('button', { name: 'Play turnout' })).toBeNull();
  expect(region).not.toHaveTextContent(
    /No votes have been cast yet|Historical turnout is not available|Non-voter counts cover|vote on this type of action/,
  );
});

test('closed actions label non-voters without implying voting is still open', () => {
  const r = record();
  r.status = 'expired';
  r.votes.cast = [
    { body: 'committee', yes: 0, no: 0, abstain: 0, didNotVote: 3 },
  ];
  show(r);
  const votes = within(screen.getByRole('region', { name: 'Votes' }));
  expect(votes.getByText('Did not vote')).toBeVisible();
  expect(votes.queryByText('Not voted yet')).toBeNull();
});

test('committee abstentions appear in the breakdown and count toward turnout', () => {
  const r = record();
  r.votes.cast = [
    { body: 'committee', yes: 2, no: 0, abstain: 1, didNotVote: 0 },
  ];
  show(r);
  const votes = within(screen.getByRole('region', { name: 'Votes' }));
  expect(votes.getByText('3 of 3 seated members voted')).toBeVisible();
  expect(votes.getByText('Abstain').firstChild).toHaveClass(
    'bg-text-secondary',
  );
});

test('snapshot non-voters do not form a proportion with all cast DRep ballots', () => {
  const r = record();
  r.votes.cast = [{ body: 'drep', yes: 3, no: 1, abstain: 0, didNotVote: 7 }];
  const { container } = show(r);
  const drep = container.querySelector('[data-voting-body="drep"]')!;
  expect(drep).toHaveTextContent('Turnout unavailable for this snapshot');
  expect(drep.querySelector('[data-turnout-value]')).toBeNull();
});

test('unavailable votes do not imply that no ballots were cast', () => {
  const r = record();
  r.votes.cast = [];
  r.votes.votingBodies = [];
  r.votes.tallyState = 'unavailable';
  show(r);
  const votes = within(screen.getByRole('region', { name: 'Votes' }));
  expect(votes.getByText('We could not load the votes')).toBeVisible();
  expect(votes.queryByText('No votes have been cast yet.')).toBeNull();
});

test('bootstrap DReps have no chart or threshold', () => {
  const r = record();
  r.type = 'treasury-withdrawal';
  r.votes.bootstrapPhase = true;
  const { container } = show(r);
  const card = container.querySelector('[data-voting-body="drep"]')!;
  expect(card).toHaveTextContent('Does not count during bootstrap');
  expect(
    card.querySelector('[data-vote-threshold], [data-turnout-plot]'),
  ).toBeNull();
});

test('real history selects an epoch without moving the latest approval snapshot', () => {
  const r = record();
  r.type = 'treasury-withdrawal';
  r.votes.evaluationEpoch = 673;
  r.votes.bootstrapPhase = false;
  r.votes.votingBodies = ['drep', 'committee'];
  const observed = (voted: number) => ({
    eligibility: 'eligible' as const,
    status: 'observed' as const,
    eligible_voters: 22,
    voted_voters: voted,
  });
  const ineligible = {
    eligibility: 'ineligible' as const,
    status: 'ineligible' as const,
    eligible_voters: null,
    voted_voters: null,
  };
  r.turnout = {
    id: r.id,
    proposed_epoch: 672,
    closed_epoch: null,
    points: [
      {
        epoch: 672,
        cutoff: { kind: 'epoch_end', before_epoch: 673 },
        drep: observed(0),
        spo: ineligible,
        constitutional_committee: observed(2),
      },
      {
        epoch: 673,
        cutoff: { kind: 'indexed_tip', slot: 1, block_hash: 'a'.repeat(64) },
        drep: observed(17),
        spo: ineligible,
        constitutional_committee: observed(4),
      },
    ],
  };
  const { container } = show(r);
  expect(screen.getByText('77.27%')).toBeVisible();
  expect(screen.getByText('Approval snapshot · Epoch 673')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Play turnout' }));
  expect(
    container.querySelector('[data-voting-body="drep"] [data-turnout-value]'),
  ).toHaveTextContent('0.00%');
  expect(screen.getByText('End of epoch 672')).toBeVisible();
  expect(screen.getByText('Approval snapshot · Epoch 673')).toBeVisible();
  expect(
    container.querySelector('[data-voting-body="spo"] [data-turnout-plot]'),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Pause turnout' }));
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

test('an enacted action says whether it still applies and links to what changed it', async () => {
  const other = {
    id: 'gov_action1cadmygtqv6r64pvwezw859wg36wpwp209cz94cc7ej9fdp7dyphqq58n5ur',
    title: 'Restore the committee',
  };
  const untitled = {
    id: 'gov_action1eqhnsdyf3exhp5mqt7sdjtl7xy69wqg8tvg854psns2jt72cra3qqrcnr8r',
    title: null,
  };
  const enacted = (force: unknown) =>
    show(
      governanceActionDetailRecord.parse({
        ...structuredClone(fixture.record),
        status: 'enacted',
        force,
      }),
    );
  const relation = (name: string) =>
    document.querySelector(`[data-relation="${name}"]`);

  const partly = enacted({
    state: 'partially_in_force',
    replacedBy: [other],
    replaces: [
      { ...untitled, effect: 'repeals' },
      { ...other, effect: 'amends' },
    ],
  });
  expect(document.querySelector('[data-step-note]')).toHaveTextContent(
    'This action is still partly in force.',
  );
  expect(relation('partlyReplacedBy')).toHaveTextContent('Partly replaced by');
  expect(
    within(relation('partlyReplacedBy') as HTMLElement).getByRole('link', {
      name: other.title,
    }),
  ).toHaveAttribute('href', `/en/cardano-governance-actions/${other.id}`);
  // Without a title the link still names the action.
  expect(
    within(relation('replaces') as HTMLElement).getByRole('link'),
  ).toHaveAccessibleName(/^gov_action1/);
  expect(relation('partlyReplaces')).toHaveTextContent(other.title);
  await expectNoAxeViolations(
    document.querySelector(
      'section[aria-labelledby="action-status-title"]',
    ) as HTMLElement,
  );
  partly.unmount();

  const replaced = enacted({
    state: 'not_in_force',
    replacedBy: [other],
    replaces: [],
  });
  expect(document.querySelector('[data-step-note]')).toHaveTextContent(
    'This action is no longer in force.',
  );
  expect(relation('replacedBy')).toHaveTextContent('Replaced by');
  replaced.unmount();

  const newest = enacted({ state: 'in_force', replacedBy: [], replaces: [] });
  expect(document.querySelector('[data-step-note]')).toHaveTextContent(
    'This action is still in force.',
  );
  expect(document.querySelector('[data-related-actions]')).toBeNull();
  newest.unmount();

  enacted(null);
  expect(document.querySelector('[data-step-note]')).toBeNull();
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

test.each([
  ['delegator', true],
  ['drep', false],
] as const)('invites a signed-in %s to the poll: %s', async (role, invited) => {
  signIn(role);
  getActionAssignment.mockResolvedValue({
    drep: null,
    stakeholder: { txHash: 'b'.repeat(64), index: 0, source: 'platform' },
    spo: null,
    committee: null,
  });
  show(openTreasury());
  await screen.findByRole('link', { name: /^Stakeholders view on gov action/ });
  await screen.findByText('Sentiment unavailable');
  expect(Boolean(screen.queryByRole('link', { name: 'Share your view' }))).toBe(
    invited,
  );
  expect(getActionAssignment).toHaveBeenCalledOnce();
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
  expect(representatives).toHaveTextContent('68.00% counted as Yes');
  expect(representatives).toHaveTextContent('67.00% Yes required');
  expect(
    representatives.querySelector('[data-vote-support] [data-vote-threshold]'),
  ).not.toBeNull();
  const committee = panel.querySelector('[data-voting-body="committee"]')!;
  expect(committee).toHaveTextContent('75.00%');
  expect(committee).toHaveTextContent('6 of 8 seated members voted');
});

test('shows a labeled fallback threshold without declaring it met', () => {
  const r = record();
  r.type = 'treasury-withdrawal';
  r.votes.votingBodies = ['drep', 'committee'];
  const drep = r.votes.tallies.find((row) => row.body === 'drep')!;
  Object.assign(drep, {
    yesPercentage: 68,
    noPercentage: 32,
    threshold: null,
    fallbackThreshold: 67,
  });
  const { container } = show(r);
  const card = container.querySelector('[data-voting-body="drep"]')!;
  expect(card).toHaveTextContent('67.00% Yes required (fallback)');
  expect(card).not.toHaveTextContent(/met|short/i);
  expect(card.querySelector('[data-vote-threshold]')).not.toBeNull();
});

test('NCL Info Actions show the constitutional DRep threshold even when votes are unavailable', () => {
  const r = record();
  r.type = 'info';
  r.isNetChangeLimit = true;
  r.votes.cast = [];
  r.votes.votingBodies = [];
  r.votes.tallyState = 'unavailable';
  const { container } = show(r);
  const panel = container.querySelector('[data-vote-participation]')!;
  expect(panel).toHaveTextContent(
    'Net Change Limit: more than 50% of active DRep voting stake must vote Yes',
  );
  expect(panel).toHaveTextContent('Ratification does not apply');
  expect(panel.querySelector('[data-vote-threshold]')).toBeNull();
});

test('NCL Info Actions mark 50% of non-abstaining DRep stake on the ballot chart', () => {
  const r = record();
  r.type = 'info';
  r.isNetChangeLimit = true;
  r.votes.bootstrapPhase = false;
  r.votes.votingBodies = ['drep', 'spo', 'committee'];
  r.votes.cast = [
    {
      body: 'drep',
      yes: 1,
      no: 1,
      abstain: 1,
      didNotVote: 1,
      yesStakeLovelace: '100',
      noStakeLovelace: '200',
      abstainStakeLovelace: '200',
      didNotVoteStakeLovelace: '500',
    },
    {
      body: 'spo',
      yes: 1,
      no: 0,
      abstain: 0,
      didNotVote: 1,
      yesStakeLovelace: '100',
      noStakeLovelace: '0',
      abstainStakeLovelace: '0',
      didNotVoteStakeLovelace: '100',
    },
  ] as typeof r.votes.cast;
  const { container } = show(r);
  const marker = container.querySelector<HTMLElement>(
    '[data-voting-body="drep"] [data-ballot-threshold]',
  )!;
  // 50% of the 800 non-abstaining lovelace, drawn on a 1000-lovelace bar.
  expect(marker.style.insetInlineStart).toContain('40%');
  expect(
    container.querySelector('[data-voting-body="spo"] [data-ballot-threshold]'),
  ).toBeNull();
});

test('eligible zero turnout is not ineligibility and ordinary Info Actions never display a threshold', () => {
  const r = record();
  r.type = 'info';
  r.votes.bootstrapPhase = false;
  r.votes.votingBodies = ['drep', 'spo', 'committee'];
  r.votes.cast = [{ body: 'drep', yes: 0, no: 0, abstain: 0, didNotVote: 22 }];
  const { container } = show(r);
  const panel = container.querySelector('[data-vote-participation]')!;
  expect(panel).toHaveTextContent('0.00%');
  expect(panel).toHaveTextContent('0 of 22 active DReps voted');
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

test('ballot split draws a chart for every body with known ballots, even without non-voter counts', () => {
  const r = record();
  r.type = 'treasury-withdrawal';
  r.votes.cast = [
    {
      body: 'drep',
      yes: 3,
      no: 1,
      abstain: 1,
      didNotVote: 7,
      yesStakeLovelace: '600',
      noStakeLovelace: '100',
      abstainStakeLovelace: '100',
      didNotVoteStakeLovelace: '200',
    },
    {
      body: 'committee',
      yes: 6,
      no: 0,
      abstain: 0,
      didNotVote: null,
      yesStakeLovelace: null,
      noStakeLovelace: null,
      abstainStakeLovelace: null,
      didNotVoteStakeLovelace: null,
    },
  ];
  const { container } = show(r);
  const drep = container.querySelector(
    '[data-voting-body="drep"] [data-ballot-chart]',
  )!;
  expect(drep).toHaveAttribute('aria-hidden', 'true');
  expect(drep.querySelector('[data-ballot-segment="0"]')).toHaveStyle({
    width: '60%',
  });
  expect(drep.querySelector('[data-ballot-segment="3"]')).toHaveStyle({
    width: '20%',
  });
  const committee = container.querySelector(
    '[data-voting-body="committee"] [data-ballot-chart]',
  )!;
  expect(committee.querySelectorAll('[data-ballot-segment]')).toHaveLength(1);
  expect(committee.querySelector('[data-ballot-segment="0"]')).toHaveStyle({
    width: '100%',
  });
});

test('committee and SPO ballot charts mark their Yes threshold', () => {
  const r = record();
  r.type = 'hard-fork';
  r.votes.bootstrapPhase = false;
  r.votes.votingBodies = ['drep', 'spo', 'committee'];
  r.votes.tallies = [
    { body: 'spo', threshold: 51, yesPercentage: 50, noPercentage: 50 },
    { body: 'committee', threshold: null, fallbackThreshold: 66.67 },
  ] as typeof r.votes.tallies;
  r.votes.cast = [
    {
      body: 'spo',
      yes: 1,
      no: 1,
      abstain: 1,
      didNotVote: 1,
      yesStakeLovelace: '100',
      noStakeLovelace: '100',
      abstainStakeLovelace: '200',
      didNotVoteStakeLovelace: '600',
    },
    {
      body: 'committee',
      yes: 2,
      no: 1,
      abstain: 0,
      didNotVote: null,
      yesStakeLovelace: null,
      noStakeLovelace: null,
      abstainStakeLovelace: null,
      didNotVoteStakeLovelace: null,
    },
  ] as typeof r.votes.cast;
  const { container } = show(r);
  const at = (body: string) =>
    container.querySelector<HTMLElement>(
      `[data-voting-body="${body}"] [data-ballot-threshold]`,
    )?.style.insetInlineStart;
  // 51% of 800 non-abstaining lovelace on a 1000-lovelace bar.
  expect(at('spo')).toContain('40.8%');
  // Unknown non-voters: the bar spans the 3 cast votes.
  expect(at('committee')).toContain('66.67%');
});
