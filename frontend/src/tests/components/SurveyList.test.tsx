import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { SurveyList } from '@/components/surveys/SurveyList';
import { surveyInvalidReasons } from '@/components/surveys/surveyRows';
import {
  parseSurveyListParams,
  surveyListRequest,
} from '@/lib/surveyListParams';
import type {
  SurveyListPage,
  SurveyListRow,
} from '@/services/requests/surveys.contract';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import en from '../../../messages/en.json';

const navigation = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => navigation,
  usePathname: () => '/en/cardano-governance-surveys',
}));
const session = vi.hoisted(() => ({ roles: [] as unknown[] }));
vi.mock('@/auth/governanceSession', () => ({
  getVerifiedRoles: () => Promise.resolve(session.roles),
}));

const tx = 'ab'.repeat(32);
const row: SurveyListRow = {
  tx_hash: tx,
  survey_index: 0,
  spec_version: 5,
  title: 'Dijkstra work-stream priorities',
  source: 'cip179',
  status: 'open',
  valid: true,
  final: false,
  eligible_roles: [3, 1, 0],
  end_epoch: 616,
  closes_at: null,
  question_count: 3,
  question_types: [3, 5, 6, 5],
  answers_received: 1600,
  answers_counted: 1565,
  submission_mode: 0,
  linked_actions: [],
};
const page = (
  data: SurveyListRow[],
  next_cursor: string | null = null,
): SurveyListPage => ({ data, next_cursor });
const fetchMock = vi.fn<typeof fetch>();
const govtoolFetch = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
const requested = () =>
  fetchMock.mock.calls
    .map(([url]) => new URL(String(url)))
    .filter((url) => url.pathname === '/surveys')
    .map((url) => url.searchParams);

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example');
  vi.stubGlobal(
    'fetch',
    (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
      new URL(String(input)).pathname === '/surveys/govtool'
        ? govtoolFetch(input, init)
        : fetchMock(input, init),
  );
  govtoolFetch.mockImplementation(() => json({ data: [], next_cursor: null }));
  session.roles = [];
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  govtoolFetch.mockReset();
  navigation.push.mockReset();
});

function view(params: Record<string, string>, initial?: SurveyListPage) {
  const client = new QueryClient();
  const ui: ReactElement = (
    <QueryClientProvider client={client}>
      <SurveyList state={parseSurveyListParams(params)} initial={initial} />
    </QueryClientProvider>
  );
  return renderUi(ui);
}

test('an open row with a closing time names the epoch and its date', () => {
  view({}, page([{ ...row, closes_at: 1_800_000_000 }]));
  const [first] = within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1);
  expect(first).toHaveTextContent('Closes at the end of epoch 616,');
  expect(first).not.toHaveTextContent('closesWhen');
  expect(first?.querySelector('time')).not.toBeNull();
});

test('rows put roles and question types in words and survey text as plain text', () => {
  const linked = [{ tx_hash: tx, index: 1, valid: true }];
  view(
    {},
    page([
      row,
      {
        ...row,
        survey_index: 1,
        title: '<b>Bold</b> see https://example.com',
        source: 'voting-center',
        eligible_roles: [0, 1, 2, 3, 4],
        question_count: 1,
        question_types: [1],
        linked_actions: [...linked, { ...linked[0]!, index: 2, valid: false }],
      },
      { ...row, survey_index: 2, title: null, eligible_roles: [3] },
    ]),
  );
  const table = screen.getByRole('table');
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent),
  ).toEqual(['Survey', 'Questions', 'Status', 'Answers', 'Linked']);
  const [first, second, third] = within(table).getAllByRole('row').slice(1);
  expect(first).toHaveTextContent('DReps, stake pools, stakeholders');
  expect(first).toHaveTextContent('3 questions: ranking, points, rating');
  expect(first).toHaveTextContent('Closes at the end of epoch 616');
  expect(first).toHaveTextContent('1,565 answers counted');
  expect(first).toHaveTextContent('Public');
  expect(first).toHaveTextContent('Not linked');
  expect(within(first!).getByText('CIP-179')).toBeVisible();
  const title = within(second!).getByRole('link', {
    name: '<b>Bold</b> see https://example.com',
  });
  expect(title).toHaveAttribute(
    'href',
    `/en/cardano-governance-surveys/${tx}/1`,
  );
  expect(title.querySelector('b')).toBeNull();
  expect(title.querySelectorAll('a')).toHaveLength(0);
  expect(within(second!).getAllByRole('link')).toHaveLength(1);
  expect(title.querySelector('[lang]')).toBeNull();
  expect(title.querySelector('[translate="no"]')).not.toBeNull();
  expect(second).toHaveTextContent(
    'DReps, stake pools, committee members, stakeholders, keyholders',
  );
  expect(second).toHaveTextContent('1 question: single choice');
  expect(second).toHaveTextContent('1694.io Voting Center');
  expect(second).toHaveTextContent('1 action');
  const untitled = within(third!).getByRole('link', {
    name: 'Untitled survey',
  });
  expect(untitled).toHaveClass('italic');
  expect(untitled.querySelector('[lang]')).toBeNull();
  expect(third).toHaveTextContent('Stakeholders');
});

