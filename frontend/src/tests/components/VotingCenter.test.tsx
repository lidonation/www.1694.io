import { walkBatch } from './votingCenter/walkBatch';
import * as governanceSession from '@/auth/governanceSession';
import {
  readVoteReceipt,
  writeVoteReceipt,
} from '@/lib/votingCenterVoteReceipt';
import type { BallotEntry } from '@/services/requests/votingCenterBallot';
import { addressHexToBech32, drepKeyHashToBech32 } from '@/lib/cardano/address';
import { AuthMethod } from '../../../types/auth';
import { blake2bHex } from 'blakejs';
import { drepVote } from '@/lib/cardano/governance';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { constitutionChecklistV1 } from '@/lib/votingCenter/constitutionChecklist.v1';
import {
  readPublishedRationaleAnchor,
  readRationaleDraft,
  saveRationaleDraft,
} from '@/lib/votingCenterRationale';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  VotingCenter,
  VotingCenterAction,
} from '@/components/votingCenter/VotingCenter';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import VotePage from '@/app/[locale]/voting-center/vote/page';
import { VotingCenterEntry } from '@/components/votingCenter/VotingCenterEntry';
import { RoleSignInHost } from '@/components/roles/RoleSignInModal';
import {
  getRoleMenuState,
  resetRoleMenuForTests,
  startRoleSignIn,
} from '@/components/roles/roleMenu';

import en from '../../../messages/en.json';
import { expectNoAxeViolations } from './ui/helpers';

vi.mock('@/constants', async (original) => ({
  ...(await original<typeof import('@/constants')>()),
  CONFIGURED_NETWORK_ID: 0,
}));

