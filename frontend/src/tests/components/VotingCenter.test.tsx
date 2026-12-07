import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  VotingCenter,
  VotingCenterAction,
} from '@/components/votingCenter/VotingCenter';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { saveDraft } from '@/lib/votingCenter';
import en from '../../../messages/en.json';
import { expectNoAxeViolations } from './ui/helpers';

const api = vi.hoisted(() => ({
  session: null as null | { role: string; credential: string },
  get: vi.fn(),
  delete: vi.fn(),
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { get: api.get, delete: api.delete },
}));
/** A failed API call as axios rejects it. */
const failed = (status: number) => ({
  isAxiosError: true,
  response: { status },
});
vi.mock('@/hooks/usePreferences', () => ({
  usePreferences: () => ({
    preferences: {
      adaAmounts: 'short',
      dates: 'date',
      explorer: 'cardanoscan',
    },
  }),
}));
vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceActionDetail: () =>
    Promise.resolve({
      kind: 'ok',
      data: {
        votes: {
          votingBodies: ['drep', 'committee'],
          securityRelevant: false,
          bootstrapPhase: false,
          tallyState: 'open',
          evaluationEpoch: 612,
          tallies: [
            {
              body: 'drep',
              yes: 3,
              no: 1,
              abstain: 0,
              yesStakeLovelace: '1',
              noStakeLovelace: '1',
              abstainStakeLovelace: '0',
              yesPercentage: 58.2,
              noPercentage: 21.4,
              threshold: 67,
              membersSeated: null,
              seatedYes: null,
              seatedNo: null,
              seatedAbstain: null,
              availability: [],
            },
            {
              body: 'committee',
              yes: 2,
              no: 0,
              abstain: 0,
              yesStakeLovelace: null,
              noStakeLovelace: null,
              abstainStakeLovelace: null,
              yesPercentage: 66.7,
              noPercentage: 0,
              threshold: 66.67,
              membersSeated: 3,
              seatedYes: 2,
              seatedNo: 0,
              seatedAbstain: 0,
              availability: [],
            },
          ],
        },
      },
    }),
}));

const drep = 'drep1yfixture';
const hash = (n: number) => n.toString(16).padStart(64, '0');
const signals = (count: number, yes: number, no: number) => ({
  count,
  yes,
  no,
  abstain: count - yes - no,
  lead: yes > no ? 'yes' : 'no',
  tooClose: false,
});
const action = (n: number, extra: object) => ({
  action: `${hash(n)}#0`,
  title: `Action ${n}`,
  type: 'treasury-withdrawal',
  submittedAt: '2026-12-01T00:00:00Z',
  expiryEpoch: 612 + n,
  closesAt: `2026-12-0${5 + n}T00:00:00Z`,
  signals: signals(0, 0, 0),
  vote: null,
  status: { kind: 'open' },
  ...extra,
});
const queue = {
  drep: {
    id: drep,
    name: 'Kijani Governance',
    delegators: 412,
    stakeLovelace: '18400000000000',
  },
  epoch: 613,
  actions: [
    action(1, { signals: signals(96, 59, 29) }),
    action(2, {}),
    action(3, {
      signals: signals(171, 118, 41),
      vote: {
        choice: 'no',
        txHash: hash(9),
        epoch: 612,
        castAt: '2026-12-05T10:00:00Z',
      },
      status: { kind: 'changed', vote: 'no', lean: 'yes' },
    }),
  ],
};
const review = {
  ...queue.actions[0],
  survey: {
    txHash: hash(7),
    index: 0,
    source: 'platform',
    title: 'Signal',
    endEpoch: 613,
  },
  treasury: {
    withdrawalLovelace: '1240000000000',
    treasuryLovelace: '1520000000000000',
    treasuryEpoch: 612,
  },
};

beforeEach(() => {
  api.get.mockImplementation((url: string) => {
    if (url === '/auth/governance/session')
      return api.session
        ? Promise.resolve({ data: api.session })
        : Promise.reject(failed(401));
    if (url === '/voting-center/queue') return Promise.resolve({ data: queue });
    if (url.endsWith('/review')) return Promise.resolve({ data: review });
    return Promise.reject(new Error(`unexpected ${url}`));
  });
});
afterEach(() => {
  localStorage.clear();
  api.session = null;
  vi.clearAllMocks();
});