test('status, close and answers follow each survey state', () => {
  const quicknet =
    '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
  view(
    {},
    page([
      { ...row, status: 'closed', final: true, end_epoch: 611 },
      { ...row, survey_index: 1, status: 'closed', end_epoch: 611 },
      { ...row, survey_index: 2, status: 'cancelled', answers_received: 88 },
      {
        ...row,
        survey_index: 3,
        submission_mode: 1,
        answers_received: 504,
        drand_chain_hash: quicknet,
        // 1692803367 + 3 × (round − 1) seconds: 25 December 2026, UTC.
        drand_round:
          Math.floor((Date.UTC(2026, 11, 25) / 1000 - 1692803367) / 3) + 1,
        reveal_status: 'waiting',
      },
      {
        ...row,
        survey_index: 4,
        status: 'invalid',
        valid: false,
        invalid_reason: 'owner_not_proven',
      },
      { ...row, survey_index: 5, status: 'unsupported', spec_version: 6 },
    ]),
  );
  const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
  expect(rows[0]).toHaveTextContent(
    'Closed at the end of epoch 611 · final results',
  );
  expect(rows[1]).toHaveTextContent('results being checked');
  expect(rows[2]).toHaveTextContent('Cancelled by its owner');
  expect(rows[2]).toHaveTextContent('88 answers received, none counted');
  expect(rows[3]).toHaveTextContent('504 sealed answers received');
  expect(rows[3]).toHaveTextContent('Sealed until December 25, 2026');
  expect(rows[4]).toHaveTextContent('Not valid');
  expect(rows[4]).toHaveTextContent(
    'The transaction was not signed by the owner it names',
  );
  expect(rows[4]).toHaveTextContent('Not counted');
  expect(rows[5]).toHaveTextContent('Unsupported version 6');
});

test('every survey invalid_reason the gateway gives has words', () => {
  const words = en.surveyList.invalidReason as Record<string, string>;
  for (const reason of surveyInvalidReasons)
    expect(words[reason], reason).toMatch(/\w/);
});

test('each filter, the search and the order change the request', async () => {
  fetchMock.mockImplementation(() => json(page([])));
  session.roles = [{ role: 'drep', credential: 'drep1x' }];
  view({
    q: ' Treasury ',
    status: 'sealed',
    role: '4',
    source: 'voting-center',
    linked: '1',
    mine: '1',
    order: 'answers',
  });
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(String(url).split('?')[0]).toBe('https://api.example/surveys');
  expect(Object.fromEntries(requested()[0]!)).toEqual({
    q: 'Treasury',
    status: 'sealed',
    role: '4',
    source: 'voting-center',
    linked: 'true',
    mine: 'true',
    order: 'answers',
  });
  // Only Created by me reads with the browser's role cookies.
  expect(init?.credentials).toBe('include');
  expect(surveyListRequest(parseSurveyListParams({})).toString()).toBe(
    'order=newest',
  );
});