const api = vi.hoisted(() => ({
  session: null as null | {
    role: string;
    credential: string;
    [field: string]: unknown;
  },
  get: vi.fn(),
  put: vi.fn(),
  ballot: [] as BallotEntry[],
  delete: vi.fn(),
  post: vi.fn(),
  owner: null as string | null,
  account: null as null | { stake: string; method: string; wallet?: object },
  requestSignIn: vi.fn(),
  getNote: vi.fn(),
  serverSession: null as null | { expiresAt: string },
  push: vi.fn(),
  queueFailure: false,
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ replace: vi.fn(), push: api.push, prefetch: vi.fn() }),
  usePathname: () => '/en/dreps',
  useParams: () => ({ locale: 'en' }),
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { get: api.get, put: api.put, delete: api.delete, post: api.post },
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: Boolean(api.owner || api.account),
    isAuthenticating: false,
    activeProvider: api.account?.method,
    walletApi: api.account?.wallet,
    accountInfo: {
      stakeKeyBech32: api.account?.stake,
      dRepInfo: { dRepIdBech32: api.owner },
    },
    requestSignIn: api.requestSignIn,
    serverSession: api.serverSession,
  }),
}));
vi.mock('@/services/requests/getRationaleNotes', () => ({
  getRationaleNote: api.getNote,
  getRationaleNotes: vi.fn().mockResolvedValue({
    notes: [
      {
        id: 8,
        title: 'Private note',
        sharing: 'myself',
        createdAt: '2026-12-01T00:00:00Z',
      },
    ],
    nextCursor: null,
  }),
}));
/** A failed API call as axios rejects it. */
const failed = (status: number) => ({
  isAxiosError: true,
  response: { status },
});
vi.mock('@/hooks/usePreferences', async (importActual) => {
  const actual = await importActual<typeof import('@/hooks/usePreferences')>();
  return {
    usePreferences: () => {
      const store = actual.usePreferences();
      return {
        ...store,
        preferences: {
          ...store.preferences,
          adaAmounts: 'short',
          dates: 'date',
          explorer: 'cardanoscan',
        },
      };
    },
  };
});
vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceActions: async () => ({
    kind: 'ok',
    data: {
      totalItems: 1,
      totalPages: 1,
      data: [
        {
          id: 'public-action',
          title: 'Public action',
          type: 'info',
          expirationEpoch: 620,
          expirationDate: null,
        },
      ],
    },
  }),
  getGovernanceActionDetail: (id: string) =>
    Promise.resolve({
      kind: 'ok',
      data: {
        id,
        identity: { entity: { slug: 'sample', name: 'Sample entity' } },
        anchor: { state: 'match', abstract: `Ask ${id}` },
        treasury: {
          withdrawalsAvailability: 'measured',
          withdrawals: [{ amountLovelace: '2000000' }],
        },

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

function constitutionHistory(hash = constitutionChecklistV1.anchorHash) {
  return {
    network: CONFIGURED_NETWORK,
    ledgerStatus: 'unmatched',
    inForceVersionId: null,
    ledgerConstitution: {
      anchor: { url: 'https://example.test/constitution', hash },
      guardrailsScriptHash: null,
    },
    versions: [],
  };
}

function setSavedChoice(
  _credential: string,
  action: string,
  choice: BallotEntry['choice'],
) {
  api.ballot = [
    ...api.ballot.filter((entry) => entry.action !== action),
    {
      action,
      choice,
      rationale: null,
      includeSurvey: true,
      inBallot: true,
      removedReason: null,
    },
  ];
}
function savedChoice(_credential: string, action: string) {
  const entry = api.ballot.find((entry) => entry.action === action);
  return entry?.inBallot ? entry.choice : null;
}
function planResponse(body: { votes: object[] }) {
  return {
    data: {
      groups: [
        {
          size: 900,
          maxTxSize: 16384,
          overheadBytes: 300,
          voteBytes: body.votes.map(() => 600 / body.votes.length),
          feeLovelace: '200000',
          votes: body.votes.map((vote) => ({ ...vote, survey: null })),
        },
      ],
    },
  };
}
const testLocks = {
  request: async (
    _name: string,
    _options: unknown,
    run: (lock: object) => unknown,
  ) => run({}),
};
const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
function ballotBuild(body: { votes: object[] }) {
  const response = planResponse(body);
  return {
    data: {
      remaining: 7,
      groups: response.data.groups.map((group) => ({
        ...group,
        draft: {
          mode: 'sponsored',
          txHash: hash(100),
          unsignedTx: 'cafe',
          feeLovelace: '200000',
        },
      })),
    },
  };
}
beforeEach(() => {
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: testLocks,
  });
  api.ballot = [];
  api.put.mockImplementation(async (url: string, value: object) => {
    if (url.endsWith('/rationale-draft')) {
      const action = decodeURIComponent(url.split('/').at(-2)!);
      const { text, checklist } = value as {
        text: string;
        checklist?: BallotEntry['rationaleChecklist'];
      };
      const draft = text.trim() ? text : null;
      api.ballot = api.ballot.map((entry) =>
        entry.action === action
          ? {
              ...entry,
              rationaleDraft: draft,
              rationaleChecklist:
                checklist === undefined ? entry.rationaleChecklist : checklist,
              rationale:
                (entry.rationaleDraft ?? null) === draft
                  ? entry.rationale
                  : null,
            }
          : entry,
      );
      return { data: { entries: api.ballot } };
    }
    const action = decodeURIComponent(url.split('/').at(-1)!);
    const kept = api.ballot.find((entry) => entry.action === action);
    api.ballot = [
      ...api.ballot.filter((entry) => entry.action !== action),
      {
        action,
        rationaleDraft: kept?.rationaleDraft ?? null,
        ...value,
        removedReason: null,
      } as BallotEntry,
    ];
    return { data: { entries: api.ballot } };
  });
  api.post.mockImplementation(async (url: string, body) => {
    if (url.endsWith('/plan')) return planResponse(body);
    if (url.endsWith('/build-ballot')) return ballotBuild(body);
    if (url.endsWith('/remove')) {
      const action = decodeURIComponent(url.split('/').at(-2)!);
      api.ballot = api.ballot.map((entry) =>
        entry.action === action &&
        entry.choice === body.choice &&
        entry.includeSurvey === body.includeSurvey &&
        entry.inBallot === body.inBallot &&
        JSON.stringify(entry.rationale) === JSON.stringify(body.rationale)
          ? { ...entry, inBallot: false }
          : entry,
      );
      return { data: { entries: api.ballot } };
    }
    throw new Error(`unexpected ${url}`);
  });
  api.get.mockImplementation((url: string) => {
    if (url === '/voting-center/ballot')
      return Promise.resolve({ data: { entries: api.ballot } });
    if (url === '/constitution')
      return Promise.resolve({ data: constitutionHistory() });
    if (url === '/auth/governance/session')
      return api.session
        ? Promise.resolve({ data: api.session })
        : Promise.reject(failed(401));
    if (url === '/auth/governance/roles') return Promise.resolve({ data: [] });
    if (url === '/voting-center/role-votes/queue/read')
      return Promise.resolve({
        data: {
          totalLive: 3,
          pool:
            api.session?.role === 'committee'
              ? null
              : {
                  name: 'Kijani Pool',
                  ticker: 'KIJA',
                  delegators: 1204,
                  stakeLovelace: '31700000000000',
                },
          actions: [
            {
              action: queue.actions[0].action,
              title: 'The pool votes on this',
              type: 'info_action',
              expiryEpoch: 614,
              closesAt: null,
              vote: 'yes',
              signals: {
                count: 133,
                counts: { yes: 91, no: 42, abstain: 0 },
                measuredAmong: 892,
                tooClose: false,
              },
            },
          ],
        },
      });
    if (url === '/voting-center/role-votes/queue')
      return Promise.resolve({ data: { actions: queue.actions } });
    if (url === '/voting-center/queue')
      return api.queueFailure
        ? Promise.reject(failed(503))
        : Promise.resolve({ data: queue });
    if (url.endsWith('/review')) return Promise.resolve({ data: review });
    return Promise.reject(new Error(`unexpected ${url}`));
  });
});
afterEach(() => {
  if (originalLocks) Object.defineProperty(navigator, 'locks', originalLocks);
  else Reflect.deleteProperty(navigator, 'locks');
  localStorage.clear();
  api.session = null;
  api.owner = null;
  api.account = null;
  api.serverSession = null;
  api.queueFailure = false;
  resetRoleMenuForTests();
  api.getNote.mockReset();
  api.post.mockReset();
  vi.clearAllMocks();
});

function renderPage(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <NextIntlClientProvider
          locale="en"
          messages={en}
          timeZone="UTC"
          now={new Date('2026-12-05T00:00:00Z')}
        >
          {children}
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

test('a visitor can read public actions before selecting a voting role', async () => {
  renderPage(<VotingCenterEntry />);
  expect(
    await screen.findByRole('link', { name: 'Public action' }),
  ).toHaveAttribute(
    'href',
    expect.stringContaining('/cardano-governance-actions/public-action'),
  );
  expect(
    screen.queryByRole('button', { name: 'Sign into one or more roles' }),
  ).not.toBeInTheDocument();
  expect(
    within(screen.getByRole('table')).getAllByRole('columnheader'),
  ).toHaveLength(2);
  expect(
    screen.queryByRole('button', { name: 'What it asks for' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cast votes' }));
  expect(api.push).toHaveBeenCalledWith('/en/voting-center/vote');
  expect(api.post).not.toHaveBeenCalled();
});

test('direct vote entry asks visitors to choose a role and lets them return to read view', async () => {
  renderPage(<VotePage />);
  expect(
    await screen.findByRole('button', { name: 'Sign into one or more roles' }),
  ).toBeVisible();
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Read view' }));
  expect(api.push).toHaveBeenCalledWith('/en/voting-center');
  expect(api.post).not.toHaveBeenCalled();
});

test('a DRep with a matching site wallet can still use the browser-wallet ballot', async () => {
  const credential = drepKeyHashToBech32('11'.repeat(28));
  api.session = { role: 'drep', credential };
  api.owner = credential;
  api.account = { stake, method: AuthMethod.HOT_WALLET, wallet: {} };
  const { rerender } = renderPage(<VotingCenterEntry />);
  const table = await screen.findByRole('table', {
    name: 'Live actions you can vote on',
  });
  expect(within(table).getAllByRole('columnheader')).toHaveLength(4);
  expect(within(table).getAllByRole('rowheader')).toHaveLength(3);
  expect(within(table).getByRole('link', { name: 'Action 3' })).toHaveAttribute(
    'href',
    `/en/cardano-governance-actions/${canonicalGovernanceActionId(queue.actions[2].action)}`,
  );
  expect(screen.getByText('96 of 412 signalled')).toBeVisible();
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cast votes' }));
  expect(api.push).toHaveBeenCalledWith('/en/voting-center/vote');
  rerender(<VotePage />);
  expect(
    await screen.findByRole('navigation', {
      name: 'Live actions you can vote on',
    }),
  ).toBeVisible();
  expect((await screen.findAllByRole('radio')).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: 'Read view' }));
  expect(api.push).toHaveBeenCalledWith('/en/voting-center');
  rerender(<VotingCenterEntry />);
  expect(
    await screen.findByRole('button', { name: 'Cast votes' }),
  ).toBeVisible();
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
});

test('a DRep-only session can read live actions and open Cast votes even if its read queue fails', async () => {
  api.session = { role: 'drep', credential: drep };
  api.queueFailure = true;
  const { rerender } = renderPage(<VotingCenterEntry />);
  await screen.findByText(en.votingCenter.failed.title);
  expect(
    await screen.findByRole('link', { name: 'Public action' }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cast votes' }));
  expect(api.push).toHaveBeenCalledWith('/en/voting-center/vote');
  rerender(<VotePage />);
  expect(await screen.findByRole('radio', { name: 'Yes' })).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/voting-center/role-votes/queue');
  expect(api.requestSignIn).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Read view' }));
  expect(api.push).toHaveBeenCalledWith('/en/voting-center');
  rerender(<VotingCenterEntry />);
  expect(
    await screen.findByRole('link', { name: 'Public action' }),
  ).toBeVisible();
});

test('a DRep-only browser wallet can switch to its normal casting flow without site sign-in', async () => {
  api.session = { role: 'drep', credential: drep };
  const { rerender } = renderPage(<VotingCenterEntry />);
  await screen.findByRole('table', {
    name: 'Live actions you can vote on',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cast votes' }));
  expect(api.push).toHaveBeenCalledWith('/en/voting-center/vote');
  rerender(<VotePage />);
  expect(await screen.findByRole('radio', { name: 'Yes' })).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign with your browser wallet' }),
  );
  expect((await screen.findAllByRole('radio')).length).toBeGreaterThan(0);
  expect(api.requestSignIn).not.toHaveBeenCalled();
});

const limit = vi.hoisted(() => ({
  amount: '10000000',
  firstEpoch: 610,
  lastEpoch: 620,
  inForce: true,
}));
vi.mock('@/services/requests/getTreasuryAnalytics', () => ({
  getTreasuryAnalytics: async () => ({
    netChangeLimit: { status: 'complete', data: { ...limit } },
  }),
}));

test.each([
  ['10000000', true],
  ['Infinity', false],
  ['0', false],
] as const)(
  'combined request shares require a valid limit: %s',
  async (amount, valid) => {
    limit.amount = amount;
    api.session = { role: 'drep', credential: drep };
    setSavedChoice(drep, `${hash(2)}#0`, 'yes');
    renderPage(<VotingCenter />);
    const combined = (
      await screen.findByText('Combined requests including this one')
    ).closest('strong');
    if (valid)
      await vi.waitFor(() => expect(combined).toHaveTextContent('40% of NCL'));
    else expect(combined).not.toHaveTextContent('of NCL');
  },
);

test('the builder omits a recorded vote, includes its replacement and drops a reversal', async () => {
  api.session = { role: 'drep', credential: drep };
  setSavedChoice(drep, queue.actions[2].action, 'no');
  renderPage(<VotingCenter />);
  await screen.findByRole('navigation', {
    name: 'Live actions you can vote on',
  });
  fireEvent.click(screen.getByRole('combobox', { name: /Status/ }));
  fireEvent.click(
    await screen.findByRole('option', { name: /All live actions/ }),
  );
  fireEvent.click(screen.getByRole('button', { name: /Action 3/ }));
  expect(
    screen.getByRole('button', { name: /Review ballot.*0/ }),
  ).toBeEnabled();
  fireEvent.click(screen.getByRole('radio', { name: 'Yes' }));
  await screen.findByRole('button', { name: /Review ballot.*1/ });
  await vi.waitFor(() =>
    expect(screen.getByRole('radio', { name: 'No' })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('radio', { name: 'No' }));
  await screen.findByRole('button', { name: /Review ballot.*0/ });
  expect(
    api.post.mock.calls
      .filter(([url]) => url.endsWith('/plan'))
      .flatMap(([, body]) =>
        body.votes.map((v: { choice: string }) => v.choice),
      ),
  ).not.toContain('no');
});

test('a DRep session sees the queue closing soonest first with each status', async () => {
  api.session = { role: 'drep', credential: drep };
  setSavedChoice(drep, `${hash(1)}#0`, 'yes');
  const { container } = renderPage(<VotingCenter />);
  const nav = await screen.findByRole('navigation', {
    name: 'Live actions you can vote on',
  });
  const rows = within(nav).getAllByRole('button');
  expect(rows).toHaveLength(2);
  expect(within(rows[0]).getByText('Drafting')).toBeInTheDocument();
  const card = within(screen.getByRole('article'));
  expect(card.getByText('96 delegator signals')).toBeVisible();
  expect(card.getByText('59 yes · 29 no · 8 abstain')).toBeVisible();
  expect(card.getByText('Your vote')).toBeVisible();
  expect(card.getAllByRole('radio')).toHaveLength(3);
  expect(screen.getByRole('link', { name: 'Action 1' })).toHaveAttribute(
    'href',
    `/en/voting-center/actions/${canonicalGovernanceActionId(`${hash(1)}#0`)}`,
  );
  expect(
    await screen.findByRole('link', { name: /Sample entity/ }),
  ).toHaveAttribute('target', '_blank');
  const ask = () => screen.getByRole('button', { name: 'What it asks for' });
  expect(ask()).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(ask());
  fireEvent.click(rows[1]);
  expect(ask()).toHaveAttribute('aria-expanded', 'true');
  expect(await screen.findByText(`Ask ${hash(2)}#0`)).toBeVisible();
  expect(screen.getByText('No signals yet')).toBeVisible();
  expect(within(rows[1]).getByText('Not started')).toBeVisible();
  fireEvent.click(ask());
  fireEvent.click(rows[0]);
  expect(ask()).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(screen.getByRole('combobox', { name: /Order/ }));
  fireEvent.click(await screen.findByRole('option', { name: 'Most signals' }));
  fireEvent.click(screen.getByRole('combobox', { name: /Status/ }));
  fireEvent.click(
    await screen.findByRole('option', { name: /All live actions/ }),
  );
  const first = within(nav).getAllByRole('button')[0];
  expect(within(first).getByText('Action 3')).toBeVisible();
  expect(within(first).getByText('Changed')).toBeVisible();
  fireEvent.click(first);
  expect(
    screen.getByText('You voted No. Your delegators now lean Yes.'),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Review ballot/ }));
  expect(screen.getByRole('combobox', { name: /Order/ })).toHaveTextContent(
    'Most signals',
  );
  expect(
    screen.getByText(/Kijani Governance · 412 delegators/),
  ).toBeInTheDocument();
  await vi.waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Review and sign' }),
    ).toBeEnabled(),
  );
  await expectNoAxeViolations(container);
});

test('queue tiles show vote readiness from the ballot on the server, not this browser', async () => {
  api.session = { role: 'drep', credential: drep };
  setSavedChoice(drep, `${hash(1)}#0`, 'yes');
  api.ballot[0] = { ...api.ballot[0], rationaleDraft: 'Because.' };
  saveRationaleDraft(
    {
      credential: drep,
      actionRef: `${hash(2)}#0`,
      network: CONFIGURED_NETWORK_ID,
    },
    { text: 'Only in this browser', privateSource: false, publication: null },
  );
  const { container } = renderPage(<VotingCenter />);
  const nav = await screen.findByRole('navigation', {
    name: 'Live actions you can vote on',
  });
  const rows = within(nav).getAllByRole('button');
  await vi.waitFor(() =>
    expect(rows[0]).toHaveAccessibleName(
      /Ready\. Your vote: Yes\. Rationale: added\.$/,
    ),
  );
  expect(within(rows[0]).getByText('2 of 2')).toBeVisible();
  expect(within(rows[0]).getByText('Your vote · Yes')).toBeVisible();
  expect(rows[1]).toHaveAccessibleName(
    /Choose your vote\. Your vote: not chosen\. Rationale: missing\.$/,
  );
  expect(within(rows[1]).getByText('0 of 2')).toBeVisible();

  fireEvent.click(screen.getByRole('combobox', { name: /Status/ }));
  fireEvent.click(
    await screen.findByRole('option', { name: /All live actions/ }),
  );
  const changed = within(nav)
    .getAllByRole('button')
    .find((row) => within(row).queryByText('Changed'))!;
  expect(within(changed).queryByText(/of 2$/)).not.toBeInTheDocument();
  expect(changed).not.toHaveAccessibleName(/Rationale:/);
  await expectNoAxeViolations(container);
});

test('a signed-out visitor is sent to the wallet menu role picker, not an on-page form', async () => {
  renderPage(<VotingCenter />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sign into one or more roles' }),
  );
  expect(getRoleMenuState()).toMatchObject({ menuOpen: true, view: 'roles' });
  expect(screen.queryByLabelText('Role credential')).not.toBeInTheDocument();
  expect(
    screen.queryByText('Verify another voting role'),
  ).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

test('a verified delegator stays signed in without reconnecting and never reads the DRep queue', async () => {
  api.session = { role: 'delegator', credential: 'stake_test1fixture' };
  renderPage(<VotingCenter />);
  expect(
    await screen.findByText(
      'Voting as stake_test1fixture · Cardanizen / Stakeholder',
    ),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Change voting role' }));
  expect(getRoleMenuState()).toMatchObject({ menuOpen: true, view: 'roles' });
  expect(
    api.get.mock.calls.some(([url]) => url === '/voting-center/queue'),
  ).toBe(false);
});

test('a delegator session names the DRep and the pool their signal is shown to', async () => {
  api.session = {
    role: 'delegator',
    credential: 'stake_test1fixture',
    delegatedTo: 'drep1yfixture',
    drepName: 'Kijani Governance',
    pool: { id: 'pool1fixture', name: 'Baobab Stake Pool', ticker: 'BAOB' },
  };
  renderPage(<VotingCenter />);
  expect(
    await screen.findByText(
      'Your signal is shown to your DRep, Kijani Governance, and your pool, BAOB.',
    ),
  ).toBeVisible();
});

const reward = `e${CONFIGURED_NETWORK_ID}${'11'.repeat(28)}`;
const stake = addressHexToBech32(reward);
const governanceChallenge = {
  challengeId: 'fixture-challenge',
  dataHex: 'aabb',
  networkId: CONFIGURED_NETWORK_ID,
};

function stubRoleProof() {
  api.post.mockImplementation(async (url: string, body) => ({
    data: url.endsWith('/challenge')
      ? { ...body, ...governanceChallenge }
      : {
          role: body.role,
          credential: body.credential,
          ...(body.role === 'stakeholder' && { delegatedTo: 'drep1fixture' }),
        },
  }));
}

function renderWithRolePopup() {
  return renderPage(
    <>
      <VotingCenter />
      <RoleSignInHost />
    </>,
  );
}

test('a verified role from another account is ended when a different account signs in', async () => {
  api.session = { role: 'delegator', credential: 'stake_test1previous' };
  api.account = {
    stake,
    method: AuthMethod.HOT_WALLET,
    wallet: { cip95: { signData: vi.fn() } },
  };
  api.delete.mockResolvedValue({});
  renderPage(<VotingCenter />);
  expect(
    await screen.findByRole('button', { name: 'Sign into one or more roles' }),
  ).toBeInTheDocument();
  expect(api.delete).toHaveBeenCalledOnce();
  expect(
    screen.queryByText(/Voting as stake_test1previous/),
  ).not.toBeInTheDocument();
});

test('switching a mounted site account to a different stake key clears the previous DRep session', async () => {
  const credential = drepKeyHashToBech32('11'.repeat(28));
  api.session = { role: 'drep', credential };
  api.owner = credential;
  api.account = { stake, method: AuthMethod.HOT_WALLET, wallet: {} };
  api.delete.mockResolvedValue({});
  const { rerender } = renderPage(<VotingCenterEntry />);
  await screen.findByRole('table', {
    name: 'Live actions you can vote on',
  });
  api.owner = null;
  api.account = {
    stake: 'stake_test1different',
    method: AuthMethod.HOT_WALLET,
    wallet: {},
  };
  rerender(<VotingCenterEntry />);
  await vi.waitFor(() =>
    expect(api.delete).toHaveBeenCalledWith('/auth/governance/session'),
  );
  expect(
    screen.queryByRole('table', { name: 'Live actions you can vote on' }),
  ).not.toBeInTheDocument();
});

test('a signed-in wallet verifies its role in the global popup without a second connection', async () => {
  const signData = vi.fn().mockResolvedValue({ signature: '84', key: 'a4' });
  api.account = {
    stake,
    method: AuthMethod.HOT_WALLET,
    wallet: {
      getNetworkId: async () => CONFIGURED_NETWORK_ID,
      getRewardAddresses: async () => [reward],
      cip95: { signData },
    },
  };
  stubRoleProof();
  renderWithRolePopup();
  await screen.findByRole('button', { name: 'Sign into one or more roles' });
  act(() => startRoleSignIn('delegator'));
  const dialog = await screen.findByRole('dialog', {
    name: 'Sign in as a Cardanizen / Stakeholder',
  });
  expect(api.post).not.toHaveBeenCalled();
  expect(
    within(dialog).getByRole('checkbox', {
      name: en.roleSignIn.keepSignedIn,
    }),
  ).not.toBeChecked();
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Sign with your wallet' }),
  );
  expect(
    await screen.findByText(`Voting as ${stake} · Cardanizen / Stakeholder`),
  ).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(signData).toHaveBeenCalledExactlyOnceWith(reward, 'aabb');
  expect(api.post).toHaveBeenLastCalledWith(
    '/auth/governance/login',
    expect.objectContaining({ role: 'stakeholder', rememberMe: false }),
  );
  expect(api.push).toHaveBeenCalledWith('/en/voting-center');
  expect(api.requestSignIn).not.toHaveBeenCalled();
});

test('a remembered site sign-in keeps the verified role for two weeks too', async () => {
  api.serverSession = {
    expiresAt: new Date(Date.now() + 13 * 24 * 60 * 60 * 1000).toISOString(),
  };
  api.account = {
    stake,
    method: AuthMethod.HOT_WALLET,
    wallet: {
      getNetworkId: async () => CONFIGURED_NETWORK_ID,
      getRewardAddresses: async () => [reward],
      cip95: {
        signData: vi.fn().mockResolvedValue({ signature: '84', key: 'a4' }),
      },
    },
  };
  stubRoleProof();
  renderWithRolePopup();
  act(() => startRoleSignIn('delegator'));
  const dialog = await screen.findByRole('dialog', {
    name: 'Sign in as a Cardanizen / Stakeholder',
  });
  expect(
    within(dialog).getByRole('checkbox', {
      name: en.roleSignIn.keepSignedIn,
    }),
  ).toBeChecked();
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Sign with your wallet' }),
  );
  await vi.waitFor(() =>
    expect(api.post).toHaveBeenLastCalledWith(
      '/auth/governance/login',
      expect.objectContaining({ rememberMe: true }),
    ),
  );
});

test('a wallet without any eligible delegation sees the combined role eligibility error', async () => {
  api.account = {
    stake,
    method: AuthMethod.HOT_WALLET,
    wallet: {
      getNetworkId: async () => CONFIGURED_NETWORK_ID,
      getRewardAddresses: async () => [reward],
      cip95: {
        signData: vi.fn().mockResolvedValue({ signature: '84', key: 'a4' }),
      },
    },
  };
  api.post.mockImplementation(async (url: string, body) => {
    if (url.endsWith('/challenge'))
      return { data: { ...body, ...governanceChallenge } };
    throw {
      isAxiosError: true,
      response: { status: 403, data: { code: 'not_delegated' } },
    };
  });
  renderWithRolePopup();
  act(() => startRoleSignIn('delegator'));
  const dialog = await screen.findByRole('dialog', {
    name: 'Sign in as a Cardanizen / Stakeholder',
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Sign with your wallet' }),
  );
  expect(
    await within(dialog).findByText(
      en.governanceSignIn.stakeholder_not_delegated,
    ),
  ).toBeVisible();
  expect(
    within(dialog).queryByRole('link', { name: 'Find a DRep' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText(/Your signal is shown/)).not.toBeInTheDocument();
  expect(screen.queryByText(/· Cardanizen/)).not.toBeInTheDocument();
});

const payment = addressHexToBech32(
  `6${CONFIGURED_NETWORK_ID}${'22'.repeat(28)}`,
);
test.each([
  ['stakeholder', stake, 'stake.skey', stake],
  ['keyholder', payment, 'payment.skey', payment],
  ['drep', drepKeyHashToBech32('22'.repeat(28)), 'drep.skey', payment],
  ['committee', 'cc_hot1fixture', 'cc-hot.skey', 'aabb'],
  ['spo', 'pool1fixture', 'cold.skey', 'aabb'],
] as const)(
  'signed-out CardanoSigner uses the %s credential and key',
  async (role, credential, key, address) => {
    stubRoleProof();
    renderWithRolePopup();
    act(() => startRoleSignIn(role));
    const dialog = within(
      await screen.findByRole('dialog', { name: en.roleSignIn.title[role] }),
    );
    fireEvent.change(dialog.getByRole('textbox'), {
      target: { value: credential },
    });
    fireEvent.click(
      dialog.getByRole('button', { name: en.roleSignIn.challenge }),
    );
    const command = await dialog.findByText(/cardano-signer sign/);
    expect(command).toHaveTextContent(`--secret-key ${key}`);
    expect(command).toHaveTextContent(address);
    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      '/auth/governance/challenge',
      { role, credential },
    );
  },
);

test('a site account with no discovered DRep key can verify the DRep role independently', async () => {
  api.account = { stake, method: AuthMethod.HOT_WALLET, wallet: {} };
  const credential = drepKeyHashToBech32('11'.repeat(28));
  stubRoleProof();
  renderPage(
    <>
      <VotingCenterEntry />
      <RoleSignInHost />
    </>,
  );
  act(() => startRoleSignIn('drep'));
  const dialog = await screen.findByRole('dialog', {
    name: 'Sign in as a DRep',
  });
  fireEvent.input(within(dialog).getByRole('textbox'), {
    target: { value: credential },
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Get the signing request' }),
  );
  await within(dialog).findByRole('region', {
    name: en.signedMessage.offlineCommand,
  });
  fireEvent.input(
    within(dialog).getByRole('textbox', { name: 'Paste signature JSON' }),
    {
      target: { value: '{"COSE_Sign1_hex":"84","COSE_Key_hex":"a4"}' },
    },
  );
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Verify signature' }),
  );
  expect(
    await screen.findByRole('table', {
      name: 'Live actions you can vote on',
    }),
  ).toBeVisible();
  expect(api.post).toHaveBeenLastCalledWith(
    '/auth/governance/login',
    expect.objectContaining({ role: 'drep', credential }),
  );
  expect(api.delete).not.toHaveBeenCalled();
});

test('a Cardano Signer account can verify a DRep key offline without a browser wallet', async () => {
  api.account = { stake, method: AuthMethod.CARDANO_SIGNER };
  const roleDrep = drepKeyHashToBech32('11'.repeat(28));
  api.owner = roleDrep;
  stubRoleProof();
  renderWithRolePopup();
  act(() => startRoleSignIn('drep'));
  const dialog = await screen.findByRole('dialog', {
    name: 'Sign in as a DRep',
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Get the signing request' }),
  );
  expect(
    await screen.findByRole('region', {
      name: en.signedMessage.offlineCommand,
    }),
  ).toHaveTextContent(/--secret-key drep.skey/);
  expect(api.post).toHaveBeenCalledExactlyOnceWith(
    '/auth/governance/challenge',
    { role: 'drep', credential: roleDrep },
  );
  expect(
    api.get.mock.calls.some(([url]) => url === '/voting-center/queue'),
  ).toBe(false);
  fireEvent.input(
    within(dialog).getByRole('textbox', { name: 'Paste signature JSON' }),
    {
      target: { value: '{"COSE_Sign1_hex":"84","COSE_Key_hex":"a4"}' },
    },
  );
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Verify signature' }),
  );
  expect(await screen.findByRole('radio', { name: 'Yes' })).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith('/voting-center/role-votes/queue');
  expect(api.post).toHaveBeenLastCalledWith('/auth/governance/login', {
    role: 'drep',
    credential: roleDrep,
    challengeId: 'fixture-challenge',
    signature: '84',
    signatureKey: 'a4',
    rememberMe: false,
  });
});

test.each(['back', 'close', 'account', 'logout'] as const)(
  'an offline proof file finishing after %s cannot sign in the old role',
  async (leave) => {
    api.account = { stake, method: AuthMethod.CARDANO_SIGNER };
    api.owner = drepKeyHashToBech32('11'.repeat(28));
    stubRoleProof();
    renderWithRolePopup();
    act(() => startRoleSignIn('drep'));
    const dialog = await screen.findByRole('dialog', {
      name: 'Sign in as a DRep',
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Get the signing request' }),
    );
    await screen.findByRole('region', {
      name: en.signedMessage.offlineCommand,
    });
    let finish!: (value: string) => void;
    const file = new File([], 'signature.json');
    Object.defineProperty(file, 'text', {
      value: () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    });
    fireEvent.change(dialog.querySelector('input[type=file]')!, {
      target: { files: [file] },
    });
    if (leave === 'back')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Back' }));
    else if (leave === 'close')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    else {
      api.account =
        leave === 'logout'
          ? null
          : { stake: 'stake_test1other', method: AuthMethod.CARDANO_SIGNER };
      api.owner =
        leave === 'logout' ? null : drepKeyHashToBech32('22'.repeat(28));
      // Notify the host after the auth context changes, without changing its role.
      act(() => startRoleSignIn('drep'));
      expect(
        screen.queryByRole('region', { name: en.signedMessage.offlineCommand }),
      ).not.toBeInTheDocument();
    }
    await act(async () => {
      finish('{"COSE_Sign1_hex":"84","COSE_Key_hex":"a4"}');
    });
    expect(
      api.post.mock.calls.filter(([url]) => url === '/auth/governance/login'),
    ).toHaveLength(0);
    expect(api.push).not.toHaveBeenCalled();
  },
);

test('a stake pool operator signs in from the popup with the pool ID and cold key signature', async () => {
  stubRoleProof();
  renderWithRolePopup();
  act(() => startRoleSignIn('spo'));
  const dialog = await screen.findByRole('dialog', {
    name: 'Sign in as a stake pool operator',
  });
  fireEvent.change(within(dialog).getByLabelText(/Pool ID/), {
    target: { value: ' pool1fixture ' },
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Get the signing request' }),
  );
  expect(
    await within(dialog).findByText(/--secret-key cold.skey/),
  ).toBeVisible();
  fireEvent.input(within(dialog).getByLabelText('Paste signature JSON'), {
    target: {
      value: JSON.stringify({
        signature: 'ab'.repeat(64),
        publicKey: 'cd'.repeat(32),
      }),
    },
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Check signature' }),
  );
  await vi.waitFor(() =>
    expect(api.post).toHaveBeenLastCalledWith('/auth/governance/login', {
      role: 'spo',
      credential: 'pool1fixture',
      challengeId: 'fixture-challenge',
      signature: 'ab'.repeat(64),
      signatureKey: 'cd'.repeat(32),
      rememberMe: false,
    }),
  );
  expect(
    await screen.findByText('Voting as pool1fixture · Stake pool operator'),
  ).toBeInTheDocument();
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

test('the review shows the action, its survey source and a sticky vote card that persists the choice on the server', async () => {
  api.session = { role: 'drep', credential: drep };
  const id = canonicalGovernanceActionId(`${hash(1)}#0`)!;
  // Written before voting: it joins the ballot entry when the vote is saved.
  saveRationaleDraft(
    {
      credential: drep,
      actionRef: `${hash(1)}#0`,
      network: CONFIGURED_NETWORK_ID,
    },
    { text: 'Because.', privateSource: false, publication: null },
  );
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
  await vi.waitFor(() =>
    expect(api.ballot[0]).toMatchObject({
      choice: 'no',
      inBallot: false,
      rationaleDraft: 'Because.',
    }),
  );
  const add = screen.getByRole('button', { name: 'Add to ballot' });
  await vi.waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
  await vi.waitFor(() => expect(savedChoice(drep, `${hash(1)}#0`)).toBe('no'));
  expect(
    localStorage.getItem(`1694.votingCenter.choice.v1:${drep}:${hash(1)}#0`),
  ).toBeNull();
  await vi.waitFor(() =>
    expect(screen.getByRole('button', { name: 'Vote now' })).toBeEnabled(),
  );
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
    await screen.findByRole('navigation', {
      name: 'Live actions you can vote on',
    }),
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
  await screen.findByRole('navigation', {
    name: 'Live actions you can vote on',
  });
  const sessionReads = () =>
    api.get.mock.calls.filter(([url]) => url === '/auth/governance/session')
      .length;
  expect(sessionReads()).toBe(1);
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign out / switch wallet' }),
  );
  await vi.waitFor(() => expect(sessionReads()).toBe(2));
  expect(
    screen.getByRole('navigation', { name: 'Live actions you can vote on' }),
  ).toBeInTheDocument();
  api.delete.mockResolvedValueOnce({});
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign out / switch wallet' }),
  );
  expect(
    await screen.findByRole('button', { name: 'Sign into one or more roles' }),
  ).toBeInTheDocument();
});

test('the rationale page starts from the ballot’s server draft and saves edits back to it', async () => {
  api.session = { role: 'drep', credential: drep };
  const ref = `${hash(1)}#0`;
  api.ballot = [
    {
      action: ref,
      choice: 'yes',
      rationale: null,
      includeSurvey: true,
      inBallot: true,
      rationaleDraft: 'Written on another device.',
      removedReason: null,
    },
  ];
  renderPage(
    <VotingCenterAction id={canonicalGovernanceActionId(ref)!} rationale />,
  );
  const box = await screen.findByRole('textbox', { name: 'Rationale' });
  await vi.waitFor(() => expect(box).toHaveValue('Written on another device.'));
  fireEvent.input(box, { target: { value: 'Edited here.' } });
  await vi.waitFor(() =>
    expect(api.ballot[0].rationaleDraft).toBe('Edited here.'),
  );
  expect(
    await screen.findByText('Draft saved with your ballot.'),
  ).toBeInTheDocument();
});

test('text the server never confirmed wins over the older server draft after a refresh', async () => {
  api.session = { role: 'drep', credential: drep };
  const ref = `${hash(1)}#0`;
  api.ballot = [
    {
      action: ref,
      choice: 'yes',
      rationale: null,
      includeSurvey: true,
      inBallot: true,
      rationaleDraft: 'Older server text.',
      removedReason: null,
    },
  ];
  saveRationaleDraft(
    { credential: drep, actionRef: ref, network: CONFIGURED_NETWORK_ID },
    {
      text: 'Newer text typed before the refresh.',
      privateSource: false,
      publication: null,
      unsynced: true,
    },
  );
  renderPage(
    <VotingCenterAction id={canonicalGovernanceActionId(ref)!} rationale />,
  );
  const box = await screen.findByRole('textbox', { name: 'Rationale' });
  await vi.waitFor(() =>
    expect(api.ballot[0].rationaleDraft).toBe(
      'Newer text typed before the refresh.',
    ),
  );
  expect(box).toHaveValue('Newer text typed before the refresh.');
});

function withAiConnections() {
  const base = api.get.getMockImplementation()!;
  api.get.mockImplementation((url: string, config?: unknown) =>
    url === '/voting-center/ai/connections'
      ? Promise.resolve({
          data: {
            available: true,
            providers: [{ id: 'openrouter', connection: null }],
          },
        })
      : base(url, config),
  );
}

test('the rationale dialog keeps the checklist with the editor and puts AI below the vote choice', async () => {
  api.session = { role: 'drep', credential: drep };
  withAiConnections();
  const ref = `${hash(1)}#0`;
  api.ballot = [
    {
      action: ref,
      choice: 'yes',
      rationale: null,
      includeSurvey: true,
      inBallot: true,
      rationaleDraft: '',
      removedReason: null,
    },
  ];
  renderPage(<VotingCenterAction id={canonicalGovernanceActionId(ref)!} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add rationale' }));
  const dialog = await screen.findByRole('dialog');
  const editorForm = within(dialog)
    .getByRole('textbox', { name: 'Rationale' })
    .closest('form');
  const checklistHeading = await within(dialog).findByRole('heading', {
    name: 'Check the action against the Constitution',
  });
  const signals = within(dialog).getByRole('region', {
    name: 'Delegator signals',
  });
  const assist = await within(dialog).findByRole('button', {
    name: 'Draft with AI',
  });
  expect(editorForm).toContainElement(checklistHeading);
  expect(editorForm).not.toContainElement(assist);
  expect(signals.parentElement).toContainElement(assist);
  expect(signals.compareDocumentPosition(assist)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  fireEvent.click(assist);
  expect(
    await within(dialog).findByRole('button', { name: 'Connect OpenRouter' }),
  ).toBeEnabled();
  expect(api.get).toHaveBeenCalledWith('/voting-center/ai/connections', {
    params: { role: 'drep', credential: drep },
    signal: expect.any(AbortSignal),
  });
});

test('coming back from the AI provider reopens that action’s rationale dialog', async () => {
  api.session = { role: 'drep', credential: drep };
  withAiConnections();
  const ref = `${hash(1)}#0`;
  api.ballot = [
    {
      action: ref,
      choice: 'yes',
      rationale: null,
      includeSurvey: true,
      inBallot: true,
      rationaleDraft: 'Kept across the redirect.',
      removedReason: null,
    },
  ];
  window.history.replaceState(
    null,
    '',
    `/en/voting-center/actions/x?rationale=${encodeURIComponent(ref)}`,
  );
  try {
    renderPage(<VotingCenterAction id={canonicalGovernanceActionId(ref)!} />);
    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByRole('textbox', { name: 'Rationale' }),
    ).toHaveValue('Kept across the redirect.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(window.location.search).toBe('');
  } finally {
    window.history.replaceState(null, '', '/');
  }
});

test('closing the rationale dialog straight after typing still saves the draft with the ballot', async () => {
  api.session = { role: 'drep', credential: drep };
  const ref = `${hash(1)}#0`;
  api.ballot = [
    {
      action: ref,
      choice: 'yes',
      rationale: null,
      includeSurvey: true,
      inBallot: true,
      rationaleDraft: '',
      removedReason: null,
    },
  ];
  renderPage(<VotingCenterAction id={canonicalGovernanceActionId(ref)!} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add rationale' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.input(
    await within(dialog).findByRole('textbox', { name: 'Rationale' }),
    { target: { value: 'Typed, then closed at once.' } },
  );
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  await vi.waitFor(() =>
    expect(api.ballot[0].rationaleDraft).toBe('Typed, then closed at once.'),
  );
  expect(
    await screen.findByRole('button', { name: 'Edit rationale' }),
  ).toBeInTheDocument();
});

test('reopens the draft from the queue and uploads only the reviewed bytes before the separate vote', async () => {
  api.session = { role: 'drep', credential: drep };
  const ref = `${hash(1)}#0`;
  const id = canonicalGovernanceActionId(ref)!;
  const page = <VotingCenterAction id={id} rationale />;
  const text = '**Yes**, because the benefits are clear. 日本語';
  const first = renderPage(page);
  fireEvent.input(await screen.findByRole('textbox', { name: 'Rationale' }), {
    target: { value: text },
  });
  expect(screen.getByText('Draft saved on this device.')).toBeInTheDocument();
  first.unmount();
  const queuePage = renderPage(<VotingCenter />);
  expect(await screen.findAllByText('Rationale draft')).not.toHaveLength(0);
  queuePage.unmount();
  const review = renderPage(<VotingCenterAction id={id} />);
  // The action page opens the editor over itself rather than navigating away.
  fireEvent.click(
    await screen.findByRole('button', { name: 'Edit rationale' }),
  );
  const dialog = await screen.findByRole('dialog');
  expect(
    await within(dialog).findByRole('textbox', { name: 'Rationale' }),
  ).toHaveValue(text);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  review.unmount();
  const reopened = renderPage(page);
  expect(await screen.findByRole('textbox', { name: 'Rationale' })).toHaveValue(
    text,
  );
  expect(
    screen.getByRole('heading', {
      name: 'Check the action against the Constitution',
    }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  expect(
    await screen.findByRole('heading', { name: 'Review rationale' }),
  ).toHaveFocus();
  expect(
    screen.getByText('A rationale is public and cannot be withdrawn'),
  ).toBeInTheDocument();
  expect(screen.getByText('Yes', { selector: 'strong' })).toBeVisible();
  expect(api.post).not.toHaveBeenCalled();
  await expectNoAxeViolations(reopened.container);
  const ipfs = `ipfs://bafy${'a'.repeat(55)}`;
  api.post
    .mockRejectedValueOnce(failed(502))
    .mockResolvedValueOnce({ data: { url: ipfs } });
  fireEvent.click(screen.getByRole('button', { name: 'Publish to IPFS' }));
  expect(await screen.findByText(/Could not publish the file/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Edit rationale' }));
  expect(screen.getByRole('textbox', { name: 'Rationale' })).toHaveValue(text);
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Publish to IPFS' }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Rationale published to IPFS' }),
  ).toBeVisible();
  const bytes = api.post.mock.calls[0][1].metadataText as string;
  const digest = blake2bHex(bytes, undefined, 32);
  expect(JSON.parse(bytes).body.comment).toBe(text);
  expect(screen.getByText(digest)).toBeVisible();
  expect(api.post).toHaveBeenCalledTimes(2);
  for (const [url, body] of api.post.mock.calls) {
    expect(url).toBe(
      `/voting-center/actions/${encodeURIComponent(ref)}/rationale`,
    );
    expect(body).toEqual({ credential: drep, metadataText: bytes });
  }
  const scope = {
    credential: drep,
    actionRef: ref,
    network: CONFIGURED_NETWORK_ID,
  };
  const anchor = readPublishedRationaleAnchor(scope);
  expect(anchor).not.toBeNull();
  const nextVote = drepVote({
    drepKeyHashHex: 'a'.repeat(56),
    govActionTxHash: hash(1),
    govActionIndex: 0,
    choice: 'yes',
    anchor: anchor!,
  });
  expect(nextVote.votingProcedure.anchor).toEqual({
    anchorUrl: ipfs,
    anchorDataHash: digest,
  });
  reopened.unmount();
  renderPage(page);
  expect(await screen.findByText(ipfs)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Edit rationale' }));
  fireEvent.input(screen.getByRole('textbox', { name: 'Rationale' }), {
    target: { value: text + '!' },
  });
  expect(readPublishedRationaleAnchor(scope)).toBeNull();
});

test('a private note copy stays local and requires acknowledgement after reopening', async () => {
  const owner = drepKeyHashToBech32('7'.repeat(56));
  api.owner = owner;
  api.session = { role: 'drep', credential: owner };
  const id = canonicalGovernanceActionId(`${hash(1)}#0`)!;
  api.getNote.mockResolvedValue({
    id: 8,
    title: 'Private note',
    sharing: 'myself',
    text: 'Private Markdown',
    imagesRemoved: 1,
  });
  const first = renderPage(<VotingCenterAction id={id} rationale />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Use one of your notes' }),
  );
  const privateNote = await screen.findByRole('radio', {
    name: /Private note/,
  });
  expect(privateNote).toHaveAccessibleName(/Only you can see it/);
  fireEvent.click(privateNote);
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(
    await screen.findByText(/One image in the note is not included/),
  ).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Rationale' })).toHaveValue(
    'Private Markdown',
  );
  expect(api.post).not.toHaveBeenCalled();
  expect(Object.values(localStorage).join('')).not.toContain('Private note');
  first.unmount();
  renderPage(<VotingCenterAction id={id} rationale />);
  expect(await screen.findByRole('textbox', { name: 'Rationale' })).toHaveValue(
    'Private Markdown',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  const publish = await screen.findByRole('button', {
    name: 'Publish to IPFS',
  });
  expect(publish).toBeDisabled();
  fireEvent.click(
    screen.getByRole('checkbox', {
      name: 'I understand that this text will be public.',
    }),
  );
  expect(publish).toBeEnabled();
});

test('a blank device draft still offers Add rationale', async () => {
  api.session = { role: 'drep', credential: drep };
  const ref = `${hash(1)}#0`;
  saveRationaleDraft(
    { credential: drep, actionRef: ref, network: CONFIGURED_NETWORK_ID },
    { text: '  \n ', privateSource: false, publication: null },
  );
  renderPage(<VotingCenterAction id={canonicalGovernanceActionId(ref)!} />);
  expect(
    await screen.findByRole('button', { name: 'Add rationale' }),
  ).toBeInTheDocument();
});

test.each(['local', 'server'])(
  'a declined vote preserves the %s rationale and does not send',
  async (origin) => {
    const credential = drep;
    const identity = vi
      .spyOn(governanceSession, 'readGovernanceIdentity')
      .mockResolvedValue({ role: 'drep', credential });
    api.session = { role: 'drep', credential };
    const actionRef = `${hash(1)}#0`;
    const scope = { credential, actionRef, network: CONFIGURED_NETWORK_ID };
    const publication = { url: `ipfs://bafy${'a'.repeat(55)}`, hash: hash(4) };
    if (origin === 'local')
      saveRationaleDraft(scope, {
        text: 'Already published',
        privateSource: false,
        publication,
      });
    else {
      setSavedChoice(credential, actionRef, 'yes');
      api.ballot[0].rationale = publication;
    }
    const get = api.get.getMockImplementation()!;
    const survey = { txHash: hash(7), index: 0, source: 'linked' };
    api.get.mockImplementation((url) =>
      url.endsWith('/vote')
        ? Promise.resolve({
            data: {
              survey,
              sponsorship: { available: true, used: 3, limit: 10 },
            },
          })
        : get(url),
    );
    const signTx = vi.fn().mockRejectedValue({ code: 2 });
    vi.stubGlobal('cardano', {
      fixture: {
        name: 'Fixture',
        enable: vi.fn().mockResolvedValue({
          getNetworkId: async () => CONFIGURED_NETWORK_ID,
          cip95: {
            getPubDRepKey: async () => '23'.repeat(32),
            signData: vi.fn(),
          },
          signTx,
        }),
      },
    });
    api.post.mockResolvedValue({
      data: {
        mode: 'sponsored',
        txHash: hash(8),
        unsignedTx: 'cafe',
        feeLovelace: '173123',
      },
    });
    try {
      renderPage(
        <VotingCenterAction id={canonicalGovernanceActionId(actionRef)!} />,
      );
      fireEvent.click(await screen.findByRole('radio', { name: 'Yes' }));
      await vi.waitFor(() =>
        expect(screen.getByRole('button', { name: 'Vote now' })).toBeEnabled(),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Vote now' }));
      const select = async (name: RegExp) =>
        fireEvent.click(await screen.findByRole('button', { name }));
      await select(/^Yes$/);
      await select(/Use published rationale/);
      await select(/also answer/i);
      await select(/1694.io pays the fee — sponsored/);
      await select(/^Fixture$/);
      expect(signTx).not.toHaveBeenCalled();
      fireEvent.click(
        await screen.findByRole('button', { name: 'Sign and submit' }),
      );
      expect(
        await screen.findByText('You declined in your wallet'),
      ).toBeVisible();
      expect(signTx).toHaveBeenCalledExactlyOnceWith('cafe', true);
      expect(api.post).toHaveBeenCalledWith(expect.stringMatching(/\/vote$/), {
        credential,
        choice: 'yes',
        rationale: publication,
        survey,
        fee: { mode: 'sponsored' },
      });
      expect(readRationaleDraft(scope)?.publication).toEqual(
        origin === 'local' ? publication : undefined,
      );
      expect(savedChoice(credential, actionRef)).toBe('yes');
    } finally {
      identity.mockRestore();
      vi.unstubAllGlobals();
    }
  },
);

test('a rationale published in the vote dialog is kept, and a preset donation reaches the self-paid vote', async () => {
  const credential = drep;
  const identity = vi
    .spyOn(governanceSession, 'readGovernanceIdentity')
    .mockResolvedValue({ role: 'drep', credential });
  api.session = { role: 'drep', credential };
  const actionRef = `${hash(1)}#0`;
  const scope = { credential, actionRef, network: CONFIGURED_NETWORK_ID };
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation((url) =>
    url.endsWith('/vote')
      ? Promise.resolve({
          data: {
            survey: null,
            sponsorship: { available: true, used: 3, limit: 10 },
          },
        })
      : get(url),
  );
  vi.stubGlobal('cardano', {
    fixture: {
      name: 'Fixture',
      enable: vi.fn().mockResolvedValue({
        getNetworkId: async () => CONFIGURED_NETWORK_ID,
        getUtxos: async () => ['00'],
        getChangeAddress: async () => '01',
        cip95: {
          getPubDRepKey: async () => '23'.repeat(32),
          signData: vi.fn(),
        },
        signTx: vi.fn(),
      }),
    },
  });
  const url = `ipfs://bafy${'b'.repeat(55)}`;
  api.post.mockImplementation((endpoint: string) =>
    Promise.resolve(
      endpoint.endsWith('/rationale')
        ? { data: { url } }
        : {
            data: {
              mode: 'self-pay',
              txHash: hash(8),
              unsignedTx: 'cafe',
              feeLovelace: '173123',
            },
          },
    ),
  );
  try {
    renderPage(
      <VotingCenterAction id={canonicalGovernanceActionId(actionRef)!} />,
    );
    fireEvent.click(await screen.findByRole('radio', { name: 'Yes' }));
    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: 'Vote now' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Vote now' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Yes' }));
    fireEvent.input(
      await within(dialog).findByRole('textbox', {
        name: 'Why did you vote this way?',
      }),
      { target: { value: 'Written while voting.' } },
    );
    fireEvent.click(within(dialog).getByRole('button', { name: /^Publish/ }));
    fireEvent.click(
      await within(dialog).findByRole('button', { name: 'I pay the fee' }),
    );
    expect(readRationaleDraft(scope)).toMatchObject({
      text: 'Written while voting.',
      publication: { url },
    });
    fireEvent.click(
      await within(dialog).findByRole('button', { name: '5 ADA' }),
    );
    fireEvent.click(
      await within(dialog).findByRole('button', { name: 'Fixture' }),
    );
    expect(
      await within(dialog).findByRole('button', { name: 'Sign and submit' }),
    ).toBeEnabled();
    expect(api.post).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/vote$/),
      expect.objectContaining({
        choice: 'yes',
        rationale: expect.objectContaining({ url }),
        fee: expect.objectContaining({
          mode: 'self-pay',
          donationLovelace: '5000000',
        }),
      }),
    );
  } finally {
    identity.mockRestore();
    vi.unstubAllGlobals();
  }
});

test('an uncertain submission survives reopening, checks only its original hash, and unlocks re-voting after confirmation', async () => {
  api.session = { role: 'drep', credential: drep };
  const actionRef = `${hash(1)}#0`;
  const scope = { credential: drep, actionRef, network: CONFIGURED_NETWORK_ID };
  const original = hash(8);
  writeVoteReceipt(scope, {
    hash: original,
    survey: true,
    choice: 'yes',
    accepted: false,
    signedAt: Date.now(),
  });
  const get = api.get.getMockImplementation()!;
  let resolveLookup!: (value: {
    data: { txHash: string; state: string };
  }) => void;
  const lookup = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLookup = resolve;
        }),
    )
    .mockResolvedValue({ data: { txHash: original, state: 'confirmed' } });
  api.get.mockImplementation((url) =>
    url.startsWith('/voting-center/fees/') ? lookup(url) : get(url),
  );
  renderPage(
    <VotingCenterAction id={canonicalGovernanceActionId(actionRef)!} />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'View vote submission' }),
  );
  expect(
    await screen.findByText('Checking whether your vote was submitted'),
  ).toBeVisible();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 46_000);
  try {
    await act(async () =>
      resolveLookup({ data: { txHash: original, state: 'pending' } }),
    );
  } finally {
    clock.mockRestore();
  }
  fireEvent.click(await screen.findByRole('button', { name: 'Check again' }));
  expect(
    await screen.findByText('Recorded vote and survey answer: Yes.'),
  ).toBeVisible();
  expect(lookup.mock.calls).toEqual([
    [`/voting-center/fees/${original}`],
    [`/voting-center/fees/${original}`],
  ]);
  expect(api.post).not.toHaveBeenCalled();
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: 'Change your vote' }));
  fireEvent.click(screen.getByRole('radio', { name: 'No' }));
  await vi.waitFor(() =>
    expect(screen.getByRole('button', { name: 'Vote now' })).toBeEnabled(),
  );
});