function renderPage(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="UTC"
        now={new Date('2026-12-05T00:00:00Z')}
      >
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

test('a DRep session sees the queue closing soonest first with each status', async () => {
  api.session = { role: 'drep', credential: drep };
  saveDraft(drep, `${hash(1)}#0`, 'yes');
  const { container } = renderPage(<VotingCenter />);
  const table = await screen.findByRole('table', {
    name: 'Live actions you can vote on',
  });
  const rows = within(table).getAllByRole('row').slice(1);
  expect(rows.map((row) => within(row).getByRole('link').textContent)).toEqual([
    'Action 1',
    'Action 2',
    'Action 3',
  ]);
  expect(within(rows[0]).getByText('Drafting')).toBeInTheDocument();
  expect(within(rows[0]).getByText('96 of 412 signalled')).toBeInTheDocument();
  expect(
    within(rows[0]).getByText('Yes leads, 61.5% by headcount'),
  ).toBeInTheDocument();
  expect(within(rows[1]).getByText('Not started')).toBeInTheDocument();
  expect(within(rows[1]).getByText('No signals yet')).toBeInTheDocument();
  expect(within(rows[2]).getByText('Changed')).toBeInTheDocument();
  expect(
    within(rows[2]).getByText('You voted No. Your delegators now lean Yes.'),
  ).toBeInTheDocument();
  expect(within(rows[0]).getByRole('link')).toHaveAttribute(
    'href',
    `/en/voting-center/actions/${canonicalGovernanceActionId(`${hash(1)}#0`)}`,
  );
  expect(
    screen.getByText(/Kijani Governance · 412 delegators/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Vote on several' }),
  ).toBeDisabled();
  await expectNoAxeViolations(container);
});

test('a delegator session keeps the sign-in at the Voting Center and never reads the queue', async () => {
  api.session = { role: 'delegator', credential: 'stake_test1fixture' };
  renderPage(<VotingCenter />);
  expect(
    await screen.findByRole('heading', { name: 'Voting Center' }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Browser wallet')).toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalledWith(
    '/voting-center/queue',
    expect.anything(),
  );
});

test.each([
  [
    { role: 'delegator', credential: 'stake_test1fixture' },
    'This wallet is not a registered DRep',
  ],
  [null, 'Sign in with a DRep key'],
])(
  'an action review refuses a non-DRep session (%o)',
  async (session, title) => {
    api.session = session;
    const id = canonicalGovernanceActionId(`${hash(1)}#0`)!;
    renderPage(<VotingCenterAction id={id} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: title }),
    ).toBeInTheDocument();
    if (session)
      expect(
        screen.getByRole('link', {
          name: 'To signal on actions as a delegator, go to the Voting Center.',
        }),
      ).toHaveAttribute('href', '/en/voting-center');
    expect(
      api.get.mock.calls.some(([url]) => String(url).includes('/review')),
    ).toBe(false);
  },
);

test('the review shows the action, its survey source and a sticky vote card that keeps the choice on this device', async () => {
  api.session = { role: 'drep', credential: drep };
  const id = canonicalGovernanceActionId(`${hash(1)}#0`)!;
  const { container } = renderPage(<VotingCenterAction id={id} />);
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Action 1' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { level: 2, name: 'The action' }),
  ).toBeInTheDocument();
  expect(screen.getByText('Published by 1694.io')).toBeInTheDocument();
  expect(
    screen.getByText(
      'The action links no survey and none was pinned, so 1694.io published one. It ends with the action, at the end of epoch 613.',
    ),
  ).toBeInTheDocument();
  expect(
    await screen.findByText(
      /DReps 67% · Constitutional Committee 66\.67%\. Stake pools do not vote on this type\./,
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/leaves the treasury: 0\.08% of/),
  ).toBeInTheDocument();
  const card = container.querySelector('[data-vote-card]')!;
  expect(card.className).toContain('lg:sticky');
  const heading = screen.getByRole('heading', { level: 2, name: 'Your vote' });
  fireEvent.click(screen.getByRole('button', { name: 'Go to your vote' }));
  expect(heading).toHaveFocus();
  fireEvent.click(screen.getByRole('radio', { name: 'No' }));
  expect(screen.getByRole('status')).toHaveTextContent(
    'Choice saved on this device',
  );
  expect(
    localStorage.getItem(`1694.votingCenter.choice.v1:${drep}:${hash(1)}#0`),
  ).toBe('"no"');
  expect(
    screen.getByRole('button', { name: 'Review and vote' }),
  ).toBeDisabled();
  await expectNoAxeViolations(container);
});

