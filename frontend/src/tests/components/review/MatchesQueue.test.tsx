import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ReviewArea } from '@/components/review/ReviewArea';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import type {
  TreasuryMatch,
  TreasuryMatchItem,
} from '@/services/requests/treasuryMatches';
import { expectNoAxeViolations, renderUi } from '../ui/helpers';
import { counts, kijani, openLedger } from '../../fixtures/review';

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

const ref = `${'a'.repeat(64)}#0`;
const id = canonicalGovernanceActionId(ref)!;
const otherId = canonicalGovernanceActionId(`${'b'.repeat(64)}#0`)!;
const first = '1'.repeat(56);
const second = '2'.repeat(56);
const match = (over: Partial<TreasuryMatch> = {}): TreasuryMatch => ({
  tracking: 'project',
  instanceId: first,
  projectId: 'CTW-26-0001',
  vendorName: null,
  vendorSlug: null,
  vendorEvidence: null,
  vendorReviewer: null,
  vendorReviewedOn: null,
  evidence: 'The titles match.',
  reviewer: null,
  reviewedOn: null,
  ...over,
});
const waiting: TreasuryMatchItem = {
  ref,
  id,
  title: 'Swahili training',
  amountLovelace: '1234567000001',
  enactedEpoch: 610,
  enactedAt: '2026-02-03T21:44:51Z',
  matches: [],
  suggestions: [match()],
  revision: 'e'.repeat(64),
  withdrawals: [
    {
      address: 'stake17contract',
      amountLovelace: '1234567000001',
      isScript: true,
    },
  ],
  history: [],
  known: {
    contracts: [
      { instanceId: first, usedBy: 'Intersect budget 2026' },
      { instanceId: second, usedBy: null },
    ],
    projects: [{ instanceId: second, projectId: 'EC-0001-25,EC-0002-25' }],
  },
};
const matched: TreasuryMatchItem = {
  ...waiting,
  matches: [
    match({ reviewer: '1694.io research', reviewedOn: '2026-11-19' }),
    match({
      projectId: 'CTW-26-0002',
      reviewer: '1694.io research',
      reviewedOn: '2026-11-19',
    }),
  ],
  suggestions: [],
};

const registry = [kijani, openLedger].map((entity) => ({
  entity,
  linksInForce: 0,
  waiting: { claims: 0, changes: 0, ties: 0 },
}));