test.each([
  ['submitted', { data: { txHash: hash(8), state: 'submitted' } }],
  ['missing', failed(404)],
])(
  'a %s submission past its TTL clears the receipt so the DRep can vote again',
  async (_, lookup) => {
    api.session = { role: 'drep', credential: drep };
    const actionRef = `${hash(1)}#0`;
    const scope = {
      credential: drep,
      actionRef,
      network: CONFIGURED_NETWORK_ID,
    };
    writeVoteReceipt(scope, {
      hash: hash(8),
      survey: false,
      choice: 'yes',
      accepted: true,
      signedAt: Date.now() - 16 * 60_000,
    });
    const get = api.get.getMockImplementation()!;
    api.get.mockImplementation((url) => {
      if (url.startsWith('/voting-center/fees/'))
        return 'data' in lookup
          ? Promise.resolve(lookup)
          : Promise.reject(lookup);
      if (url.endsWith('/vote'))
        return Promise.resolve({
          data: {
            survey: null,
            sponsorship: { available: true, used: 0, limit: 10 },
          },
        });
      return get(url);
    });
    renderPage(
      <VotingCenterAction id={canonicalGovernanceActionId(actionRef)!} />,
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'View vote submission' }),
    );
    expect(
      await screen.findByText('Your earlier vote did not reach the chain'),
    ).toBeVisible();
    expect(readVoteReceipt(scope)).toBeNull();
    expect(
      await screen.findByRole('button', { name: 'Your choice' }),
    ).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  },
);