test('an action review whose session check fails offers to try again instead of a sign-in', async () => {
  api.get.mockImplementation(() => Promise.reject(failed(503)));
  renderPage(
    <VotingCenterAction id={canonicalGovernanceActionId(`${hash(1)}#0`)!} />,
  );
  expect(
    await screen.findByText('We could not load this action'),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  expect(screen.queryByText('Sign in with a DRep key')).not.toBeInTheDocument();
});

test('a Voting Center whose session check fails offers to try again instead of a sign-in', async () => {
  api.get.mockImplementation(() => Promise.reject(failed(503)));
  renderPage(<VotingCenter />);
  expect(
    await screen.findByText('We could not load the live actions'),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  expect(screen.queryByLabelText('Browser wallet')).not.toBeInTheDocument();
});

test('a queue that fails to load can be read again', async () => {
  api.session = { role: 'drep', credential: drep };
  const read = api.get.getMockImplementation()!;
  let refuse = true;
  api.get.mockImplementation((url: string) =>
    url === '/voting-center/queue' && refuse
      ? Promise.reject(failed(503))
      : read(url),
  );
  renderPage(<VotingCenter />);
  expect(
    await screen.findByText('We could not load the live actions'),
  ).toBeInTheDocument();
  refuse = false;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(
    await screen.findByRole('table', { name: 'Live actions you can vote on' }),
  ).toBeInTheDocument();
});

test('an empty queue says so and links to the DRep profile', async () => {
  api.session = { role: 'drep', credential: drep };
  const read = api.get.getMockImplementation()!;
  api.get.mockImplementation((url: string) =>
    url === '/voting-center/queue'
      ? Promise.resolve({ data: { ...queue, actions: [] } })
      : read(url),
  );
  renderPage(<VotingCenter />);
  expect(
    await screen.findByRole('heading', { level: 2, name: 'No live actions' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Open my DRep profile' }),
  ).toHaveAttribute('href', `/en/dreps/${drep}`);
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

test('a review of an action that is no longer live shows it as closed', async () => {
  api.session = { role: 'drep', credential: drep };
  const read = api.get.getMockImplementation()!;
  api.get.mockImplementation((url: string) =>
    url.endsWith('/review') ? Promise.reject(failed(404)) : read(url),
  );
  const id = canonicalGovernanceActionId(`${hash(1)}#0`)!;
  renderPage(<VotingCenterAction id={id} />);
  expect(await screen.findByText('This action is closed')).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Read the full action' }),
  ).toHaveAttribute('href', expect.stringContaining(id));
  expect(
    screen.getByRole('link', { name: 'Back to the queue' }),
  ).toHaveAttribute('href', '/en/voting-center');
  expect(
    screen.queryByRole('button', { name: 'Try again' }),
  ).not.toBeInTheDocument();
});

test('signing out shows the sign-in; a failed sign-out keeps what the server still holds', async () => {
  api.session = { role: 'drep', credential: drep };
  api.delete.mockRejectedValueOnce(failed(503));
  renderPage(<VotingCenter />);
  await screen.findByRole('table', { name: 'Live actions you can vote on' });
  const sessionReads = () =>
    api.get.mock.calls.filter(([url]) => url === '/auth/governance/session')
      .length;
  expect(sessionReads()).toBe(1);
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign out / switch wallet' }),
  );
  await vi.waitFor(() => expect(sessionReads()).toBe(2));
  expect(
    screen.getByRole('table', { name: 'Live actions you can vote on' }),
  ).toBeInTheDocument();
  api.delete.mockResolvedValueOnce({});
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign out / switch wallet' }),
  );
  expect(await screen.findByLabelText('Browser wallet')).toBeInTheDocument();
});
