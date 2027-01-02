import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ReviewArea } from '@/components/review/ReviewArea';
import { kindOptions } from '@/lib/kindCopy';
import type { KindItem, KindRow } from '@/services/requests/kindsOfWork';
import { expectNoAxeViolations, renderUi } from '../ui/helpers';
import { counts } from '../../fixtures/review';

vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isAuthenticating: false,
    sessionChange: false,
    accountInfo: { stakeKeyBech32: 'stake1reviewer' },
  }),
}));
vi.mock('@/navigation', async (original) => ({
  ...(await original<typeof import('@/navigation')>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const contract = '1'.repeat(56);
const ref = 'EC-0011-25 EC-0013(1,2)-25';
const id = `project:${contract}:${ref}`;
const otherId = `action:${'b'.repeat(64)}#0`;
const row = (over: Partial<KindRow> = {}): KindRow => ({
  id: '7',
  kind: 'core-protocol',
  note: 'It is a node.',
  reviewer: null,
  reviewedOn: null,
  ...over,
});
const confirmed = row({
  id: '8',
  kind: 'research',
  note: 'It writes specifications.',
  reviewer: 'stake1other',
  reviewedOn: '2027-01-02',
});
const waiting: KindItem = {
  id,
  subject: 'project',
  instanceId: contract,
  ref,
  title: 'A second node',
  appearedAt: '2026-10-01T10:00:00Z',
  current: null,
  suggestion: row(),
  description: 'A node written in Go.',
  actions: ['gov_action1paid'],
  revision: null,
  history: [],
};
const reviewed: KindItem = {
  ...waiting,
  current: confirmed,
  suggestion: null,
  revision: '8',
  history: [confirmed],
};

let item: KindItem;
let status: number;
let unreadable: boolean;
let fetch: ReturnType<typeof stub>;
function stub() {
  const mock = vi.fn(async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url, 'http://api.test');
    if (init?.method === 'POST') {
      if (status !== 200) return new Response(null, { status });
      const { kind, note } = JSON.parse(String(init.body));
      const current = row({
        id: '9',
        kind,
        note,
        reviewer: 'stake1reviewer',
        reviewedOn: '2027-01-03',
      });
      item = {
        ...item,
        current,
        suggestion: null,
        revision: '9',
        history: [current, ...item.history],
      };
      return Response.json(item);
    }
    if (pathname.endsWith('/queues'))
      return Response.json({ ...counts, kinds: 2, total: 10 });
    if (pathname.endsWith(`/kinds/${encodeURIComponent(id)}`))
      return unreadable
        ? new Response(null, { status: 503 })
        : Response.json(item);
    if (pathname.endsWith('/kinds'))
      return Response.json({
        data: [
          item,
          {
            ...waiting,
            id: otherId,
            subject: 'action',
            ref: otherId.slice(7),
            title: null,
            suggestion: null,
          },
          { ...reviewed, id: `${id}-2`, title: 'Done' },
        ],
        totalPages: 1,
      });
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}
beforeEach(() => {
  item = waiting;
  status = 200;
  unreadable = false;
  fetch = stub();
});
afterEach(() => vi.unstubAllGlobals());

const mount = (itemId?: string) =>
  renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ReviewArea section="kinds" id={itemId} />
    </QueryClientProvider>,
  );
async function open(next: KindItem = waiting) {
  item = next;
  const view = mount(id);
  await screen.findByRole('heading', { level: 1, name: 'A second node' });
  return view;
}
const posts = () =>
  fetch.mock.calls
    .filter(([, init]) => init?.method === 'POST')
    .map(([, init]) => JSON.parse(String(init?.body)));
const button = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));
const choose = (name: string) =>
  fireEvent.click(screen.getByRole('radio', { name }));
const note = () =>
  screen.getByRole('textbox', { name: 'Why this kind (kept private)' });
const write = (value: string) => fireEvent.input(note(), { target: { value } });

test('the list names each project and request, its suggestion and its kind', async () => {
  const { container } = mount();
  const table = await screen.findByRole('table');
  const rows = within(table).getAllByRole('row').slice(1);
  for (const text of [
    'A second node',
    'Funded project',
    '1 Oct 2026',
    'Core protocol',
    'Waiting',
  ])
    expect(rows[0]).toHaveTextContent(text);
  expect(rows[1]).toHaveTextContent('Open request');
  expect(rows[1]).toHaveTextContent(otherId.slice(7));
  expect(rows[2]).toHaveTextContent('Research');
  expect(
    within(rows[0]).getByRole('link', { name: 'A second node' }),
  ).toHaveAttribute('href', `/en/review/kinds/${encodeURIComponent(id)}`);
  expect(
    screen.getByRole('link', { name: 'Kinds of work, 2 waiting' }),
  ).toBeVisible();
  await expectNoAxeViolations(container);
});

test('a suggestion is copied into the form, and only Save confirms it', async () => {
  const { container } = await open();
  expect(screen.getByText(/A suggestion is never published/)).toBeVisible();
  expect(screen.getByText('A node written in Go.')).toBeVisible();
  expect(screen.getAllByRole('radio').map((r) => r.ariaChecked)).not.toContain(
    'true',
  );
  button('Use Core protocol');
  expect(screen.getByRole('radio', { name: 'Core protocol' })).toBeChecked();
  expect(note()).toHaveValue('It is a node.');
  expect(note()).toHaveFocus();
  expect(
    screen.getByText(/Its public kind of work is then “Core protocol”/),
  ).toBeVisible();
  expect(posts()).toEqual([]);
  await expectNoAxeViolations(container);
  button('Save decision');
  await screen.findByText('Kind of work saved');
  expect(posts()).toEqual([
    { kind: 'core-protocol', note: 'It is a node.', revision: null },
  ]);
  expect(
    screen.getByRole('region', { name: 'Confirmed kinds, newest first' }),
  ).toHaveTextContent('By stake1reviewer, 3 January 2027');
  expect(
    await screen.findByRole('link', { name: `Next: ${otherId.slice(7)}` }),
  ).toHaveAttribute('href', `/en/review/kinds/${encodeURIComponent(otherId)}`);
  expect(screen.queryByRole('button', { name: 'Save decision' })).toBeNull();
});

test('all nine kinds are offered, and nothing is sent without one and a reason', async () => {
  await open();
  expect(screen.getAllByRole('radio')).toHaveLength(9);
  for (const { label } of kindOptions)
    expect(screen.getByRole('radio', { name: label })).toBeEnabled();
  button('Save decision');
  await screen.findByText('Choose a kind');
  choose('Other');
  button('Save decision');
  await screen.findByText('Something is missing');
  fireEvent.click(screen.getByRole('link', { name: 'Go to the field' }));
  expect(note()).toHaveFocus();
  expect(posts()).toEqual([]);
});

test('a changed kind names the one it replaces, and both stay in the history', async () => {
  await open(reviewed);
  expect(screen.getByRole('radio', { name: 'Research' })).toBeChecked();
  choose('Markets and liquidity');
  write('Most of it is a loan.');
  button('Save decision');
  await screen.findByText('Kind of work saved');
  expect(posts()).toEqual([
    { kind: 'markets', note: 'Most of it is a loan.', revision: '8' },
  ]);
  const history = screen.getByRole('region', {
    name: 'Confirmed kinds, newest first',
  });
  expect(
    within(history)
      .getAllByRole('listitem')
      .map((li) => li.textContent),
  ).toEqual([
    expect.stringContaining('Markets and liquidity'),
    expect.stringContaining('Research'),
  ]);
});

test('a project that several actions pay for links to each of them', async () => {
  await open({
    ...waiting,
    actions: ['gov_action1first', 'gov_action1second'],
  });
  for (const [term, action] of [
    ['Governance action 1 of 2', 'gov_action1first'],
    ['Governance action 2 of 2', 'gov_action1second'],
  ])
    expect(screen.getByText(term).nextSibling).toHaveTextContent(action);
});

test('text that is missing points to the action only when there is one', async () => {
  const view = await open({ ...waiting, description: null });
  expect(screen.getByText(/Read the action below/)).toBeVisible();
  view.unmount();
  await open({ ...waiting, description: null, actions: [] });
  expect(screen.getByText('There is no text to show here.')).toBeVisible();
});

test('a kind someone else changed is not overwritten, and opens in its place', async () => {
  status = 409;
  await open();
  choose('Other');
  write('It fits nothing.');
  button('Save decision');
  await screen.findByText('Someone else changed this kind');
  expect(screen.getByRole('button', { name: 'Save decision' })).toBeDisabled();
  unreadable = true;
  button('Open the current kind');
  await screen.findByText('We could not load the current kind');
  expect(note()).toHaveValue('It fits nothing.');
  unreadable = false;
  item = reviewed;
  button('Open the current kind');
  await screen.findByRole('heading', { name: 'Change this kind' });
  expect(screen.getByRole('radio', { name: 'Research' })).toBeChecked();
});

test('a failure keeps what was typed', async () => {
  status = 503;
  await open();
  choose('Governance and administration');
  write('It pays a committee.');
  button('Save decision');
  await screen.findByText('Your decision was not saved');
  expect(note()).toHaveValue('It pays a committee.');
  status = 200;
  button('Save decision');
  await waitFor(() => expect(posts()).toHaveLength(2));
  await screen.findByText('Kind of work saved');
});