test('a submission the server reports as expired clears the receipt before the local window ends', async () => {
  api.session = { role: 'drep', credential: drep };
  const actionRef = `${hash(1)}#0`;
  const scope = { credential: drep, actionRef, network: CONFIGURED_NETWORK_ID };
  writeVoteReceipt(scope, {
    hash: hash(8),
    survey: false,
    choice: 'yes',
    accepted: true,
    signedAt: Date.now() - 8 * 60_000,
  });
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation((url) => {
    if (url.startsWith('/voting-center/fees/'))
      return Promise.resolve({ data: { txHash: hash(8), state: 'expired' } });
    if (url.endsWith('/vote'))
      return Promise.resolve({
        data: {
          survey: null,
          sponsorship: { available: true, used: 0, limit: 10 },
        },
      });
    return get(url);
  });
  renderPage(
    <VotingCenterAction id={canonicalGovernanceActionId(actionRef)!} />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'View vote submission' }),
  );
  expect(
    await screen.findByText('Your earlier vote did not reach the chain'),
  ).toBeVisible();
  expect(readVoteReceipt(scope)).toBeNull();
  expect(api.post).not.toHaveBeenCalled();
});

test('a recent unconfirmed submission stays uncertain instead of expiring', async () => {
  api.session = { role: 'drep', credential: drep };
  const actionRef = `${hash(1)}#0`;
  const scope = { credential: drep, actionRef, network: CONFIGURED_NETWORK_ID };
  writeVoteReceipt(scope, {
    hash: hash(8),
    survey: false,
    choice: 'yes',
    accepted: false,
    signedAt: Date.now() - 60_000,
  });
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation((url) =>
    url.startsWith('/voting-center/fees/')
      ? Promise.reject(failed(404))
      : get(url),
  );
  renderPage(
    <VotingCenterAction id={canonicalGovernanceActionId(actionRef)!} />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'View vote submission' }),
  );
  expect(
    await screen.findByText('Checking whether your vote was submitted'),
  ).toBeVisible();
  expect(readVoteReceipt(scope)?.hash).toBe(hash(8));
});