test('choosing a filter writes the shareable URL, and Clear filters keeps the chosen sort', async () => {
  view({ order: 'closing' }, page([row]));
  const status = screen.getByRole('combobox', { name: /^Status/ });
  status.focus();
  fireEvent.keyDown(status, { key: 'ArrowDown' });
  fireEvent.click(
    await screen.findByRole('option', { name: 'Sealed, waiting to open' }),
  );
  expect(navigation.push).toHaveBeenLastCalledWith(
    '/en/cardano-governance-surveys?status=sealed&order=closing',
    { scroll: false },
  );
  const role = screen.getByRole('combobox', { name: /^Who may answer/ });
  role.focus();
  fireEvent.keyDown(role, { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: 'Stake pools' }));
  expect(navigation.push).toHaveBeenLastCalledWith(
    '/en/cardano-governance-surveys?status=sealed&role=1&order=closing',
    { scroll: false },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Linked to an action' }));
  expect(navigation.push).toHaveBeenLastCalledWith(
    '/en/cardano-governance-surveys?status=sealed&role=1&linked=1&order=closing',
    { scroll: false },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(navigation.push).toHaveBeenLastCalledWith(
    '/en/cardano-governance-surveys?order=closing',
    { scroll: false },
  );
});

test('no match offers Clear filters; an empty network says so without it', async () => {
  const { unmount } = view({ status: 'cancelled' }, page([]));
  expect(
    await screen.findByRole('heading', {
      name: 'No survey matches these filters',
    }),
  ).toBeVisible();
  fireEvent.click(
    within(
      screen.getByText('No survey matches these filters').parentElement!,
    ).getByRole('button', { name: 'Clear filters' }),
  );
  expect(navigation.push).toHaveBeenLastCalledWith(
    '/en/cardano-governance-surveys',
    { scroll: false },
  );
  unmount();
  view({}, page([]));
  expect(
    await screen.findByRole('heading', { name: 'No surveys yet' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Clear filters' }),
  ).not.toBeInTheDocument();
});

test('a 503 shows that surveys cannot be read, never an empty list, and Try again reads again', async () => {
  fetchMock
    .mockImplementationOnce(() => json({ message: 'unavailable' }, 503))
    .mockImplementationOnce(() => json(page([row])));
  view({ status: 'open' });
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Surveys cannot be read right now');
  expect(alert).toHaveTextContent(
    'Nothing is wrong with the surveys themselves; the chain reader did not answer.',
  );
  expect(screen.queryByText(/No survey/)).not.toBeInTheDocument();
  fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
  expect(
    await screen.findAllByRole('link', { name: row.title! }),
  ).not.toHaveLength(0);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test('a malformed page is unavailable too', async () => {
  fetchMock.mockImplementation(() => json({ data: [{ tx_hash: 'x' }] }));
  view({});
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Surveys cannot be read right now',
  );
});

test('Created by me shows only to a browser with a verified role', async () => {
  const { unmount } = view({}, page([row]));
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Created by me' }),
    ).not.toBeInTheDocument(),
  );
  unmount();
  session.roles = [{ role: 'keyholder', credential: 'addr1x' }];
  view({}, page([row]));
  fireEvent.click(await screen.findByRole('button', { name: 'Created by me' }));
  expect(navigation.push).toHaveBeenLastCalledWith(
    '/en/cardano-governance-surveys?mine=1',
    { scroll: false },
  );
});

test('a shared mine link hides the role control until verification and drops old results on sign-out', async () => {
  const client = new QueryClient();
  const rolesKey = ['voting-center', 'menu-roles'];
  fetchMock.mockImplementation(() => json(page([row])));
  renderUi(
    <QueryClientProvider client={client}>
      <SurveyList state={parseSurveyListParams({ mine: '1' })} />
    </QueryClientProvider>,
  );
  await screen.findByText('No survey matches these filters');
  expect(screen.queryByText('Created by me')).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  client.setQueryData(rolesKey, [{ role: 'drep', credential: 'drep1x' }]);
  await screen.findByRole('table');
  client.setQueryData(rolesKey, []);
  await screen.findByText('No survey matches these filters');
  expect(screen.queryByRole('table')).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('Show more reads the next page after the cursor and appends it', async () => {
  fetchMock.mockImplementation(() =>
    json(page([{ ...row, survey_index: 7, title: 'Second page' }])),
  );
  view({}, page([row], 'cursor-2'));
  expect(screen.getByRole('status')).toHaveTextContent(
    '1 survey so far · ordered by newest',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
  expect(
    await screen.findAllByRole('link', { name: 'Second page' }),
  ).not.toHaveLength(0);
  expect(Object.fromEntries(requested()[0]!)).toEqual({
    order: 'newest',
    after: 'cursor-2',
  });
  expect(
    within(screen.getByRole('table')).getByRole('link', { name: row.title! }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Show more' }),
  ).not.toBeInTheDocument();
});

for (const theme of ['light', 'dark'])
  test(`axe: list in ${theme}`, async () => {
    document.documentElement.dataset.theme = theme;
    const { container } = view({}, page([row]));
    await expectNoAxeViolations(container);
    delete document.documentElement.dataset.theme;
  });

test('an unknown source or status degrades its row, never the list', async () => {
  fetchMock.mockImplementation(() =>
    json(page([{ ...row, source: 'future-tool', status: 'paused' } as never])),
  );
  view({});
  const table = await screen.findByRole('table');
  const [first] = within(table).getAllByRole('row').slice(1);
  expect(first).toHaveTextContent('CIP-179');
  expect(first).toHaveTextContent(row.title!);
  expect(first).not.toHaveTextContent('Open');
});

const openPoll = {
  source: 'govtool',
  proposalId: '23',
  pollId: '27',
  title: 'Libraries',
  status: 'open',
  responses: 0,
};

test('GovTool rows appear with ledger surveys but only link to the proposal', async () => {
  govtoolFetch.mockImplementation(() =>
    json({
      data: [
        { ...openPoll, routeId: 'canonical#1' },
        {
          ...openPoll,
          proposalId: '24',
          pollId: '28',
          title: null,
          status: 'closed',
        },
      ],
      next_cursor: null,
    }),
  );
  view({}, page([row]));
  const polls = await screen.findByRole('region', {
    name: 'GovTool budget polls',
  });
  expect(screen.getByRole('table')).toHaveTextContent(row.title!);
  expect(within(polls).getAllByText('GovTool · off chain')).toHaveLength(2);
  expect(polls).toHaveTextContent('DReps');
  expect(polls).toHaveTextContent(en.pollResponse.question);
  expect(polls).toHaveTextContent(en.pollResponse.yes);
  expect(polls).toHaveTextContent(en.pollResponse.no);
  expect(polls).toHaveTextContent('Open');
  expect(polls).toHaveTextContent('Closed');
  expect(
    within(polls).getByRole('link', {
      name: 'Answer on the proposal page: Libraries',
    }),
  ).toHaveAttribute(
    'href',
    '/en/cardano-governance-proposals/canonical%231#poll-response-title',
  );
  expect(
    within(polls).getByRole('link', {
      name: 'View the proposal page: Budget proposal 24',
    }),
  ).toHaveAttribute(
    'href',
    '/en/cardano-governance-proposals/24#poll-response-title',
  );
  expect(within(polls).queryByRole('radio')).not.toBeInTheDocument();
  expect(polls.querySelector('form')).toBeNull();
});

test('the GovTool source filter is shareable and pages without requesting the ledger', async () => {
  govtoolFetch.mockImplementationOnce(() =>
    json({ data: [openPoll], next_cursor: 'newest.0.27' }),
  );
  govtoolFetch.mockImplementationOnce(() =>
    json({
      data: [
        { ...openPoll, pollId: '25', proposalId: '21', title: 'New poll' },
      ],
      next_cursor: null,
    }),
  );
  view({ source: 'govtool', role: '0' });
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Load more GovTool budget polls',
    }),
  );
  expect(await screen.findByText('New poll')).toBeVisible();
  expect(fetchMock).not.toHaveBeenCalled();
  const url = new URL(String(govtoolFetch.mock.calls[1]?.[0]));
  expect(Object.fromEntries(url.searchParams)).toEqual({
    role: '0',
    order: 'newest',
    after: 'newest.0.27',
  });
  expect(govtoolFetch.mock.calls[0]?.[1]?.credentials).toBe('omit');
});

test('an unavailable GovTool source does not hide readable on-chain surveys', async () => {
  govtoolFetch.mockImplementation(() => json({}, 503));
  view({}, page([row]));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'GovTool budget polls are unavailable',
  );
  expect(screen.getByRole('table')).toHaveTextContent(row.title!);
});

test('GovTool results are not described as an empty list when the ledger has no matches', async () => {
  govtoolFetch.mockImplementation(() =>
    json({ data: [openPoll], next_cursor: null }),
  );
  view({}, page([]));
  expect(
    await screen.findByRole('link', {
      name: 'Answer on the proposal page: Libraries',
    }),
  ).toBeVisible();
  expect(screen.queryByText('No surveys yet')).not.toBeInTheDocument();
});