let item: TreasuryMatchItem;
let refuse: Response | null;
let unreadable: boolean;
let answer: Partial<TreasuryMatchItem>;
let fetch: ReturnType<typeof stub>;
function stub() {
  const mock = vi.fn(async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url, 'http://api.test');
    if (init?.method === 'POST') {
      if (refuse) return refuse.clone();
      item = { ...item, ...answer };
      return Response.json(item);
    }
    if (pathname.endsWith('/entity-review/entities')) {
      const q = new URL(url, 'http://localhost').searchParams.get('q') ?? '';
      const data = registry.filter(({ entity }) => entity.name.includes(q));
      return Response.json({ data, totalPages: 1 });
    }
    if (pathname.endsWith('/queues'))
      return Response.json({ ...counts, treasury: 2, total: 10 });
    if (pathname.endsWith(`/treasury-matches/${id}`))
      return unreadable
        ? new Response(null, { status: 503 })
        : Response.json(item);
    if (pathname.endsWith('/treasury-matches'))
      return Response.json({
        data: [
          item,
          { ...waiting, id: otherId, ref: 'other', title: null },
          { ...matched, id: 'gov_action1done', ref: 'done', title: 'Done' },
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
  refuse = null;
  unreadable = false;
  answer = {};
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
      <ReviewArea section="treasury" id={itemId} />
    </QueryClientProvider>,
  );
async function open(next: TreasuryMatchItem = waiting) {
  item = next;
  const view = mount(id);
  await screen.findByRole('heading', { level: 1, name: 'Swahili training' });
  return view;
}
const posts = () =>
  fetch.mock.calls
    .filter(([, init]) => init?.method === 'POST')
    .map(([, init]) => JSON.parse(String(init?.body)));
const choose = (name: RegExp) =>
  fireEvent.click(screen.getByRole('radio', { name }));
const save = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
const type = (name: string | RegExp, value: string, index = 0) =>
  fireEvent.input(screen.getAllByRole('combobox', { name })[index], {
    target: { value },
  });
const evidence = () =>
  screen.getByRole('textbox', { name: 'Evidence (kept private)' });
const write = (value: string) =>
  fireEvent.input(evidence(), { target: { value } });

test('the list names each withdrawal, its exact amount, its suggestion and its state', async () => {
  const { container } = mount();
  const table = await screen.findByRole('table');
  const rows = within(table).getAllByRole('row').slice(1);
  expect(rows).toHaveLength(3);
  for (const text of [
    'Swahili training',
    '₳ 1,234,567.000001',
    '3 Feb 2026, epoch 610',
    'CTW-26-0001',
    'Waiting',
  ])
    expect(rows[0]).toHaveTextContent(text);
  expect(rows[1]).toHaveTextContent(otherId);
  expect(rows[2]).toHaveTextContent('Matched: CTW-26-0001 · CTW-26-0002');
  expect(
    within(rows[0]).getByRole('link', { name: 'Swahili training' }),
  ).toHaveAttribute('href', `/en/review/treasury/${id}`);
  expect(
    screen.getByRole('link', { name: 'Treasury matches, 2 waiting' }),
  ).toBeVisible();
  await expectNoAxeViolations(container);
});

test('confirming a suggestion copies it into the form and sends the revision that was read', async () => {
  const { container } = await open();
  expect(screen.getByText(/A suggestion is never published/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Use CTW-26-0001' }));
  expect(screen.getByRole('combobox', { name: 'Project ID' })).toHaveValue(
    'CTW-26-0001',
  );
  await waitFor(() => expect(evidence()).toHaveFocus());
  expect(evidence()).toHaveValue('The titles match.');
  expect(
    screen.getByText(
      /The action page then reads “Matched by 1694.io to these vendor projects: CTW-26-0001”/,
    ),
  ).toBeVisible();
  await expectNoAxeViolations(container);
  write('The payout names it.');
  answer = {
    matches: [match({ reviewer: 'stake1reviewer', reviewedOn: '2026-12-27' })],
    suggestions: [],
  };
  save();
  await screen.findByText('Match saved');
  expect(
    screen.getByRole('region', { name: 'Current match' }),
  ).toHaveTextContent('By stake1reviewer, 27 December 2026');
  expect(screen.queryByText('Waiting')).toBeNull();
  expect(posts()).toEqual([
    {
      tracking: 'project',
      projects: [{ instanceId: first, projectId: 'CTW-26-0001' }],
      evidence: 'The payout names it.',
      revision: waiting.revision,
    },
  ]);
  expect(
    await screen.findByRole('link', { name: `Next withdrawal: ${otherId}` }),
  ).toHaveAttribute('href', `/en/review/treasury/${otherId}`);
  expect(screen.queryByRole('button', { name: 'Save decision' })).toBeNull();
});

test('nothing is sent without a decision, a project, its contract and evidence', async () => {
  await open();
  save();
  await screen.findByText('Choose a decision');
  choose(/One or more projects/);
  save();
  await screen.findByText('Something is missing');
  for (const text of [
    'Enter the contract ID: 56 characters, 0 to 9 and a to f.',
    'Write how you know. It is kept with the match.',
  ])
    expect(screen.getByText(text)).toBeVisible();
  const project = screen.getByRole('combobox', { name: 'Project ID' });
  expect(project).toHaveAccessibleDescription(/Enter a project ID\./);
  fireEvent.click(screen.getByRole('link', { name: 'Go to the field' }));
  expect(project).toHaveFocus();
  expect(posts()).toEqual([]);
});

test('several projects: an earlier one brings its contract, and rows are added and removed with focus kept', async () => {
  await open();
  choose(/One or more projects/);
  type('Project ID', 'EC-0001-25,EC-0002-25');
  expect(screen.getByRole('combobox', { name: 'Contract ID' })).toHaveValue(
    second,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Add another project' }));
  await waitFor(() =>
    expect(
      screen.getAllByRole('combobox', { name: 'Project ID' })[1],
    ).toHaveFocus(),
  );
  type('Project ID', 'CTW-26-0009', 1);
  type('Contract ID', first, 1);
  fireEvent.click(screen.getByRole('button', { name: 'Add another project' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove project 3' }));
  await waitFor(() =>
    expect(
      screen.getAllByRole('combobox', { name: 'Project ID' })[1],
    ).toHaveFocus(),
  );
  write('Both are in the payout.');
  save();
  await screen.findByText('Match saved');
  expect(posts()[0].projects).toEqual([
    { instanceId: second, projectId: 'EC-0001-25,EC-0002-25' },
    { instanceId: first, projectId: 'CTW-26-0009' },
  ]);
});

test('another earlier project brings its own contract, and a contract the reviewer typed stays', async () => {
  await open({
    ...waiting,
    known: {
      ...waiting.known,
      projects: [
        { instanceId: first, projectId: 'CTW-26-0005' },
        { instanceId: second, projectId: 'EC-0001-25' },
      ],
    },
  });
  choose(/One or more projects/);
  const contract = () => screen.getByRole('combobox', { name: 'Contract ID' });
  type('Project ID', 'CTW-26-0005');
  expect(contract()).toHaveValue(first);
  type('Project ID', 'CTW-26-0005-2of2');
  expect(contract()).toHaveValue('');
  type('Project ID', 'CTW-26-0005');
  type('Project ID', 'EC-0001-25');
  expect(contract()).toHaveValue(second);
  const typed = '3'.repeat(56);
  type('Contract ID', typed);
  type('Project ID', 'CTW-26-0005');
  expect(contract()).toHaveValue(typed);
});

test('a match read again under an open form is still saved against the one it was opened on', async () => {
  await open(matched);
  choose(/An ordinary wallet/);
  write('A key address.');
  item = {
    ...matched,
    matches: [
      match({
        projectId: 'CTW-26-0003',
        reviewer: 'stake1other',
        reviewedOn: '2026-12-27',
      }),
    ],
    revision: 'f'.repeat(64),
  };
  act(() => onlineManager.setOnline(false));
  act(() => onlineManager.setOnline(true));
  await waitFor(() =>
    expect(
      screen.getByRole('region', { name: 'Current match' }),
    ).toHaveTextContent('CTW-26-0003'),
  );
  save();
  await waitFor(() => expect(posts()).toHaveLength(1));
  expect(posts()[0].revision).toBe(matched.revision);
});

test('a match can become contract level only, a wallet, or be removed', async () => {
  const contract = await open(matched);
  expect(screen.getAllByRole('combobox', { name: 'Project ID' })).toHaveLength(
    2,
  );
  choose(/Contract level only/);
  type('Contract ID', second);
  write('No project yet.');
  save();
  await screen.findByText('Match saved');
  contract.unmount();
  const wallet = await open(matched);
  choose(/An ordinary wallet/);
  write('A key address.');
  save();
  await screen.findByText('Match saved');
  wallet.unmount();
  await open(matched);
  choose(/Remove the match/);
  fireEvent.input(
    screen.getByRole('textbox', {
      name: 'Why the match is wrong (kept private)',
    }),
    { target: { value: 'Wrong project.' } },
  );
  save();
  await waitFor(() => expect(posts()).toHaveLength(3));
  expect(posts()).toMatchObject([
    { tracking: 'contract', instanceIds: [second] },
    { tracking: 'wallet' },
    { tracking: 'none', evidence: 'Wrong project.' },
  ]);
});

test('a withdrawal with no match offers nothing to remove', async () => {
  await open();
  expect(screen.queryByRole('radio', { name: /Remove the match/ })).toBeNull();
});

test('a refusal is shown in the API’s words and what was typed is kept', async () => {
  refuse = Response.json(
    { message: 'EX-000-01, EX-000-02 and 12345 are test projects.' },
    { status: 422 },
  );
  await open();
  choose(/One or more projects/);
  type('Project ID', '12345');
  type('Contract ID', first);
  write('Seen on chain.');
  save();
  const notice = await screen.findByText(
    'EX-000-01, EX-000-02 and 12345 are test projects. Nothing was saved.',
  );
  expect(notice.closest('[data-review-notice]')).toHaveFocus();
  expect(screen.getByRole('combobox', { name: 'Project ID' })).toHaveValue(
    '12345',
  );
  expect(evidence()).toHaveValue('Seen on chain.');
});

test('a match someone else changed is not overwritten; the current one opens in its place', async () => {
  refuse = new Response(null, { status: 409 });
  await open();
  choose(/An ordinary wallet/);
  write('A key address.');
  save();
  await screen.findByText('Someone else changed this match');
  expect(screen.getByRole('button', { name: 'Save decision' })).toBeDisabled();
  unreadable = true;
  fireEvent.click(
    screen.getByRole('button', { name: 'Open the current match' }),
  );
  await screen.findByText('We could not load the current match');
  expect(evidence()).toHaveValue('A key address.');
  unreadable = false;
  item = { ...matched, revision: 'f'.repeat(64) };
  refuse = null;
  await act(async () =>
    fireEvent.click(
      screen.getByRole('button', { name: 'Open the current match' }),
    ),
  );
  await screen.findByRole('heading', { name: 'Change this match' });
  choose(/An ordinary wallet/);
  write('A key address.');
  save();
  await screen.findByText('Match saved');
  expect(posts().map((p) => p.revision)).toEqual([
    waiting.revision,
    'f'.repeat(64),
  ]);
});

test('the history says what each change replaced, who made it and why', async () => {
  await open({
    ...matched,
    history: [
      {
        id: '2',
        changedAt: '2026-12-27T16:00:00Z',
        reviewer: 'stake1reviewer',
        evidence: 'The payout names both.',
        before: [match({ tracking: 'contract', projectId: null })],
        after: matched.matches,
      },
    ],
  });
  const history = screen.getByRole('region', { name: 'History' });
  for (const text of [
    '27 Dec 2026, 16:00 UTC: from Contract level only: 1 contract to CTW-26-0001 · CTW-26-0002',
    'The payout names both.',
    'By stake1reviewer',
  ])
    expect(history).toHaveTextContent(text);
});

const suggested: TreasuryMatchItem = {
  ...matched,
  matches: [
    {
      ...matched.matches[0],
      vendorName: 'Kijani Labs',
      vendorSlug: 'kijani-labs',
      vendorEvidence: 'The withdrawal names it.',
    },
  ],
};
const reviewVendor = () =>
  fireEvent.click(
    screen.getByRole('button', { name: 'Review the vendor of CTW-26-0001' }),
  );
const vendorForm = () =>
  within(screen.getByRole('region', { name: 'Vendor of CTW-26-0001' }));
const saveVendor = () =>
  fireEvent.click(vendorForm().getByRole('button', { name: 'Save vendor' }));
const vendorPosts = () =>
  fetch.mock.calls
    .filter(([url, init]) => init?.method === 'POST' && url.endsWith('/vendor'))
    .map(([, init]) => JSON.parse(String(init?.body)));

test('a suggested vendor is marked as not public, and saving it accepts it', async () => {
  const { container } = await open(suggested);
  const current = screen.getByRole('region', { name: 'Current match' });
  expect(current).toHaveTextContent(
    'Suggested vendor, not public: Kijani Labs',
  );
  reviewVendor();
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { name: 'Vendor of CTW-26-0001' }),
    ).toHaveFocus(),
  );
  expect(
    vendorForm().getByRole('combobox', { name: 'Organisation' }),
  ).toHaveValue('Kijani Labs');
  expect(
    vendorForm().getByText(/reads “Vendor: Kijani Labs”/),
  ).toHaveTextContent('every withdrawal that paid this project');
  await expectNoAxeViolations(container);
  const after = {
    ...suggested.matches[0],
    vendorReviewer: 'stake1reviewer',
    vendorReviewedOn: '2027-01-02',
  };
  answer = {
    matches: [after],
    revision: 'f'.repeat(64),
    history: [
      {
        id: '1',
        changedAt: '2027-01-02T03:00:00Z',
        reviewer: 'stake1reviewer',
        evidence: 'The withdrawal names it.',
        before: suggested.matches,
        after: [after],
      },
    ],
  };
  saveVendor();
  await screen.findByText('Vendor saved');
  expect(vendorPosts()).toEqual([
    {
      instanceId: first,
      projectId: 'CTW-26-0001',
      vendor: 'kijani-labs',
      evidence: 'The withdrawal names it.',
      revision: matched.revision,
    },
  ]);
  expect(current).toHaveTextContent('Vendor by stake1reviewer, 2 January 2027');
  expect(screen.getByRole('region', { name: 'History' })).toHaveTextContent(
    'vendor of CTW-26-0001 from Kijani Labs (suggested) to Kijani Labs',
  );
  write('The payout names it.');
  save();
  await waitFor(() => expect(posts()).toHaveLength(2));
  expect(posts()[1].revision).toBe('f'.repeat(64));
});

test('another organisation is found in the registry and saved in place of the suggested one', async () => {
  await open(suggested);
  reviewVendor();
  const field = vendorForm().getByRole('combobox', { name: 'Organisation' });
  fireEvent.focus(field);
  fireEvent.input(field, { target: { value: 'Open' } });
  await waitFor(() =>
    expect(fetch.mock.calls.some(([url]) => url.includes('q=Open'))).toBe(true),
  );
  fireEvent.click(
    await screen.findByRole('option', { name: /Open Ledger Tools/ }),
  );
  expect(field).toHaveValue('Open Ledger Tools');
  fireEvent.input(
    vendorForm().getByRole('textbox', { name: /How you know the vendor/ }),
    { target: { value: ' The signed form names it. ' } },
  );
  saveVendor();
  await screen.findByText('Vendor saved');
  expect(vendorPosts()).toMatchObject([
    { vendor: 'open-ledger-tools', evidence: 'The signed form names it.' },
  ]);
});

test('a search that found nothing does not empty the list the next time it opens', async () => {
  await open(suggested);
  reviewVendor();
  const field = vendorForm().getByRole('combobox', { name: 'Organisation' });
  fireEvent.focus(field);
  fireEvent.input(field, { target: { value: 'Nobody' } });
  await screen.findByText('No entity has this name.');
  fireEvent.keyDown(field, { key: 'Escape' });
  await waitFor(() => expect(field).toHaveValue('Kijani Labs'));
  fireEvent.keyDown(field, { key: 'ArrowDown' });
  await screen.findByRole('option', { name: /Open Ledger Tools/ });
});

test('a vendor needs an answer, an organisation and evidence; "none found" needs only where we looked', async () => {
  await open({ ...matched, matches: matched.matches.slice(0, 1) });
  expect(
    screen.getByRole('region', { name: 'Current match' }),
  ).toHaveTextContent('Vendor: nobody has looked yet');
  reviewVendor();
  saveVendor();
  await screen.findByText('Choose an answer');
  fireEvent.click(
    vendorForm().getByRole('radio', { name: /organisation in the registry/ }),
  );
  saveVendor();
  await screen.findByText('Something is missing');
  expect(
    vendorForm().getByRole('combobox', { name: 'Organisation' }),
  ).toHaveAccessibleDescription('Choose an organisation from the list.');
  expect(vendorPosts()).toEqual([]);
  fireEvent.click(
    vendorForm().getByRole('radio', { name: /No vendor was found/ }),
  );
  fireEvent.input(vendorForm().getByRole('textbox'), {
    target: { value: 'Read the contract and the form.' },
  });
  saveVendor();
  await screen.findByText('Vendor saved');
  expect(vendorPosts()).toMatchObject([{ vendor: null }]);
});

test('a vendor saved against a match that someone else changed is refused, and the words stay', async () => {
  await open(suggested);
  reviewVendor();
  refuse = Response.json({ message: 'changed' }, { status: 409 });
  saveVendor();
  await screen.findByText('Someone else changed this match');
  expect(vendorForm().getByRole('textbox')).toHaveValue(
    'The withdrawal names it.',
  );
  item = { ...suggested, revision: 'f'.repeat(64) };
  refuse = null;
  fireEvent.click(
    vendorForm().getByRole('button', { name: 'Open the current match' }),
  );
  await waitFor(() =>
    expect(screen.queryByText('Someone else changed this match')).toBeNull(),
  );
  reviewVendor();
  saveVendor();
  await screen.findByText('Vendor saved');
  expect(vendorPosts().at(-1).revision).toBe('f'.repeat(64));
});

test('the list says which matched withdrawals still need a vendor', async () => {
  item = matched;
  mount();
  const table = await screen.findByRole('table');
  expect(within(table).getAllByRole('row')[1]).toHaveTextContent(
    'Matched: CTW-26-0001 · CTW-26-0002. Vendor not reviewed',
  );
});