test('declining group two preserves five confirmed votes and retries only the final three', async () => {
  const credential = drep;
  const identity = vi
    .spyOn(governanceSession, 'readGovernanceIdentity')
    .mockResolvedValue({ role: 'drep', credential });
  const signTx = vi
    .fn()
    .mockResolvedValueOnce('cafe')
    .mockRejectedValueOnce({ code: 2 })
    .mockResolvedValueOnce('cafe');
  vi.stubGlobal('cardano', {
    fixture: { name: 'Fixture', enable: async () => ({ signTx }) },
  });
  api.session = { role: 'drep', credential };
  const actions = Array.from({ length: 8 }, (_, i) =>
    action(i + 1, { closesAt: null }),
  );
  actions.forEach(({ action }) => setSavedChoice(credential, action, 'yes'));
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation((url: string) => {
    if (url.endsWith('/queue'))
      return Promise.resolve({ data: { ...queue, actions } });
    if (url.includes('/fees/'))
      return Promise.resolve({
        data: { txHash: url.split('/').at(-1), state: 'confirmed' },
      });
    return get(url);
  });
  const built: string[][] = [];
  const submitted: string[] = [];
  api.post.mockImplementation(async (url, body) => {
    if (url.endsWith('/plan') || url.endsWith('/build-ballot')) {
      const votes = body.votes.map((vote: object) => ({
        ...vote,
        survey: null,
      }));
      return {
        data: {
          remaining: 7,
          groups: [votes.slice(0, 5), votes.slice(5)]
            .filter((group) => group.length)
            .map((group, i) => ({
              votes: group,
              ...(url.endsWith('/build-ballot')
                ? {
                    draft: {
                      mode: 'sponsored',
                      txHash: hash(
                        100 +
                          built.push(
                            group.map(
                              ({ action }: { action: string }) => action,
                            ),
                          ),
                      ),
                      unsignedTx: 'cafe',
                      feeLovelace: '290000',
                    },
                  }
                : {}),
              overheadBytes: 102,
              voteBytes: group.map(() => 100),
              size: i ? 9478 : 15902,
              maxTxSize: 16384,
              feeLovelace: '290000',
            })),
        },
      };
    }
    if (url.endsWith('/remove')) {
      const action = decodeURIComponent(url.split('/').at(-2)!);
      api.ballot = api.ballot.map((entry) =>
        entry.action === action &&
        entry.choice === body.choice &&
        entry.includeSurvey === body.includeSurvey &&
        entry.inBallot === body.inBallot &&
        JSON.stringify(entry.rationale) === JSON.stringify(body.rationale)
          ? { ...entry, inBallot: false }
          : entry,
      );
      return { data: { entries: api.ballot } };
    }
    if (url.endsWith('/submit')) {
      submitted.push(body.txHash);
      return { data: { txHash: body.txHash, state: 'submitted' } };
    }
    throw new Error(`unexpected ${url}`);
  });
  try {
    const { container } = renderPage(<VotingCenter />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Review ballot/ }),
    );
    await screen.findByText('Transaction 2 of 2', {}, { timeout: 10000 });
    expect(
      screen.getByRole('button', { name: 'Review and sign' }),
    ).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Review and sign' }));
    await walkBatch();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign all transactions' }),
    );
    const signingDialog = within(
      screen.getByRole('dialog', { name: 'Review and sign' }),
    );
    expect(
      await signingDialog.findByText(
        'Declined — not sent',
        {},
        { timeout: 10000 },
      ),
    ).toBeVisible();
    expect(
      await signingDialog.findByText('Confirmed', {}, { timeout: 10000 }),
    ).toBeVisible();
    expect(
      actions.map(({ action }) => savedChoice(credential, action)),
    ).toEqual([null, null, null, null, null, 'yes', 'yes', 'yes']);
    fireEvent.click(
      screen.getByRole('button', { name: 'Review unsent votes' }),
    );
    await walkBatch('fee');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign all transactions' }),
    );
    expect(
      await signingDialog.findByText('Confirmed', {}, { timeout: 10000 }),
    ).toBeVisible();
    const refs = actions.map(({ action }) => action);
    expect(built).toEqual([refs.slice(0, 5), refs.slice(5), refs.slice(5)]);
    expect(submitted).toEqual([hash(101), hash(103)]);
    await expectNoAxeViolations(container);
  } finally {
    identity.mockRestore();
    vi.unstubAllGlobals();
  }
}, 30000);

test('a confirmed transaction reads as confirmed even when the ballot cannot be updated, and review counts votes, not transactions', async () => {
  const credential = drep;
  const identity = vi
    .spyOn(governanceSession, 'readGovernanceIdentity')
    .mockResolvedValue({ role: 'drep', credential });
  vi.stubGlobal('cardano', {
    fixture: {
      name: 'Fixture',
      enable: async () => ({ signTx: vi.fn().mockResolvedValue('cafe') }),
    },
  });
  api.session = { role: 'drep', credential };
  const actions = [
    action(1, { closesAt: null }),
    action(2, { closesAt: null }),
  ];
  actions.forEach(({ action }) => setSavedChoice(credential, action, 'yes'));
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation((url: string) => {
    if (url.endsWith('/queue'))
      return Promise.resolve({ data: { ...queue, actions } });
    if (url.includes('/fees/'))
      return Promise.resolve({
        data: { txHash: url.split('/').at(-1), state: 'confirmed' },
      });
    return get(url);
  });
  const removals: string[] = [];
  api.post.mockImplementation(async (url, body) => {
    if (url.endsWith('/plan')) return planResponse(body);
    if (url.endsWith('/remove')) {
      removals.push(decodeURIComponent(url.split('/').at(-2)!));
      throw failed(503);
    }
    if (url.endsWith('/build-ballot')) return ballotBuild(body);
    if (url.endsWith('/submit'))
      return { data: { txHash: body.txHash, state: 'submitted' } };
    throw new Error(`unexpected ${url}`);
  });
  try {
    renderPage(<VotingCenter />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Review ballot/ }),
    );
    await vi.waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Review and sign' }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Review and sign' }));
    expect(await screen.findByText('2 actions selected')).toBeVisible();
    expect(screen.queryByText(/0 transactions/)).not.toBeInTheDocument();
    await walkBatch();
    const group = await vi.waitFor(() => {
      const found = document.querySelector('[data-batch-group="1"]');
      if (!(found instanceof HTMLElement)) throw new Error('no group');
      return found;
    });
    expect(within(group).getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sign all transactions' }),
    );
    expect(await screen.findByText('Confirmed')).toBeVisible();
    expect(removals.sort()).toEqual(actions.map(({ action }) => action).sort());
  } finally {
    identity.mockRestore();
    vi.unstubAllGlobals();
  }
});

test('a vote sent elsewhere after review drops out of the unsent batch instead of blocking it', async () => {
  const credential = drep;
  const identity = vi
    .spyOn(governanceSession, 'readGovernanceIdentity')
    .mockResolvedValue({ role: 'drep', credential });
  vi.stubGlobal('cardano', {
    fixture: { name: 'Fixture', enable: async () => ({ signTx: vi.fn() }) },
  });
  api.session = { role: 'drep', credential };
  const actions = [1, 2].map((i) => action(i, { closesAt: null }));
  actions.forEach(({ action }) => setSavedChoice(credential, action, 'yes'));
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation((url: string) =>
    url.endsWith('/queue')
      ? Promise.resolve({ data: { ...queue, actions } })
      : get(url),
  );
  const planned: string[][] = [];
  api.post.mockImplementation(async (url, body) => {
    if (url.endsWith('/plan')) return planResponse(body);
    if (url.endsWith('/build-ballot')) {
      planned.push(body.votes.map(({ action }: { action: string }) => action));
      return ballotBuild(body);
    }
    throw new Error(`unexpected ${url}`);
  });
  try {
    renderPage(<VotingCenter />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Review ballot/ }),
    );
    await vi.waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Review and sign' }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Review and sign' }));
    await walkBatch();
    await screen.findByRole('button', { name: 'Sign all transactions' });
    writeVoteReceipt(
      {
        credential,
        actionRef: actions[0].action,
        network: CONFIGURED_NETWORK_ID,
      },
      {
        hash: hash(77),
        choice: 'yes',
        survey: false,
        accepted: false,
        signedAt: Date.now(),
      },
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Sign all transactions' }),
    );
    expect(await screen.findByRole('alert')).toBeVisible();
    await screen.findByRole('button', { name: 'Sign all transactions' });
    expect(planned).toEqual([
      actions.map(({ action }) => action),
      [actions[1].action],
    ]);
  } finally {
    identity.mockRestore();
    vi.unstubAllGlobals();
  }
});

test('marks and clears items, saves them locally, and publishes only the opted-in marks in checklist order', async () => {
  api.session = { role: 'drep', credential: drep };
  const ref = `${hash(1)}#0`;
  const id = canonicalGovernanceActionId(ref)!;
  const page = <VotingCenterAction id={id} rationale />;
  const first = renderPage(page);
  const card = await screen.findByRole('region', {
    name: 'Check the action against the Constitution',
  });
  const group = within(card).getByRole('group', { name: /links its document/ });
  const yes = within(group).getByRole('button', { name: 'Yes' });
  const no = within(group).getByRole('button', { name: 'No' });
  fireEvent.click(yes);
  expect(yes).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(no);
  expect(yes).toHaveAttribute('aria-pressed', 'false');
  expect(no).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(no);
  expect(no).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(
    within(
      within(card).getByRole('group', { name: /independent audits/ }),
    ).getByRole('button', { name: 'No' }),
  );
  fireEvent.input(
    within(card).getByRole('textbox', { name: /independent audits/ }),
    { target: { value: 'I asked for an auditor.' } },
  );
  fireEvent.click(yes);
  fireEvent.input(
    within(card).getByRole('textbox', { name: /supporting material/ }),
    { target: { value: 'Unmarked comment stays private.' } },
  );
  expect(
    within(card).getByText('2 of 10 marked · 1 yes · 1 no · 0 not sure'),
  ).toBeVisible();
  expect(
    within(card).getByRole('link', { name: /^Article II, Section 6\.1/ }),
  ).toHaveAttribute(
    'href',
    `${CONFIGURED_NETWORK === 'preview' ? 'https://www.1694.io' : ''}/en/learn/cardano-governance-constitution?version=2.4#article-ii-section-6`,
  );
  expect(api.post).not.toHaveBeenCalled();
  first.unmount();
  renderPage(page);
  const include = await screen.findByRole('checkbox', {
    name: 'Add the checklist to my rationale',
  });
  expect(include).not.toBeChecked();
  expect(
    screen.getByRole('textbox', { name: /independent audits/ }),
  ).toHaveValue('I asked for an auditor.');
  fireEvent.input(screen.getByRole('textbox', { name: 'Rationale' }), {
    target: { value: 'My vote rationale.' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  await screen.findByRole('heading', { name: 'Review rationale' });
  expect(
    screen.queryByText(/Constitutionality checklist:/),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Edit rationale' }));
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'Add the checklist to my rationale' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Review rationale' }));
  expect(
    await screen.findByText(/Constitutionality checklist: my own reading/),
  ).toBeVisible();
  expect(
    screen.getByText(/I asked for an auditor/, { selector: 'li' }),
  ).toBeVisible();
  const url = `ipfs://bafy${'a'.repeat(55)}`;
  api.post.mockResolvedValue({ data: { url } });
  fireEvent.click(screen.getByRole('button', { name: 'Publish to IPFS' }));
  await screen.findByRole('heading', { name: 'Rationale published to IPFS' });
  expect(api.post).toHaveBeenCalledTimes(1);
  const [endpoint, body] = api.post.mock.calls[0];
  expect(endpoint).toMatch(/\/rationale$/);
  expect(JSON.parse(body.metadataText).body.comment).toBe(
    [
      'My vote rationale.',
      '',
      'Constitutionality checklist: my own reading, checklist version 1, Constitution v2.4 in force since epoch 609.',
      '- Yes: The action links its document by URL and hash, and the document is the one on chain (Article II, Section 6.1)',
      '- No: It sets aside ada for periodic independent audits and oversight metrics (Article II, Section 7.4) My comment: I asked for an auditor.',
    ].join('\n'),
  );
  expect(
    readPublishedRationaleAnchor({
      actionRef: ref,
      credential: drep,
      network: CONFIGURED_NETWORK_ID,
    })?.anchorDataHash,
  ).toBe(blake2bHex(body.metadataText as string, undefined, 32));
});

test('a DRep checklist is kept with the ballot entry and comes back on another device', async () => {
  api.session = { role: 'drep', credential: drep };
  const ref = `${hash(1)}#0`;
  setSavedChoice(drep, ref, 'yes');
  const page = (
    <VotingCenterAction id={canonicalGovernanceActionId(ref)!} rationale />
  );
  const anchorGroup = async () =>
    within(
      await screen.findByRole('region', {
        name: 'Check the action against the Constitution',
      }),
    ).getByRole('group', { name: /links its document/ });
  const first = renderPage(page);
  fireEvent.click(
    within(await anchorGroup()).getByRole('button', { name: 'Yes' }),
  );
  fireEvent.click(
    await screen.findByRole('checkbox', {
      name: 'Add the checklist to my rationale',
    }),
  );
  await vi.waitFor(
    () => {
      const saved = api.ballot[0].rationaleChecklist;
      expect(saved?.include).toBe(true);
      expect(Object.values(saved?.answers ?? {})).toContainEqual({
        mark: 'yes',
        comment: '',
      });
    },
    { timeout: 3000 },
  );
  expect(api.ballot[0].rationaleDraft ?? null).toBeNull();
  first.unmount();
  localStorage.clear();
  renderPage(page);
  await vi.waitFor(async () =>
    expect(
      within(await anchorGroup()).getByRole('button', { name: 'Yes' }),
    ).toHaveAttribute('aria-pressed', 'true'),
  );
  expect(
    screen.getByRole('checkbox', { name: 'Add the checklist to my rationale' }),
  ).toBeChecked();
});

test('allows retrying constitution status, keeps mismatched-version marks and rejects overlong included content', async () => {
  api.session = { role: 'drep', credential: drep };
  const get = api.get.getMockImplementation()!;
  let first = true;
  api.get.mockImplementation((url: string) => {
    if (url !== '/constitution') return get(url);
    if (first) {
      first = false;
      return Promise.reject(failed(503));
    }
    return Promise.resolve({ data: constitutionHistory(hash(9)) });
  });
  const ref = `${hash(1)}#0`;
  const scope = {
    actionRef: ref,
    credential: drep,
    network: CONFIGURED_NETWORK_ID,
  };
  saveRationaleDraft(scope, {
    text: 'My rationale.',
    privateSource: false,
    publication: null,
    checklist: {
      version: 1,
      actionType: 'treasury-withdrawal',
      include: true,
      answers: {
        'common.anchor': { mark: 'unsure', comment: 'x'.repeat(201) },
      },
    },
  });
  renderPage(
    <VotingCenterAction id={canonicalGovernanceActionId(ref)!} rationale />,
  );
  expect(
    await screen.findByText(/Could not check which Constitution/),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(
    await screen.findByText(/The Constitution changed since you marked this/),
  ).toBeVisible();
  const group = screen.getByRole('group', { name: /links its document/ });
  expect(
    within(group).getByRole('button', { name: 'Not sure' }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText(/This comment is 201 characters/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  expect(screen.getByRole('alert')).toHaveTextContent(
    /Shorten the marked checklist comments/,
  );
  fireEvent.input(screen.getByRole('textbox', { name: /links its document/ }), {
    target: { value: 'x'.repeat(200) },
  });
  fireEvent.input(screen.getByRole('textbox', { name: 'Rationale' }), {
    target: { value: 'x'.repeat(10_000) },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/10,000/);
  expect(readRationaleDraft(scope)?.checklist?.version).toBe(1);
  expect(api.post).not.toHaveBeenCalled();
});

test('shows saved checklist marks and comments read only after the action closes', async () => {
  api.session = { role: 'drep', credential: drep };
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation((url: string) =>
    url.endsWith('/review') ? Promise.reject(failed(404)) : get(url),
  );
  const ref = `${hash(1)}#0`;
  const id = canonicalGovernanceActionId(ref)!;
  saveRationaleDraft(
    { actionRef: ref, credential: drep, network: CONFIGURED_NETWORK_ID },
    {
      text: '',
      privateSource: false,
      publication: null,
      checklist: {
        version: 1,
        actionType: 'info',
        include: true,
        answers: {
          'common.anchor': { mark: 'yes', comment: 'Saved comment.' },
        },
      },
    },
  );
  const action = renderPage(<VotingCenterAction id={id} />);
  expect(
    await screen.findByRole('link', { name: 'Read saved checklist' }),
  ).toHaveAttribute('href', `/en/voting-center/actions/${id}/rationale`);
  action.unmount();
  renderPage(<VotingCenterAction id={id} rationale />);
  expect(await screen.findByText(/The checklist is read only/)).toBeVisible();
  expect(screen.getByText('Saved comment.')).toBeVisible();
  expect(
    screen.getByText('1 of 3 marked · 1 yes · 0 no · 0 not sure'),
  ).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});

test('a newer server ballot invalidates a reviewed plan before any wallet signature is requested', async () => {
  const identity = vi
    .spyOn(governanceSession, 'readGovernanceIdentity')
    .mockResolvedValue({ role: 'drep', credential: drep });
  vi.stubGlobal('cardano', {
    fixture: { name: 'Fixture', enable: async () => ({ signTx: vi.fn() }) },
  });
  api.session = { role: 'drep', credential: drep };
  setSavedChoice(drep, queue.actions[0].action, 'yes');
  try {
    renderPage(<VotingCenter />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Review ballot/ }),
    );
    await vi.waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Review and sign' }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Review and sign' }));
    await walkBatch();
    await screen.findByRole('button', { name: 'Sign all transactions' });
    api.ballot = api.ballot.map((entry) => ({ ...entry, choice: 'no' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Sign all transactions' }),
    );
    expect(await screen.findByRole('alert')).toBeVisible();
    await screen.findByRole('button', { name: 'Sign all transactions' });
    expect(
      api.post.mock.calls.filter(([url]) => url.endsWith('/build-ballot')),
    ).toHaveLength(2);
    expect(api.post.mock.calls.some(([url]) => url.endsWith('/submit'))).toBe(
      false,
    );
  } finally {
    identity.mockRestore();
    vi.unstubAllGlobals();
  }
});

test('confirming an older single vote does not remove a newer rationale on the same saved choice', async () => {
  api.session = { role: 'drep', credential: drep };
  const actionRef = queue.actions[0].action;
  const oldAnchor = { url: `ipfs://bafy${'a'.repeat(55)}`, hash: hash(4) };
  const newAnchor = { url: `ipfs://bafy${'b'.repeat(55)}`, hash: hash(5) };
  setSavedChoice(drep, actionRef, 'yes');
  api.ballot[0].rationale = newAnchor;
  writeVoteReceipt(
    { credential: drep, actionRef, network: CONFIGURED_NETWORK_ID },
    {
      hash: hash(88),
      choice: 'yes',
      survey: true,
      accepted: true,
      signedAt: Date.now(),
      ballot: {
        choice: 'yes',
        rationale: oldAnchor,
        includeSurvey: true,
        inBallot: true,
      },
    },
  );
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation((url: string) =>
    url.startsWith('/voting-center/fees/')
      ? Promise.resolve({ data: { txHash: hash(88), state: 'confirmed' } })
      : get(url),
  );
  renderPage(
    <VotingCenterAction id={canonicalGovernanceActionId(actionRef)!} />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'View vote submission' }),
  );
  expect(
    await screen.findByText('Recorded vote and survey answer: Yes.'),
  ).toBeVisible();
  await vi.waitFor(() =>
    expect(api.post).toHaveBeenCalledWith(
      expect.stringMatching(/\/remove$/),
      expect.objectContaining({ rationale: oldAnchor }),
      expect.any(Object),
    ),
  );
  expect(api.ballot[0]).toMatchObject({ inBallot: true, rationale: newAnchor });
});

test('a verified committee role sees the member roster below its ballot, but not on the rationale page', async () => {
  api.session = { role: 'committee', credential: 'cc_hot1fixture' };
  const ref = `${hash(1)}#0`;
  const id = canonicalGovernanceActionId(ref)!;
  const route = `/voting-center/actions/${encodeURIComponent(ref)}/committee-review`;
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation((url: string) =>
    url === route
      ? Promise.resolve({
          data: {
            epoch: 612,
            threshold: { kind: 'not-required' },
            counts: { yes: 0, no: 0, abstain: 0 },
            members: [
              {
                credential: 'cc_cold1fixture',
                own: true,
                name: null,
                vote: null,
              },
            ],
          },
        })
      : get(url),
  );
  const action = renderPage(<VotingCenterAction id={id} />);
  expect(
    await screen.findByRole('table', { name: 'Committee members’ votes' }),
  ).toHaveTextContent('cc_cold1fixture');
  expect(
    screen.queryByRole('link', { name: 'Edit rationale' }),
  ).not.toBeInTheDocument();
  expect(api.get.mock.calls.some(([url]) => url.endsWith('/review'))).toBe(
    false,
  );
  expect(
    screen.getByRole('heading', { level: 1, name: 'Voting Center' }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  action.unmount();
  const reads = api.get.mock.calls.filter(([url]) => url === route).length;
  renderPage(<VotingCenterAction id={id} rationale />);
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Voting Center' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('table', { name: 'Committee members’ votes' }),
  ).not.toBeInTheDocument();
  expect(api.get.mock.calls.filter(([url]) => url === route)).toHaveLength(
    reads,
  );
});

test('leaves out the delegator count while the gateway cannot give it', async () => {
  api.session = { role: 'drep', credential: drep };
  const saved = queue.drep;
  queue.drep = { ...saved, delegators: null as unknown as number };
  try {
    renderPage(<VotingCenter />);
    const table = await screen.findByRole('navigation', {
      name: 'Live actions you can vote on',
    });
    const rows = within(table).getAllByRole('button');
    expect(
      within(rows[0]).getByText('96 delegators signalled'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Kijani Governance · .+ delegated to you$/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/412/)).toBeNull();
  } finally {
    queue.drep = saved;
  }
});

test('stake-pool read view uses the eligible queue, votes and pool sentiment without editing', async () => {
  api.session = {
    role: 'spo',
    credential: 'pool1fixture',
    expiresAt: '2099-01-01T00:00:00Z',
  };
  renderWithRolePopup();
  const table = await screen.findByRole('table', {
    name: 'Live actions your stake pool can vote on',
  });
  expect(
    within(table).getByRole('link', { name: 'The pool votes on this' }),
  ).toBeVisible();
  expect(within(table).getByText('133 of 892 signalled')).toBeVisible();
  expect(within(table).getByText('Voted Yes')).toBeVisible();
  expect(
    screen.queryByRole('combobox', { name: /Vote on/ }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cast votes' }));
  expect(await screen.findByRole('radio', { name: 'Yes' })).toBeInTheDocument();
});

test.each(['committee', 'spo'] as const)(
  'direct cast route opens the shared ballot for %s',
  async (role) => {
    api.session = {
      role,
      credential: role === 'spo' ? 'pool1fixture' : 'cc_hot1fixture',
    };
    renderPage(<VotePage />);
    expect(
      await screen.findByRole('radio', { name: 'Yes' }),
    ).toBeInTheDocument();
    expect(
      api.get.mock.calls.some(([url]) => url === '/voting-center/queue'),
    ).toBe(false);
    expect(
      screen.queryByRole('button', { name: 'Sign with your browser wallet' }),
    ).not.toBeInTheDocument();
  },
);

test.each([
  null,
  { role: 'delegator' as const, credential: 'stake_test1fixture' },
])('cast route prompts for a voting role for %j', async (session) => {
  api.session = session;
  renderPage(<VotePage />);
  expect(await screen.findByTestId('choose-role')).toBeVisible();
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  expect(api.get.mock.calls.some(([url]) => url.endsWith('/queue'))).toBe(
    false,
  );
});

test('the committee read queue uses network sentiment rather than pool delegators', async () => {
  api.session = {
    role: 'committee',
    credential: 'cc_hot1fixture',
    expiresAt: '2099-01-01T00:00:00Z',
  };
  renderWithRolePopup();
  const table = await screen.findByRole('table', {
    name: 'Live actions your committee role can vote on',
  });
  expect(
    within(table).getByRole('columnheader', { name: 'Network sentiment' }),
  ).toBeVisible();
  expect(within(table).getByText('133 of 892 signalled')).toBeVisible();
  expect(
    screen.queryByText(/Signals are counted from pool delegators/),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText(/1 of 3 live actions are for committee members/),
  ).toBeVisible();
});
